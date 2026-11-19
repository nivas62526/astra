#!/usr/bin/env node
/**
 * ASTRA Phase 1 identity, permission, and ownership acceptance harness.
 *
 * Verifies against a running backend that:
 *  - operational health/metrics routes stay explicitly public;
 *  - every protected route denies a missing or unknown identity;
 *  - a second identity cannot read or mutate another identity's resources;
 *  - automation lifecycle mutations are owner-bound.
 *
 * Usage:
 *   node tools/phase1-security-acceptance.mjs \
 *     --owner USR-... --intruder USR-... \
 *     --output docs/qa/phase1-security-acceptance-YYYY-MM-DD.json
 *
 * The harness creates only disposable conversations, knowledge records, and
 * scheduled automation tasks. It never invokes LOCK_SCREEN or any desktop
 * execution.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

function parseArgs(argv) {
  const args = {
    baseUrl: process.env.ASTRA_ACCEPTANCE_BASE_URL || 'http://127.0.0.1:3100/api/v1',
    owner: process.env.ASTRA_OWNER_UEID || '',
    intruder: process.env.ASTRA_INTRUDER_UEID || '',
    output: '',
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
      case '--owner':
        args.owner = next();
        break;
      case '--intruder':
        args.intruder = next();
        break;
      case '--output':
        args.output = next();
        break;
      case '--help':
      case '-h':
        console.log('See the header of tools/phase1-security-acceptance.mjs for usage.');
        process.exit(0);
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!args.owner || !args.intruder) {
    throw new Error('--owner and --intruder (or ASTRA_OWNER_UEID / ASTRA_INTRUDER_UEID) are required.');
  }
  if (args.owner === args.intruder) {
    throw new Error('Owner and intruder identities must be different.');
  }
  return args;
}

const options = parseArgs(process.argv.slice(2));
const baseUrl = options.baseUrl.replace(/\/$/, '');
const startedAt = new Date();
const results = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function api(method, route, { actor, body } = {}) {
  const headers = { accept: 'application/json' };
  const init = { method, headers };
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  if (actor) headers['x-astra-user-ueid'] = actor;

  const response = await fetch(`${baseUrl}${route}`, init);
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: response.status, json, text };
}

async function test(name, fn) {
  const started = Date.now();
  try {
    const details = await fn();
    results.push({ name, status: 'PASS', durationMs: Date.now() - started, details });
    console.log(`PASS  ${name}`);
    return details;
  } catch (error) {
    results.push({
      name,
      status: 'FAIL',
      durationMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    });
    console.log(`FAIL  ${name}: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
}

const created = {};

await test('health is publicly reachable without an identity', async () => {
  const response = await api('GET', '/health');
  assert(response.status === 200, `health returned ${response.status}`);
  assert(response.json?.success === true, 'health did not use the success envelope');
  return { status: response.status, readiness: response.json?.data?.status };
});

await test('operational metrics are publicly reachable without an identity', async () => {
  const response = await api('GET', '/system/metrics');
  assert(response.status === 200, `metrics returned ${response.status}`);
  assert(response.json?.success === true, 'metrics did not use the success envelope');
  return { status: response.status };
});

await test('protected conversations route denies a missing identity', async () => {
  const response = await api('GET', '/conversations');
  assert(response.status === 401, `expected 401, received ${response.status}`);
  assert(response.json?.errorCode === 'UNAUTHORIZED', 'unexpected error code');
  return { status: response.status, errorCode: response.json.errorCode };
});

await test('protected conversations route denies an unknown identity', async () => {
  const response = await api('GET', '/conversations', { actor: 'USR-does-not-exist' });
  assert(response.status === 401, `expected 401, received ${response.status}`);
  return { status: response.status, errorCode: response.json?.errorCode };
});

await test('owner creates a conversation', async () => {
  const response = await api('POST', '/conversations', {
    actor: options.owner,
    body: { title: 'Phase 1 ownership evidence' },
  });
  assert(response.status === 201, `expected 201, received ${response.status}: ${response.text.slice(0, 200)}`);
  const conversation = response.json?.data;
  assert(conversation?.ueid, 'conversation UEID missing');
  assert(conversation.ownerUeid === options.owner, 'conversation owner was not recorded');
  created.conversationUeid = conversation.ueid;
  return { status: response.status, conversationUeid: conversation.ueid };
});

await test('owner writes a message into the conversation', async () => {
  const response = await api('POST', `/conversations/${created.conversationUeid}/messages`, {
    actor: options.owner,
    body: { role: 'user', content: 'Owner-only message.' },
  });
  assert(response.status === 201, `expected 201, received ${response.status}`);
  created.messageUeid = response.json?.data?.ueid;
  return { status: response.status, messageUeid: created.messageUeid };
});

await test('owner reads the message history', async () => {
  const response = await api('GET', `/conversations/${created.conversationUeid}/messages`, {
    actor: options.owner,
  });
  assert(response.status === 200, `expected 200, received ${response.status}`);
  const messages = response.json?.data ?? [];
  assert(
    messages.some((message) => message.ueid === created.messageUeid),
    'owner could not read the persisted message',
  );
  return { status: response.status, messageCount: messages.length };
});

await test('intruder list excludes the owner conversation', async () => {
  const response = await api('GET', '/conversations', { actor: options.intruder });
  assert(response.status === 200, `expected 200, received ${response.status}`);
  const conversations = response.json?.data ?? [];
  assert(
    !conversations.some((conversation) => conversation.ueid === created.conversationUeid),
    'intruder list leaked the owner conversation',
  );
  return { status: response.status, visibleConversations: conversations.length };
});

await test('intruder read of the owner conversation is denied', async () => {
  const response = await api('GET', `/conversations/${created.conversationUeid}`, {
    actor: options.intruder,
  });
  assert(response.status === 404, `expected 404, received ${response.status}`);
  return { status: response.status };
});

await test('intruder message write into the owner conversation is denied', async () => {
  const response = await api('POST', `/conversations/${created.conversationUeid}/messages`, {
    actor: options.intruder,
    body: { role: 'user', content: 'Intrusion attempt.' },
  });
  assert(response.status === 404, `expected 404, received ${response.status}`);
  return { status: response.status };
});

await test('owner creates a knowledge source and document', async () => {
  const sourceResponse = await api('POST', '/knowledge/sources', {
    actor: options.owner,
    body: { name: 'Phase 1 ownership evidence', type: 'USER' },
  });
  assert(sourceResponse.status === 201, `source creation returned ${sourceResponse.status}`);
  const source = sourceResponse.json?.data;
  assert(source?.ueid, 'source UEID missing');
  assert(source.ownerUeid === options.owner, 'source owner was not recorded');
  created.sourceUeid = source.ueid;

  const documentResponse = await api('POST', `/knowledge/sources/${source.ueid}/documents`, {
    actor: options.owner,
    body: { title: 'Ownership note', description: 'Owner-only document.' },
  });
  assert(documentResponse.status === 201, `document creation returned ${documentResponse.status}`);
  created.documentUeid = documentResponse.json?.data?.ueid;
  return { sourceUeid: source.ueid, documentUeid: created.documentUeid };
});

await test('intruder list excludes the owner knowledge source', async () => {
  const response = await api('GET', '/knowledge/sources', { actor: options.intruder });
  assert(response.status === 200, `expected 200, received ${response.status}`);
  const sources = response.json?.data ?? [];
  assert(
    !sources.some((source) => source.ueid === created.sourceUeid),
    'intruder list leaked the owner knowledge source',
  );
  return { status: response.status, visibleSources: sources.length };
});

await test('intruder read of owner knowledge documents is denied', async () => {
  const response = await api('GET', `/knowledge/sources/${created.sourceUeid}/documents`, {
    actor: options.intruder,
  });
  assert(response.status === 404, `expected 404, received ${response.status}`);
  return { status: response.status };
});

await test('intruder document creation under the owner source is denied', async () => {
  const response = await api('POST', `/knowledge/sources/${created.sourceUeid}/documents`, {
    actor: options.intruder,
    body: { title: 'Intrusion note' },
  });
  assert(response.status === 404, `expected 404, received ${response.status}`);
  return { status: response.status };
});

await test('owner creates a scheduled automation task', async () => {
  const scheduledAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const response = await api('POST', '/automation/tasks', {
    actor: options.owner,
    body: {
      actionType: 'CREATE_REMINDER',
      summary: 'Phase 1 ownership evidence',
      parameters: { title: 'Ownership evidence' },
      scheduledAt,
    },
  });
  assert(response.status === 201, `expected 201, received ${response.status}: ${response.text.slice(0, 200)}`);
  created.automationTaskUeid = response.json?.data?.taskUeid;
  assert(created.automationTaskUeid, 'automation task UEID missing');
  return { status: response.status, taskUeid: created.automationTaskUeid };
});

await test('intruder task list excludes the owner task', async () => {
  const response = await api('GET', '/automation/tasks', { actor: options.intruder });
  assert(response.status === 200, `expected 200, received ${response.status}`);
  const tasks = response.json?.data ?? [];
  assert(
    !tasks.some((task) => task.ueid === created.automationTaskUeid),
    'intruder list leaked the owner automation task',
  );
  return { status: response.status, visibleTasks: tasks.length };
});

await test('intruder read of the owner task is denied', async () => {
  const response = await api('GET', `/automation/tasks/${created.automationTaskUeid}`, {
    actor: options.intruder,
  });
  assert(response.status === 403, `expected 403, received ${response.status}`);
  return { status: response.status };
});

await test('intruder approval of the owner task is denied', async () => {
  const response = await api('PATCH', `/automation/tasks/${created.automationTaskUeid}/approve`, {
    actor: options.intruder,
  });
  assert(response.status === 403, `expected 403, received ${response.status}`);
  return { status: response.status };
});

await test('owner approval of the scheduled task succeeds without execution', async () => {
  const response = await api('PATCH', `/automation/tasks/${created.automationTaskUeid}/approve`, {
    actor: options.owner,
  });
  assert(response.status === 200, `expected 200, received ${response.status}`);
  assert(response.json?.data?.status === 'APPROVED', 'task did not transition to APPROVED');
  return { status: response.status, taskStatus: response.json.data.status };
});

await test('intruder rejection of an approved owner task remains ownership-denied', async () => {
  const response = await api('PATCH', `/automation/tasks/${created.automationTaskUeid}/reject`, {
    actor: options.intruder,
    body: { reason: 'Intrusion attempt.' },
  });
  assert(response.status === 403, `expected 403, received ${response.status}`);
  return { status: response.status };
});

await test('owner rejection of a second scheduled task succeeds', async () => {
  const scheduledAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const createResponse = await api('POST', '/automation/tasks', {
    actor: options.owner,
    body: {
      actionType: 'CREATE_REMINDER',
      summary: 'Phase 1 rejection evidence',
      parameters: { title: 'Rejection evidence' },
      scheduledAt,
    },
  });
  assert(createResponse.status === 201, `task creation returned ${createResponse.status}`);
  const taskUeid = createResponse.json?.data?.taskUeid;
  const rejectResponse = await api('PATCH', `/automation/tasks/${taskUeid}/reject`, {
    actor: options.owner,
    body: { reason: 'Evidence completion.' },
  });
  assert(rejectResponse.status === 200, `rejection returned ${rejectResponse.status}`);
  assert(rejectResponse.json?.data?.status === 'REJECTED', 'task did not transition to REJECTED');
  return { taskUeid, status: rejectResponse.status, taskStatus: rejectResponse.json.data.status };
});

const finishedAt = new Date();
const passed = results.filter((result) => result.status === 'PASS').length;
const failed = results.length - passed;
const evidence = {
  suite: 'phase1-security-acceptance',
  startedAt: startedAt.toISOString(),
  finishedAt: finishedAt.toISOString(),
  baseUrl,
  ownerUeid: options.owner,
  intruderUeid: options.intruder,
  summary: { total: results.length, passed, failed },
  results,
};

if (options.output) {
  const outputPath = path.resolve(options.output);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
  console.log(`\nEvidence written to ${outputPath}`);
}

console.log(`\n${passed}/${results.length} checks passed.`);
if (failed > 0) process.exitCode = 1;
