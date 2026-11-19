#!/usr/bin/env node
/**
 * ASTRA Phase 1 live acceptance harness.
 *
 * Exercises the running backend, a provisioned identity/device, and the real
 * Windows desktop agent over the automation WebSocket. It never invokes
 * LOCK_SCREEN. OPEN_APPLICATION and TAKE_SCREENSHOT are opt-in because they
 * launch a local application and create a local image file.
 *
 * Usage:
 *   node tools/phase1-live-acceptance.mjs \
 *     --actor USR-DIVYA-ASTRA-001 \
 *     --device JDEV-00000000-0000-0000-0000-000000000000
 *
 * Optional:
 *   --base-url http://127.0.0.1:3100/api/v1
 *   --ws-url   ws://127.0.0.1:3100/ws/automation
 *   --output   C:\path\to\evidence.json
 *   --desktop-actions   also run OPEN_APPLICATION and TAKE_SCREENSHOT
 *
 * Exit code 0 means every executed check passed. Evidence is written as JSON.
 */
import { createRequire } from 'node:module';
import { readFileSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(new URL('../backend/package.json', import.meta.url));
const WebSocket = require('ws');

function parseArgs(argv) {
  const args = {
    baseUrl: process.env.ASTRA_ACCEPTANCE_BASE_URL || 'http://127.0.0.1:3100/api/v1',
    wsUrl: process.env.ASTRA_ACCEPTANCE_WS_URL || 'ws://127.0.0.1:3100/ws/automation',
    actor: process.env.ASTRA_USER_UEID || '',
    device: process.env.ASTRA_DEVICE_UEID || '',
    output: '',
    desktopActions: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`${arg} requires a value.`);
      return argv[i];
    };
    switch (arg) {
      case '--base-url':
        args.baseUrl = next();
        break;
      case '--ws-url':
        args.wsUrl = next();
        break;
      case '--actor':
        args.actor = next();
        break;
      case '--device':
        args.device = next();
        break;
      case '--output':
        args.output = next();
        break;
      case '--desktop-actions':
        args.desktopActions = true;
        break;
      case '--help':
      case '-h':
        console.log('See the header of tools/phase1-live-acceptance.mjs for usage.');
        process.exit(0);
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!args.actor || !args.device) {
    throw new Error('--actor and --device (or ASTRA_USER_UEID / ASTRA_DEVICE_UEID) are required.');
  }
  return args;
}

const options = parseArgs(process.argv.slice(2));
const baseUrl = options.baseUrl.replace(/\/$/, '');
const startedAt = new Date();
const results = [];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function api(method, route, { body, auth = true, headers = {} } = {}) {
  const requestHeaders = { accept: 'application/json', ...headers };
  const init = { method, headers: requestHeaders };
  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    requestHeaders['content-type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  if (auth) requestHeaders['x-astra-user-ueid'] = options.actor;

  const response = await fetch(`${baseUrl}${route}`, init);
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: response.status, json, text, contentType: response.headers.get('content-type') || '' };
}

