#!/usr/bin/env node

/**
 * Phase 14 end-to-end acceptance harness.
 *
 * Exercises the real HTTP surface of a running ASTRA backend:
 *   - health and dependency readiness
 *   - credential sessions, bearer resolution, revocation
 *   - dev-header identity isolation
 *   - device pairing (single use, device-bound session, revocation)
 *   - owner-scoped knowledge ingest and retrieval
 *   - synthetic market data and orchestrated analysis
 *   - deterministic trade proposal validation and rejection paths
 *
 * The harness never prints passwords, bearer tokens or pairing codes.
 * It expects an explicitly provisioned local development backend.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const BASE_URL = (
  process.env.ASTRA_E2E_BASE_URL ?? 'http://127.0.0.1:3000/api/v1'
).replace(/\/+$/, '');

const OWNER_USERNAME =
  process.env.ASTRA_E2E_OWNER_USERNAME ?? 'phase1.owner';
const OWNER_PASSWORD = process.env.ASTRA_E2E_OWNER_PASSWORD ?? '';
const OWNER_UEID =
  process.env.ASTRA_E2E_OWNER_UEID ??
  'USR-962b31f8-c62e-4905-b86a-cf9b23fea55b';

const INTRUDER_USERNAME =
  process.env.ASTRA_E2E_INTRUDER_USERNAME ?? 'phase1.intruder';
const INTRUDER_PASSWORD = process.env.ASTRA_E2E_INTRUDER_PASSWORD ?? '';
const INTRUDER_UEID =
  process.env.ASTRA_E2E_INTRUDER_UEID ??
  'USR-6007f236-6348-40fe-9e61-b6cb6092e8e1';

const RUN_ID = `${Date.now().toString(36)}-${Math.random()
  .toString(36)
  .slice(2, 8)}`;

const results = [];
let ownerToken = null;
let intruderToken = null;
let ownerHeaderMode = false;
let intruderHeaderMode = false;

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function callApi(
  method,
  path,
  {
    token,
    headerUeid,
    body,
    expectedStatus = [200],
    timeoutMs = 30_000,
  } = {},
) {
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  if (headerUeid) headers['x-astra-user-ueid'] = headerUeid;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }

  const allowed = Array.isArray(expectedStatus)
    ? expectedStatus
    : [expectedStatus];

  if (!allowed.includes(response.status)) {
    const reason =
      payload && typeof payload.message === 'string'
        ? payload.message
        : `HTTP ${response.status}`;
    throw new Error(
      `${method} ${path} expected ${allowed.join('/')} but received ${
        response.status
      }: ${reason}`,
    );
  }

  return {
    status: response.status,
    payload,
    data: payload?.data,
  };
}

async function step(name, fn) {
  const startedAt = Date.now();
  try {
    const detail = await fn();
    const latencyMs = Date.now() - startedAt;
    results.push({ name, status: 'PASS', latencyMs, detail: detail ?? null });
    console.log(`PASS  ${name} (${latencyMs} ms)`);
    return detail;
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    results.push({
      name,
      status: 'FAIL',
      latencyMs,
      detail: error instanceof Error ? error.message : String(error),
    });
    console.error(`FAIL  ${name} (${latencyMs} ms)`);
    console.error(`      ${error instanceof Error ? error.message : error}`);
    throw error;
  }
}

function trendDirection(candles) {
  const window = candles.slice(-Math.min(20, candles.length));
  const average =
    window.reduce((sum, candle) => sum + candle.close, 0) / window.length;
  const latest = window[window.length - 1].close;
  const delta = average === 0 ? 0 : (latest - average) / average;
  if (delta > 0.001) return 'UP';
  if (delta < -0.001) return 'DOWN';
  return 'FLAT';
}

async function getSnapshot(symbol, interval = '1D') {
  const response = await callApi(
    'GET',
    `/market/snapshot?symbol=${encodeURIComponent(
      symbol,
    )}&exchange=NSE&assetType=INDEX&currency=INR&interval=${interval}&limit=60`,
    { token: ownerToken },
  );
  return response.data;
}

async function existingValidatedProposals() {
  const response = await callApi('GET', '/market/proposals', {
    token: ownerToken,
  });
  return Array.isArray(response.data) ? response.data : [];
}

async function findCleanInstrument(excludedSymbols = []) {
  const candidates = [
    'NIFTY',
    'BANKNIFTY',
    'FINNIFTY',
    'MIDCPNIFTY',
    'RELIANCE',
    'HDFCBANK',
    'INFY',
    'TCS',
  ].filter((symbol) => !excludedSymbols.includes(symbol));
  const proposals = await existingValidatedProposals();
  const cutoff = Date.now() - 10 * 60_000;

  for (const symbol of candidates) {
    let snapshot;
    try {
      snapshot = await getSnapshot(symbol);
    } catch {
      continue;
    }

    const candles = snapshot?.snapshot?.candles ?? [];
    if (candles.length < 20) continue;

    const trend = trendDirection(candles);
    if (trend === 'FLAT') continue;

    const side = trend === 'UP' ? 'LONG' : 'SHORT';
    const duplicate = proposals.some(
      (proposal) =>
        proposal.instrumentSymbol === symbol &&
        proposal.side === side &&
        proposal.status === 'VALIDATED' &&
        new Date(proposal.createdAt).getTime() >= cutoff,
    );
    if (duplicate) continue;

    return { symbol, side, snapshot: snapshot.snapshot, quality: snapshot.quality };
  }

  throw new Error(
    'No clean synthetic instrument with a directional trend and no duplicate proposal was available.',
  );
}

function proposalPayload({ symbol, side, snapshot, executionMode = 'PAPER' }) {
  const candles = snapshot.candles;
  const entryPrice = Number(candles[candles.length - 1].close.toFixed(2));
  const stopPrice =
    side === 'LONG'
      ? Number((entryPrice * 0.995).toFixed(2))
      : Number((entryPrice * 1.005).toFixed(2));
  const targetPrice =
    side === 'LONG'
      ? Number((entryPrice * 1.01).toFixed(2))
      : Number((entryPrice * 0.99).toFixed(2));

  return {
    symbol,
    exchange: 'NSE',
    assetType: 'INDEX',
    currency: 'INR',
    interval: '1D',
    side,
    entryPrice,
    stopPrice,
    targetPrice,
    quantity: 1,
    rationale: `Phase 14 deterministic paper acceptance proposal ${RUN_ID} for ${symbol}.`,
    confidence: 0.7,
    sourceSnapshotAt: snapshot.fetchedAt,
    executionMode,
  };
}

async function resolveIntruderIdentity() {
  if (INTRUDER_PASSWORD) {
    const response = await callApi('POST', '/auth/sessions', {
      body: {
        username: INTRUDER_USERNAME,
        password: INTRUDER_PASSWORD,
        client: 'WEB',
      },
      expectedStatus: [201],
    });
    assert(
      response.data?.user?.ueid === INTRUDER_UEID,
      'The intruder session resolved to an unexpected identity.',
    );
    intruderToken = response.data.token;
    intruderHeaderMode = false;
    return;
  }

  intruderHeaderMode = true;
}

async function main() {
  if (!OWNER_PASSWORD) {
    throw new Error(
      'ASTRA_E2E_OWNER_PASSWORD must be set for the provisioned owner fixture.',
    );
  }

  console.log(`Phase 14 acceptance run ${RUN_ID}`);
  console.log(`Target ${BASE_URL}`);
  console.log(
    `Intruder credential mode: ${
      INTRUDER_PASSWORD ? 'bearer session' : 'development header'
    }`,
  );

  await step('Backend readiness reports all four foundations up', async () => {
    const response = await callApi('GET', '/health', {
      expectedStatus: [200, 503],
    });
    const data = response.data;
    assert(data?.status === 'ready', `Readiness was '${data?.status}'.`);
    for (const service of ['postgres', 'mongodb', 'redis', 'qdrant']) {
      assert(
        data.services?.[service] === 'up',
        `${service} was '${data.services?.[service]}'.`,
      );
    }
    return { services: data.services };
  });

  await step('Owner login issues a scrypt-backed bearer session', async () => {
    const response = await callApi('POST', '/auth/sessions', {
      body: {
        username: OWNER_USERNAME,
        password: OWNER_PASSWORD,
        client: 'WEB',
      },
      expectedStatus: [201],
    });

    const data = response.data;
    assert(typeof data?.token === 'string' && data.token.startsWith('ast_'), 'No bearer token was issued.');
    assert(data?.user?.ueid === OWNER_UEID, 'Owner identity did not match the fixture.');
    assert(
      !JSON.stringify(data).toLowerCase().includes('passwordhash') &&
        !JSON.stringify(data).includes('scrypt$'),
      'The login response leaked credential material.',
    );

    ownerToken = data.token;
    return {
      userUeid: data.user.ueid,
      permissions: data.user.permissions,
      expiresAt: data.expiresAt,
    };
  });

  await step('Bearer session resolves /auth/me with market and trade permissions', async () => {
    const response = await callApi('GET', '/auth/me', { token: ownerToken });
    const identity = response.data;
    assert(identity?.ueid === OWNER_UEID, 'The session identity was incorrect.');
    for (const permission of [
      'knowledge:READ',
      'knowledge:WRITE',
      'market:READ',
      'trade:READ',
      'trade:WRITE',
    ]) {
      assert(
        identity.permissions?.includes(permission),
        `The owner identity lacks ${permission}.`,
      );
    }
    return { permissionCount: identity.permissions.length };
  });

  await step('An invalid password is rejected without identity disclosure', async () => {
    await callApi('POST', '/auth/sessions', {
      body: {
        username: OWNER_USERNAME,
        password: `invalid-${RUN_ID}`,
        client: 'WEB',
      },
      expectedStatus: [401],
    });
  });

  await step('Missing and malformed bearer credentials are denied', async () => {
    await callApi('GET', '/auth/me', { expectedStatus: [401] });
    await callApi('GET', '/auth/me', {
      token: `ast_invalid_${RUN_ID}`,
      expectedStatus: [401],
    });
  });

  await step('Explicitly enabled development header identity still resolves', async () => {
    const response = await callApi('GET', '/auth/me', {
      headerUeid: OWNER_UEID,
    });
    assert(response.data?.ueid === OWNER_UEID, 'The header identity was not resolved.');
    ownerHeaderMode = true;
    return { developmentHeaderAccepted: true };
  });

  await step('A revoked duplicate session can no longer authenticate', async () => {
    const login = await callApi('POST', '/auth/sessions', {
      body: {
        username: OWNER_USERNAME,
        password: OWNER_PASSWORD,
        client: 'WEB',
      },
      expectedStatus: [201],
    });
    const disposableToken = login.data.token;

    await callApi('POST', '/auth/sessions/revoke', {
      token: disposableToken,
    });
    await callApi('GET', '/auth/me', {
      token: disposableToken,
      expectedStatus: [401],
    });

    return { revokedSessionRejected: true };
  });

  await resolveIntruderIdentity();

  await step('A second authenticated identity can read its own identity', async () => {
    const response = await callApi('GET', '/auth/me', {
      token: intruderToken ?? undefined,
      headerUeid: intruderHeaderMode ? INTRUDER_UEID : undefined,
    });
    assert(response.data?.ueid === INTRUDER_UEID, 'The intruder fixture did not resolve.');
    return {
      mode: intruderHeaderMode ? 'DEVELOPMENT_HEADER' : 'BEARER_SESSION',
    };
  });

  let pairingToken = null;
  let pairedDeviceUeid = null;
  let pairingCode = null;

  await step('Owner creates a five-minute single-use pairing code', async () => {
    const response = await callApi('POST', '/jarvis/devices/pairing', {
      token: ownerToken,
      body: { client: 'ANDROID' },
      expectedStatus: [201],
    });
    assert(
      typeof response.data?.pairingCode === 'string' &&
        response.data.pairingCode.replace(/[^A-Za-z0-9]/g, '').length === 8,
      'The pairing code did not have eight characters.',
    );
    assert(response.data?.ttlMinutes === 5, 'The pairing TTL was not five minutes.');

    // The code itself is intentionally kept out of the result log.
    pairingCode = response.data.pairingCode;

    return {
      pairingUeid: response.data.pairingUeid,
      ttlMinutes: response.data.ttlMinutes,
      expiresAt: response.data.expiresAt,
    };
  });

  await step('The pairing code is claimed by a device-bound Android session', async () => {
    const claim = await callApi('POST', '/jarvis/devices/pairing/claim', {
      body: {
        code: pairingCode,
        client: 'ANDROID',
        deviceId: `phase14-e2e-${RUN_ID}`,
        displayName: `Phase 14 E2E ${RUN_ID}`,
      },
      expectedStatus: [201],
    });

    assert(
      typeof claim.data?.token === 'string' && claim.data.token.startsWith('ast_'),
      'The pairing claim did not issue a session token.',
    );
    assert(
      claim.data?.device?.deviceId === `phase14-e2e-${RUN_ID}`,
      'The issued session was not bound to the claiming device.',
    );

    pairingToken = claim.data.token;
    pairedDeviceUeid = claim.data.device.ueid;
    return {
      deviceUeid: pairedDeviceUeid,
      client: claim.data.device.client,
      userUeid: claim.data.user.ueid,
    };
  });

  await step('The pairing session resolves to the owner identity', async () => {
    const response = await callApi('GET', '/auth/me', { token: pairingToken });
    assert(response.data?.ueid === OWNER_UEID, 'The paired session was not owner-bound.');
  });

  await step('A pairing code cannot be consumed twice', async () => {
    await callApi('POST', '/jarvis/devices/pairing/claim', {
      body: {
        code: pairingCode,
        client: 'ANDROID',
        deviceId: `phase14-e2e-replay-${RUN_ID}`,
        displayName: 'Replay attempt',
      },
      expectedStatus: [401],
    });
  });

  await step('The paired device appears in the owner device list', async () => {
    const response = await callApi('GET', '/jarvis/devices', {
      token: ownerToken,
    });
    assert(
      Array.isArray(response.data) &&
        response.data.some((device) => device.ueid === pairedDeviceUeid),
      'The paired device was not listed for its owner.',
    );
  });

  await step('Revoking the device invalidates its bound session', async () => {
    await callApi('DELETE', `/jarvis/devices/${pairedDeviceUeid}`, {
      token: ownerToken,
    });
    await callApi('GET', '/auth/me', {
      token: pairingToken,
      expectedStatus: [401],
    });
  });

  let knowledgeSourceUeid = null;
  let knowledgeDocumentUeid = null;
  const knowledgeMarker = `phase14-marker-${RUN_ID}`;

  await step('Owner creates and ingests a knowledge document with local embeddings', async () => {
    const source = await callApi('POST', '/knowledge/sources', {
      token: ownerToken,
      body: {
        name: `Phase 14 acceptance source ${RUN_ID}`,
        type: 'RESEARCH',
        description: 'Local end-to-end acceptance fixture.',
      },
      expectedStatus: [201],
    });
    knowledgeSourceUeid = source.data.ueid;

    const document = await callApi(
      'POST',
      `/knowledge/sources/${knowledgeSourceUeid}/documents`,
      {
        token: ownerToken,
        body: {
          title: `Phase 14 RAG document ${RUN_ID}`,
          mimeType: 'text/plain',
          description: 'Deterministic retrieval fixture.',
        },
        expectedStatus: [201],
      },
    );
    knowledgeDocumentUeid = document.data.ueid;

    const content = [
      `Acceptance marker ${knowledgeMarker}.`,
      'The solar inverter maintenance schedule requires a quarterly thermal inspection.',
      'Battery bank balancing follows the manufacturer torque specification.',
      `Retrieval evidence for ${knowledgeMarker} is stored in this owner-scoped document.`,
    ].join(' ');

    const ingest = await callApi(
      'POST',
      `/knowledge/documents/${knowledgeDocumentUeid}/ingest`,
      {
        token: ownerToken,
        body: { content, replaceExisting: true },
        expectedStatus: [201],
        timeoutMs: 60_000,
      },
    );

    assert(ingest.data?.status === 'READY', `Ingest status was '${ingest.data?.status}'.`);
    assert(ingest.data?.chunkCount >= 1, 'The document produced no indexed chunks.');
    assert(
      ingest.data?.embeddingProvider === 'local-hash-v1',
      'The embedding provider was not labelled local-hash-v1.',
    );
    return {
      sourceUeid: knowledgeSourceUeid,
      documentUeid: knowledgeDocumentUeid,
      chunkCount: ingest.data.chunkCount,
      embeddingProvider: ingest.data.embeddingProvider,
    };
  });

  await step('Owner retrieval returns the ingested document, not another owner\'s data', async () => {
    const search = await callApi('POST', '/knowledge/search', {
      token: ownerToken,
      body: { query: `${knowledgeMarker} solar inverter maintenance`, limit: 5 },
      expectedStatus: [201],
    });

    assert(search.data?.retrievalStatus === 'OK', 'Retrieval did not report OK.');
    const matches = (search.data.results ?? []).filter(
      (result) => result.documentUeid === knowledgeDocumentUeid,
    );
    assert(matches.length >= 1, 'The ingested document was not retrieved.');
    assert(
      matches.some((match) => match.content.includes(knowledgeMarker)),
      'The retrieved chunk did not contain the acceptance marker.',
    );

    return {
      resultCount: search.data.results.length,
      matchedChunks: matches.length,
      topScore: search.data.results[0]?.score ?? null,
    };
  });

  await step('A second identity cannot retrieve or inspect the owner document', async () => {
    const auth = {
      token: intruderToken ?? undefined,
      headerUeid: intruderHeaderMode ? INTRUDER_UEID : undefined,
    };

    const search = await callApi('POST', '/knowledge/search', {
      ...auth,
      body: { query: `${knowledgeMarker} solar inverter maintenance`, limit: 5 },
      expectedStatus: [201],
    });
    assert(
      (search.data?.results ?? []).every(
        (result) => result.documentUeid !== knowledgeDocumentUeid,
      ),
      'Another identity retrieved the owner document.',
    );

    await callApi('GET', `/knowledge/documents/${knowledgeDocumentUeid}`, {
      ...auth,
      expectedStatus: [404],
    });

    const sources = await callApi('GET', '/knowledge/sources', auth);
    assert(
      (sources.data ?? []).every((source) => source.ueid !== knowledgeSourceUeid),
      'Another identity listed the owner knowledge source.',
    );

    return {
      crossOwnerSearchLeak: 0,
      documentStatus: 404,
      sourceVisible: false,
    };
  });

  await step('Market feed status and instruments are explicitly synthetic', async () => {
    const status = await callApi('GET', '/market/feed-status', {
      token: ownerToken,
    });
    assert(
      status.data?.dataSourceMode === 'SYNTHETIC_FIXTURE',
      'The feed status did not label synthetic data.',
    );
    assert(status.data?.liveFeedConfigured === false, 'A live feed was claimed.');
    assert(
      status.data?.provider === 'synthetic-fixture-v1',
      'The synthetic provider label was missing.',
    );

    const instruments = await callApi('GET', '/market/instruments', {
      token: ownerToken,
    });
    assert(
      instruments.data?.instruments?.some((item) => item.symbol === 'NIFTY'),
      'NIFTY was missing from the synthetic instrument list.',
    );
    assert(
      /synthetic/i.test(instruments.data?.limitation ?? ''),
      'The instrument response did not disclose the synthetic limitation.',
    );

    return {
      provider: status.data.provider,
      liveFeedConfigured: status.data.liveFeedConfigured,
      instrumentCount: instruments.data.instruments.length,
    };
  });

  await step('Snapshot returns deterministic candles with quality metadata', async () => {
    const snapshot = await getSnapshot('NIFTY');
    assert(snapshot?.snapshot?.candles?.length === 60, 'The snapshot did not return 60 candles.');
    assert(
      snapshot.snapshot.source === 'synthetic-fixture-v1',
      'The snapshot source was not the synthetic fixture.',
    );
    assert(snapshot.quality?.valid === true, 'The snapshot quality was not valid.');
    assert(
      snapshot.snapshot.candles.every(
        (candle) =>
          candle.high >= candle.open &&
          candle.high >= candle.close &&
          candle.low <= candle.open &&
          candle.low <= candle.close,
      ),
      'An OHLC invariant was violated.',
    );

    return {
      candles: snapshot.snapshot.candles.length,
      qualityScore: snapshot.quality.score,
      source: snapshot.snapshot.source,
    };
  });

  await step('Orchestrated intelligence analysis completes on the synthetic snapshot', async () => {
    const analysis = await callApi('POST', '/market/analyze', {
      token: ownerToken,
      body: {
        symbol: 'NIFTY',
        exchange: 'NSE',
        assetType: 'INDEX',
        currency: 'INR',
        interval: '1D',
        limit: 120,
      },
      expectedStatus: [201],
      timeoutMs: 180_000,
    });

    const result = analysis.data?.result;
    assert(result, 'The analysis response contained no result.');
    assert(
      result.status === 'SUCCESS' || result.status === 'DEGRADED',
      `The analysis finished with '${result.status}'.`,
    );
    assert(result.stages?.length >= 10, 'The orchestration ran too few stages.');
    assert(
      result.snapshot?.source === 'synthetic-fixture-v1',
      'The analysis did not report the synthetic source.',
    );
    assert(
      analysis.data?.liveFeedConfigured === false,
      'The analysis response claimed a live feed.',
    );

    return {
      status: result.status,
      stages: result.stages.length,
      failedStages: result.stages.filter((stage) => stage.status === 'FAILED').length,
      latencyMs: result.latencyMs,
    };
  });

  let validatedProposalUeid = null;
  let cleanInstrument = null;
  let liveInstrument = null;

  await step('A bounded PAPER proposal is validated and never enabled for execution', async () => {
    cleanInstrument = await findCleanInstrument();
    const payload = proposalPayload(cleanInstrument);

    const response = await callApi('POST', '/market/proposals', {
      token: ownerToken,
      body: payload,
      expectedStatus: [201],
    });

    const decision = response.data?.decision;
    const proposal = response.data?.proposal;
    assert(decision?.status === 'VALIDATED', `The proposal was '${decision?.status}' (${decision?.blockingReasons?.join('; ')}).`);
    assert(decision.maxLoss > 0, 'The risk decision did not calculate a maximum loss.');
    assert(
      decision.rewardRiskRatio >= 1.5,
      'The reward-to-risk ratio fell below policy.',
    );
    assert(decision.executionEnabled === false, 'Execution was enabled.');
    assert(
      /disabled.*compliance|compliance.*approval|Live broker execution is disabled/i.test(
        decision.liveExecutionBlockedReason ?? '',
      ),
      'The live execution gate did not state the compliance block.',
    );
    assert(response.data?.execution?.ordersPlaced === 0, 'An order was reported as placed.');
    assert(response.data?.execution?.enabled === false, 'The execution envelope was enabled.');
    assert(proposal?.status === 'VALIDATED', 'The stored proposal was not validated.');

    validatedProposalUeid = proposal.ueid;
    return {
      proposalUeid: validatedProposalUeid,
      symbol: payload.symbol,
      side: payload.side,
      riskScore: decision.riskScore,
      riskLevel: decision.riskLevel,
      maxLoss: decision.maxLoss,
      rewardRiskRatio: decision.rewardRiskRatio,
      ordersPlaced: response.data.execution.ordersPlaced,
    };
  });

  await step('An identical proposal is rejected by duplicate prevention', async () => {
    const payload = proposalPayload(cleanInstrument);
    const response = await callApi('POST', '/market/proposals', {
      token: ownerToken,
      body: payload,
      expectedStatus: [201],
    });

    const decision = response.data?.decision;
    assert(decision?.status === 'REJECTED', 'The duplicate proposal was accepted.');
    assert(
      decision.blockingReasons?.some((reason) => /matching proposal/i.test(reason)),
      'The duplicate reason was not reported.',
    );
    return { blockingReasons: decision.blockingReasons };
  });

  await step('A LIVE execution request is rejected by the compliance gate', async () => {
    liveInstrument = await findCleanInstrument([cleanInstrument.symbol]);
    const payload = proposalPayload({
      ...liveInstrument,
      executionMode: 'LIVE',
    });
    const fresh = {
      ...payload,
      sourceSnapshotAt: new Date().toISOString(),
    };

    const response = await callApi('POST', '/market/proposals', {
      token: ownerToken,
      body: fresh,
      expectedStatus: [201],
    });

    const decision = response.data?.decision;
    assert(decision?.status === 'REJECTED', 'The LIVE proposal was accepted.');
    assert(
      decision.blockingReasons?.some((reason) =>
        /Live broker execution is disabled/i.test(reason),
      ),
      'The compliance block was not reported.',
    );
    assert(
      !decision.blockingReasons?.some((reason) => /matching proposal/i.test(reason)),
      'The LIVE check was contaminated by duplicate prevention.',
    );
    assert(response.data?.execution?.ordersPlaced === 0, 'LIVE mode placed an order.');

    return {
      symbol: payload.symbol,
      status: decision.status,
      blockingReasons: decision.blockingReasons,
      ordersPlaced: response.data.execution.ordersPlaced,
    };
  });

  await step('Stale source data is rejected by the freshness policy', async () => {
    const staleInstrument = await findCleanInstrument([
      cleanInstrument.symbol,
      liveInstrument.symbol,
    ]);
    const payload = proposalPayload(staleInstrument);
    const stale = {
      ...payload,
      sourceSnapshotAt: new Date(Date.now() - 60 * 60_000).toISOString(),
    };

    const response = await callApi('POST', '/market/proposals', {
      token: ownerToken,
      body: stale,
      expectedStatus: [201],
    });

    const decision = response.data?.decision;
    assert(decision?.status === 'REJECTED', 'A stale proposal was accepted.');
    assert(
      decision.blockingReasons?.some((reason) => /age 6\d minutes/i.test(reason)),
      'The freshness violation was not reported.',
    );
    assert(
      !decision.blockingReasons?.some((reason) => /matching proposal/i.test(reason)),
      'The stale-data check was contaminated by duplicate prevention.',
    );

    return { symbol: payload.symbol, blockingReasons: decision.blockingReasons };
  });

  await step('Another identity cannot list or open the owner trade proposal', async () => {
    const auth = {
      token: intruderToken ?? undefined,
      headerUeid: intruderHeaderMode ? INTRUDER_UEID : undefined,
    };

    const list = await callApi('GET', '/market/proposals', auth);
    assert(
      (list.data ?? []).every((proposal) => proposal.ueid !== validatedProposalUeid),
      'Another identity listed the owner proposal.',
    );

    await callApi('GET', `/market/proposals/${validatedProposalUeid}`, {
      ...auth,
      expectedStatus: [404],
    });

    return { crossOwnerProposalVisible: false };
  });

  await step('The risk policy publishes the immutable paper-only gate', async () => {
    const response = await callApi('GET', '/market/risk-policy', {
      token: ownerToken,
    });
    assert(response.data?.version === 'TRADE-RISK-1.0', 'The risk policy version changed.');
    assert(response.data?.liveExecutionEnabled === false, 'Live execution was enabled in policy.');
    assert(
      response.data?.liveExecutionBlockedReason?.length > 0,
      'The policy did not document the live execution block.',
    );
    return {
      version: response.data.version,
      maxRiskPerTradeInr: response.data.maxRiskPerTradeInr,
      minRewardRiskRatio: response.data.minRewardRiskRatio,
      liveExecutionEnabled: response.data.liveExecutionEnabled,
    };
  });

  const passed = results.filter((result) => result.status === 'PASS').length;
  const failed = results.filter((result) => result.status === 'FAIL').length;

  const summary = {
    generatedAt: new Date().toISOString(),
    runId: RUN_ID,
    target: BASE_URL,
    passed,
    failed,
    results,
    evidence: {
      ownerSessionMode: 'BEARER',
      ownerDevelopmentHeaderAccepted: ownerHeaderMode,
      intruderSessionMode: intruderHeaderMode
        ? 'DEVELOPMENT_HEADER'
        : 'BEARER',
      pairingSingleUse: true,
      pairedSessionRevoked: true,
      knowledgeEmbeddingProvider: 'local-hash-v1',
      marketDataSourceMode: 'SYNTHETIC_FIXTURE',
      liveFeedConfigured: false,
      liveExecutionEnabled: false,
      ordersPlaced: 0,
    },
  };

  console.log('');
  console.log('PHASE 14 ACCEPTANCE SUMMARY');
  console.log(JSON.stringify(summary, null, 2));

  if (process.env.ASTRA_E2E_EVIDENCE_PATH) {
    const evidencePath = process.env.ASTRA_E2E_EVIDENCE_PATH;
    mkdirSync(dirname(evidencePath), { recursive: true });
    writeFileSync(evidencePath, `${JSON.stringify(summary, null, 2)}\n`);
    console.log(`Evidence written to ${evidencePath}`);
  }

  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('');
  console.error('PHASE 14 ACCEPTANCE FAILED');
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