async function test(name, fn) {
  const started = Date.now();
  try {
    const details = await fn();
    results.push({ name, status: 'PASS', durationMs: Date.now() - started, details });
    console.log(`PASS  ${name}`);
  } catch (error) {
    results.push({
      name,
      status: 'FAIL',
      durationMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    });
    console.log(`FAIL  ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function terminalStatus(status) {
  return ['COMPLETED', 'FAILED', 'CANCELLED', 'REJECTED'].includes(status);
}

async function waitForTask(ueid, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    const response = await api('GET', `/automation/tasks/${ueid}`);
    assert(response.status === 200, `GET task ${ueid} returned ${response.status}.`);
    last = response.json?.data;
    if (last && terminalStatus(last.status)) return last;
    await sleep(500);
  }
  throw new Error(`Task ${ueid} did not reach a terminal state. Last status: ${last?.status ?? 'unknown'}.`);
}

async function createTask(actionType, summary, parameters = {}, targetDeviceUeid = options.device) {
  const response = await api('POST', '/automation/tasks', {
    body: { actionType, summary, parameters, targetDeviceUeid },
  });
  assert(response.status === 201, `Task creation returned ${response.status}: ${response.text.slice(0, 300)}`);
  assert(response.json?.data?.status === 'PENDING_APPROVAL', 'New task was not PENDING_APPROVAL.');
  return response.json.data.taskUeid;
}

async function approveAndWait(ueid) {
  const approval = await api('PATCH', `/automation/tasks/${ueid}/approve`);
  assert(approval.status === 200, `Approval returned ${approval.status}: ${approval.text.slice(0, 300)}`);
  return waitForTask(ueid);
}

function wsProbe(envelope, timeoutMs = 5000) {
  return new Promise((resolve) => {
    const socket = new WebSocket(options.wsUrl);
    let settled = false;
    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      try {
        socket.close();
      } catch {
        // ignore close failures
      }
      resolve(outcome);
    };
    const timer = setTimeout(() => finish({ timedOut: true }), timeoutMs);
    socket.on('open', () => socket.send(JSON.stringify(envelope)));
    socket.on('message', (raw) => {
      clearTimeout(timer);
      let parsed;
      try {
        parsed = JSON.parse(raw.toString());
      } catch {
        parsed = undefined;
      }
      finish({ type: parsed?.type, code: parsed?.payload?.code, payload: parsed?.payload, raw: raw.toString() });
    });
    socket.on('error', (error) => {
      clearTimeout(timer);
      finish({ socketError: error.message });
    });
  });
}

function pngDimensions(filePath) {
  const bytes = readFileSync(filePath);
  assert(bytes.length > 0, 'Screenshot file is empty.');
  assert(bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'Screenshot is not a PNG.');
  return { bytes: bytes.length, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

async function main() {
  console.log(`ASTRA Phase 1 live acceptance`);
  console.log(`Backend: ${baseUrl}`);
  console.log(`Actor:   ${options.actor}`);
  console.log(`Device:  ${options.device}`);
  console.log('');

  await test('health endpoint is ready and all services are up', async () => {
    const response = await api('GET', '/health', { auth: false });
    assert(response.status === 200, `Health returned ${response.status}.`);
    const services = response.json?.data?.services ?? {};
    for (const name of ['postgres', 'mongodb', 'redis', 'qdrant']) {
      assert(services[name] === 'up', `${name} is ${services[name] ?? 'missing'}, expected up.`);
    }
    assert(response.json?.data?.status === 'ready', `Health status is ${response.json?.data?.status}.`);
    return { status: response.json.data.status, services };
  });

  await test('unauthenticated protected endpoints return 401', async () => {
    const form = new FormData();
    form.append('audio', new Blob([Buffer.from('not-audio')], { type: 'audio/wav' }), 'probe.wav');
    const probes = [
      ['POST', '/jarvis/turns', { message: 'unauthorized probe', client: 'WEB' }],
      ['POST', '/jarvis/tts', { text: 'unauthorized probe' }],
      ['POST', '/jarvis/actions/preview', { type: 'OPEN_APPLICATION', summary: 'unauthorized probe' }],
      ['POST', '/automation/tasks', { actionType: 'CREATE_REMINDER', summary: 'unauthorized probe' }],
      ['GET', '/automation/tasks', undefined],
      ['POST', '/jarvis/transcriptions', form],
    ];
    const outcomes = [];
    for (const [method, route, body] of probes) {
      const response = await api(method, route, { body, auth: false });
      outcomes.push({ method, route, status: response.status });
      assert(response.status === 401, `${method} ${route} returned ${response.status}, expected 401.`);
    }
    return outcomes;
  });

  await test('unsupported automation actions are rejected', async () => {
    const outcomes = [];
    for (const actionType of ['CUSTOM', 'SEND_MESSAGE']) {
      const response = await api('POST', '/automation/tasks', {
        body: { actionType, summary: `reject ${actionType}` },
      });
      outcomes.push({ actionType, status: response.status });
      assert(response.status === 400, `${actionType} returned ${response.status}, expected 400.`);
    }
    return outcomes;
  });

  await test('JARVIS action preview stays non-executing and allowlisted', async () => {
    const invalid = await api('POST', '/jarvis/actions/preview', {
      body: { type: 'CUSTOM', summary: 'invalid preview' },
    });
    assert(invalid.status === 400, `Invalid preview returned ${invalid.status}, expected 400.`);

    const valid = await api('POST', '/jarvis/actions/preview', {
      body: { type: 'OPEN_APPLICATION', summary: 'Open Notepad', parameters: { app: 'notepad' } },
    });
    assert(valid.status === 201, `Valid preview returned ${valid.status}, expected 201.`);
    assert(valid.json?.data?.executionAvailable === false, 'Preview reported executionAvailable != false.');
    assert(valid.json?.data?.status === 'CONFIRMATION_REQUIRED', 'Preview did not require confirmation.');
    assert(Array.isArray(valid.json?.data?.limitations) && valid.json.data.limitations.length > 0, 'Preview limitations are missing.');
    return {
      invalidStatus: invalid.status,
      actionUeid: valid.json.data.actionUeid,
      status: valid.json.data.status,
      executionAvailable: valid.json.data.executionAvailable,
    };
  });

  let reminderTaskUeid;
  await test('CREATE_REMINDER executes on the real desktop and persists COMPLETED', async () => {
    const marker = `phase1-acceptance-${Date.now()}`;
    const dueAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    reminderTaskUeid = await createTask('CREATE_REMINDER', 'Phase 1 live acceptance reminder', {
      message: marker,
      dueAt,
    });
    const task = await approveAndWait(reminderTaskUeid);
    assert(task.status === 'COMPLETED', `Reminder task is ${task.status}: ${task.failureReason ?? ''}`);
    assert(task.executions?.length === 1, `Expected one execution, got ${task.executions?.length ?? 0}.`);
    assert(task.executions[0].status === 'COMPLETED', `Reminder execution is ${task.executions[0].status}.`);
    const reminderFile = task.result?.reminderFile;
    assert(typeof reminderFile === 'string' && reminderFile.length > 0, 'Reminder result has no file path.');
    const size = statSync(reminderFile).size;
    assert(size > 0, 'Reminder file is empty.');
    const content = readFileSync(reminderFile, 'utf8');
    assert(content.includes(marker), 'Reminder file does not contain the acceptance marker.');
    assert(content.includes(dueAt), 'Reminder file does not contain the requested due time.');
    return {
      taskUeid: reminderTaskUeid,
      executionUeid: task.executions[0].ueid,
      reminderFile,
      size,
      content,
    };
  });

  await test('a completed task cannot be approved twice', async () => {
    assert(reminderTaskUeid, 'Reminder task was not created.');
    const response = await api('PATCH', `/automation/tasks/${reminderTaskUeid}/approve`);
    assert(response.status === 409, `Second approval returned ${response.status}, expected 409.`);
    return { taskUeid: reminderTaskUeid, status: response.status };
  });

  await test('reject terminates a pending task as REJECTED', async () => {
    const ueid = await createTask('CREATE_REMINDER', 'Phase 1 rejection probe', {
      message: 'should not execute',
    });
    const response = await api('PATCH', `/automation/tasks/${ueid}/reject`, {
      body: { reason: 'Phase 1 acceptance rejection check' },
    });
    assert(response.status === 200, `Reject returned ${response.status}.`);
    const task = await waitForTask(ueid);
    assert(task.status === 'REJECTED', `Rejected task is ${task.status}.`);
    return { taskUeid: ueid, status: task.status };
  });

  await test('cancel terminates a pending task as CANCELLED', async () => {
    const ueid = await createTask('CREATE_REMINDER', 'Phase 1 cancellation probe', {
      message: 'should not execute',
    });
    const response = await api('DELETE', `/automation/tasks/${ueid}/cancel`);
    assert(response.status === 200, `Cancel returned ${response.status}.`);
    const task = await waitForTask(ueid);
    assert(task.status === 'CANCELLED', `Cancelled task is ${task.status}.`);
    return { taskUeid: ueid, status: task.status };
  });

  await test('an unavailable target device fails honestly', async () => {
    const ueid = await createTask(
      'CREATE_REMINDER',
      'Phase 1 unavailable-device probe',
      { message: 'must not execute' },
      'JDEV-does-not-exist',
    );
    const task = await approveAndWait(ueid);
    assert(task.status === 'FAILED', `Unavailable-device task is ${task.status}, expected FAILED.`);
    const serialized = JSON.stringify(task);
    assert(
      serialized.includes('DESKTOP_NOT_AVAILABLE'),
      'Failure does not expose DESKTOP_NOT_AVAILABLE.',
    );
    return { taskUeid: ueid, status: task.status, failureReason: task.failureReason };
  });

  await test('WebSocket rejects an unknown device, unknown actor, and unregistered report', async () => {
    const unknownDevice = await wsProbe({
      type: 'REGISTER',
      correlationId: 'neg-device',
      payload: {
        actorUeid: options.actor,
        deviceUeid: 'JDEV-does-not-exist',
        supportedActions: ['OPEN_APPLICATION'],
      },
    });
    assert(unknownDevice.code === 'DEVICE_NOT_FOUND', `Unknown device code: ${unknownDevice.code ?? unknownDevice.socketError ?? 'none'}.`);

    const unknownActor = await wsProbe({
      type: 'REGISTER',
      correlationId: 'neg-actor',
      payload: {
        actorUeid: 'USR-does-not-exist',
        deviceUeid: options.device,
        supportedActions: ['OPEN_APPLICATION'],
      },
    });
    assert(unknownActor.code === 'UNAUTHORIZED', `Unknown actor code: ${unknownActor.code ?? unknownActor.socketError ?? 'none'}.`);

    const unregisteredReport = await wsProbe({
      type: 'EXECUTION_REPORT',
      correlationId: 'neg-report',
      payload: {
        taskUeid: 'ATASK-fake',
        executionUeid: 'AEXEC-fake',
        success: true,
      },
    });
    assert(
      unregisteredReport.code === 'REPORT_REJECTED',
      `Unregistered report code: ${unregisteredReport.code ?? unregisteredReport.socketError ?? 'none'}.`,
    );
    return {
      unknownDevice: unknownDevice.code,
      unknownActor: unknownActor.code,
      unregisteredReport: unregisteredReport.code,
    };
  });

  if (options.desktopActions) {
    await test('OPEN_APPLICATION launches an allowlisted application on the real desktop', async () => {
      const ueid = await createTask('OPEN_APPLICATION', 'Phase 1 live acceptance application launch', {
        app: 'notepad',
      });
      const task = await approveAndWait(ueid);
      assert(task.status === 'COMPLETED', `Open-application task is ${task.status}: ${task.failureReason ?? ''}`);
      assert(Number.isInteger(task.result?.processId) && task.result.processId > 0, 'No launched process id was reported.');
      return {
        taskUeid: ueid,
        executionUeid: task.executions?.[0]?.ueid,
        launched: task.result.launched,
        processId: task.result.processId,
      };
    });

    await test('TAKE_SCREENSHOT produces a readable PNG on the real desktop', async () => {
      const ueid = await createTask('TAKE_SCREENSHOT', 'Phase 1 live acceptance screenshot', {});
      const task = await approveAndWait(ueid);
      assert(task.status === 'COMPLETED', `Screenshot task is ${task.status}: ${task.failureReason ?? ''}`);
      const screenshotPath = task.result?.savedTo;
      assert(typeof screenshotPath === 'string' && screenshotPath.length > 0, 'Screenshot result has no path.');
      const png = pngDimensions(screenshotPath);
      assert(png.width > 0 && png.height > 0, 'Screenshot dimensions are zero.');
      return {
        taskUeid: ueid,
        executionUeid: task.executions?.[0]?.ueid,
        screenshotPath,
        ...png,
      };
    });
  }

  const finishedAt = new Date();
  const failed = results.filter((result) => result.status === 'FAIL');
  const evidence = {
    harness: 'phase1-live-acceptance',
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt - startedAt,
    backend: baseUrl,
    websocket: options.wsUrl,
    actorUeid: options.actor,
    deviceUeid: options.device,
    desktopActionsIncluded: options.desktopActions,
    lockScreenTested: false,
    totals: {
      passed: results.length - failed.length,
      failed: failed.length,
      total: results.length,
    },
    results,
  };

  const outputPath =
    options.output ||
    path.join(os.tmpdir(), `astra-phase1-acceptance-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');

  console.log('');
  console.log(`${evidence.totals.passed}/${evidence.totals.total} checks passed.`);
  console.log(`Evidence: ${outputPath}`);
  if (failed.length > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exit(1);
});
