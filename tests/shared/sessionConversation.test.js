'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { createHash } = require('node:crypto');
const { parseCodexConversation, parseAntigravityConversation, readSessionConversation } = require('../../src/shared/sessionConversation');
const { conversationQuery, conversationPage } = require('../../src/shared/sessionConversationProtocol');
const { readConversationInWorker } = require('../../src/shared/sessionConversationClient');

function home(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-conversation-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
function write(file, records) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, records.map(record => JSON.stringify(record)).join('\n') + '\n');
}
function record(type, payload) { return { type, payload, timestamp: '2026-11-11T00:00:00Z' }; }
const query = (key, cursor = '') => ({ deviceId: 'pc', key, cursor });

test('Codex preserves full text, context, tool input/results and only readable reasoning summaries', () => {
  const records = [record('event_msg', { type: 'user_message', message: 'repeat' }),
    record('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'repeat' }] }),
    record('response_item', { type: 'message', role: 'developer', content: [{ type: 'input_text', text: 'context' }] }),
    record('response_item', { type: 'function_call', name: 'exec_command', arguments: '{"cmd":"pwd"}' }),
    record('response_item', { type: 'function_call_output', output: '/work' }),
    record('response_item', { type: 'reasoning', encrypted_content: 'private-opaque', summary: [{ text: 'Recorded summary' }] }),
    record('response_item', { type: 'message', role: 'assistant', content: [{ text: 'done' }] }),
    record('event_msg', { type: 'agent_message', message: 'done' }),
    record('event_msg', { type: 'task_complete' }),
    record('event_msg', { type: 'user_message', message: 'repeat' }),
    record('response_item', { type: 'message', role: 'user', content: [{ text: 'repeat' }, { type: 'input_image', image_url: 'data:private' }] })];
  const messages = parseCodexConversation(records);
  assert.equal(messages.filter(message => message.text === 'done').length, 1);
  assert.equal(messages.filter(message => message.role === 'user').length, 2);
  assert.ok(messages.some(message => message.role === 'system' && message.text === 'context'));
  assert.ok(messages.some(message => message.role === 'tool' && message.text === '/work'));
  assert.ok(messages.some(message => message.text.includes('[图片附件]')));
  assert.ok(!JSON.stringify(messages).includes('private'));
});

test('Antigravity exports keep the latest step, source order, prompt context, tools and readable summaries', () => {
  const messages = parseAntigravityConversation([
    { step_index: 8, type: 'PLANNER_RESPONSE', content: 'draft' },
    { step_index: 2, type: 'USER_INPUT', content: '<USER_REQUEST>hello</USER_REQUEST>context' },
    { step_index: 8, type: 'PLANNER_RESPONSE', content: 'final', thinking: 'saved summary', tool_calls: [{ name: 'read_file', arguments: { file: 'readme' } }] },
    { step_index: 9, type: 'RUN_COMMAND', source: 'TOOL', content: 'tool output' }]);
  assert.equal(messages[0].role, 'user');
  assert.equal(messages[1].text, 'final');
  assert.equal(messages[2].kind, 'reasoning_summary');
  assert.equal(messages[3].role, 'tool');
  assert.ok(!JSON.stringify(messages).includes('draft'));
});

test('Antigravity separates the actual user request from exported command metadata and settings changes', () => {
  const request = '/plan 优化升级总览首页UI UX';
  const context = '<ADDITIONAL_METADATA>\nThe current local time is: 2026-11-11T11:51:53+08:00.\n/plan is a [Slash Command]:\n<PLAN>Planning command description, treated as recorded context.</PLAN>\n</ADDITIONAL_METADATA>\n<USER_SETTINGS_CHANGE>\nModel Selection changed.\n</USER_SETTINGS_CHANGE>';
  const messages = parseAntigravityConversation([{ step_index: 1, type: 'USER_INPUT',
    content: `<USER_REQUEST>\n${request}\n</USER_REQUEST>\n${context}`, created_at: '2026-11-11T03:51:53Z' }]);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, 'user');
  assert.equal(messages[0].kind, 'message');
  assert.equal(messages[0].text, request);
  assert.equal(messages[1].role, 'system');
  assert.equal(messages[1].kind, 'context');
  assert.equal(messages[1].text, context);
  assert.equal(messages[1].timestamp, messages[0].timestamp);
});

test('Antigravity keeps literal tags, unrecognized or partial envelopes and assistant/tool text intact', () => {
  const texts = [
    'Explain <USER_REQUEST>literal</USER_REQUEST> in this example.',
    '<USER_REQUEST>literal</USER_REQUEST>',
    '<USER_REQUEST>hello</USER_REQUEST>context',
    '<USER_REQUEST>hello</USER_REQUEST><UNKNOWN_CONTEXT>keep me</UNKNOWN_CONTEXT>',
    '<USER_REQUEST>hello</USER_REQUEST><ADDITIONAL_METADATA>unfinished',
    '<USER_REQUEST>unfinished'
  ];
  for (const text of texts) {
    const messages = parseAntigravityConversation([{ step_index: 0, type: 'USER_INPUT', content: text }]);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].text, text);
  }
  const wrapped = '<USER_REQUEST>literal</USER_REQUEST><ADDITIONAL_METADATA>literal</ADDITIONAL_METADATA>';
  for (const row of [{ type: 'PLANNER_RESPONSE' }, { type: 'RUN_COMMAND', source: 'TOOL' }]) {
    assert.equal(parseAntigravityConversation([{ ...row, step_index: 0, content: wrapped }])[0].text, wrapped);
  }
});

test('Antigravity preserves request whitespace and long metadata across pagination and rejects legacy cursors', t => {
  const root = home(t);
  const request = '  /plan 你好😀\n\nKeep this indentation.  ';
  const metadata = '<ADDITIONAL_METADATA>\r\n' + '上下文😀'.repeat(50000) + '\r\n</ADDITIONAL_METADATA>';
  const file = path.join(root, '.gemini/antigravity/brain/wrapped/.system_generated/logs/transcript_full.jsonl');
  write(file, [{ step_index: 1, type: 'USER_INPUT', content: `<USER_REQUEST>\r\n${request}\r\n</USER_REQUEST>\r\n${metadata}` }]);
  let cursor = '', user = '', context = '', pages = 0;
  do {
    const page = conversationPage(readSessionConversation(query('antigravity:wrapped', cursor), { home: root, env: {} }));
    assert.ok(!page.error);
    user += page.messages.filter(m => m.role === 'user').map(m => m.text).join('');
    context += page.messages.filter(m => m.kind === 'context').map(m => m.text).join('');
    cursor = page.nextCursor;
    pages++;
  } while (cursor);
  assert.equal(user.length, request.length);
  assert.equal(user, request);
  assert.equal(context.length, metadata.length);
  assert.equal(createHash('sha256').update(context).digest('hex'), createHash('sha256').update(metadata).digest('hex'));
  assert.ok(pages > 1);
  const legacy = createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 24) + ':1';
  assert.equal(readSessionConversation(query('antigravity:wrapped', legacy), { home: root, env: {} }).error, 'source_changed');
});

test('on-demand pagination round trips long Unicode messages without truncating or splitting surrogate pairs', (t) => {
  const root = home(t);
  const file = path.join(root, '.gemini/antigravity/brain/sample/.system_generated/logs/transcript_full.jsonl');
  const original = '你😀'.repeat(100000);
  write(file, [{ step_index: 0, type: 'USER_INPUT', content: original }]);
  let cursor = '', joined = '', pages = 0;
  do {
    const page = conversationPage(readSessionConversation(query('antigravity:sample', cursor), { home: root, env: {} }));
    assert.ok(!page.error);
    joined += page.messages.map(message => message.text).join('');
    cursor = page.nextCursor;
    pages++;
  } while (cursor);
  assert.equal(joined, original);
  assert.ok(pages > 1);
  const before = readSessionConversation(query('antigravity:sample'), { home: root, env: {} });
  fs.appendFileSync(file, '{"step_index":2,"type":"PLANNER_RESPONSE","content":"new"}\n');
  assert.equal(readSessionConversation(query('antigravity:sample', before.nextCursor), { home: root, env: {} }).error, 'source_changed');
});

test('Codex supports compressed/archived rollouts and refuses a mismatched native identity', async (t) => {
  const root = home(t);
  const id = 'rollout-2026-11-11T00-00-00-test';
  const file = path.join(root, `.codex/archived_sessions/${id}.jsonl`);
  write(file, [record('session_meta', { id: 'native-id', base_instructions: 'not conversation text' }),
    record('response_item', { type: 'message', role: 'assistant', content: [{ text: 'compressed reply' }] })]);
  fs.writeFileSync(`${file}.zst`, zlib.zstdCompressSync(fs.readFileSync(file)));
  fs.unlinkSync(file);
  const result = await readConversationInWorker(query(`codex:${id}`), { options: { home: root, env: {} } });
  assert.equal(result.messages[0].text, 'compressed reply');
  assert.ok(!JSON.stringify(result).includes('not conversation text'));
  const sqlite = require('node:sqlite');
  const db = new sqlite.DatabaseSync(path.join(root, '.codex/state_5.sqlite'));
  db.exec('CREATE TABLE threads(id TEXT, rollout_path TEXT)');
  const thread = '00000000-0000-0000-0000-000000000000';
  db.prepare('INSERT INTO threads VALUES (?, ?)').run(thread, `${file}.zst`);
  db.close();
  assert.equal(readSessionConversation(query(`codex:${thread}`), { home: root, env: {} }).error, 'source_unavailable');
});

test('configured Antigravity/CC Switch roots, missing exports and partial tails remain honest', (t) => {
  const root = home(t);
  const logs = path.join(root, '.cc-switch/agy/provider/antigravity-cli/brain/chat/.system_generated/logs/transcript_full.jsonl');
  write(logs, [{ step_index: 1, type: 'USER_INPUT', content: 'from profile' }]);
  fs.appendFileSync(logs, '{');
  const page = readSessionConversation(query('antigravity:chat'), { home: root, env: {} });
  assert.equal(page.messages[0].text, 'from profile');
  assert.equal(page.incomplete, true);
  assert.equal(readSessionConversation(query('antigravity:missing'), { home: root, env: {} }).error, 'source_unavailable');
});

test('query and page boundaries reject traversal, unsupported clients, oversized data and outside-root links', (t) => {
  for (const key of ['claude:abc', 'codex:../../secret', 'antigravity:..', 'codex:a\\secret', 'codex:a\0']) {
    assert.throws(() => conversationQuery(query(key)), /invalid_request/);
  }
  assert.throws(() => conversationQuery(query('codex:abc', 'arbitrary-url')), /invalid_request/);
  assert.throws(() => conversationPage({ messages: [{ id: 'x', role: 'user', kind: 'message', timestamp: '', text: 'x'.repeat(12001) }], revision: 'a'.repeat(24), nextCursor: '' }));
  const root = home(t), outside = home(t);
  const file = path.join(outside, 'transcript_full.jsonl');
  write(file, [{ step_index: 0, type: 'USER_INPUT', content: 'outside' }]);
  const dir = path.join(root, '.gemini/antigravity/brain/chat/.system_generated');
  fs.mkdirSync(dir, { recursive: true });
  fs.symlinkSync(outside, path.join(dir, 'logs'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(readSessionConversation(query('antigravity:chat'), { home: root, env: {} }).error, 'source_unavailable');
});

test('Antigravity v4.0.52 sync: T3 Code prompt unwrap, call.args, typed tool results, media placeholders, subagents and checkpoints', () => {
  const t3Instructions = '<t3_code_instructions>\nFollow project rules.\n</t3_code_instructions>';
  const metadata = '<ADDITIONAL_METADATA>\nlocal time\n</ADDITIONAL_METADATA>';
  const messages = parseAntigravityConversation([
    {
      step_index: 1,
      type: 'USER_INPUT',
      created_at: '2026-12-10T01:00:00Z',
      content: `<USER_REQUEST>\n${t3Instructions}\n<user_request>\nInspect screenshot\n</user_request>\n</USER_REQUEST>\n${metadata}`,
      media: [
        { mime_type: 'image/png', data: 'base64-secret-image-payload' },
        { mimeType: 'application/pdf', path: '/tmp/ignored.pdf' }
      ]
    },
    {
      step_index: 2,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      content: 'Checking files and spawning helper.',
      tool_calls: [
        { id: 'c1', name: 'replace_file_content', args: { TargetFile: 'app.js' } },
        { id: 'c2', name: 'list_dir', args: { DirectoryPath: 'src' } },
        { id: 'c3', name: 'invoke_subagent', args: { TypeName: 'Code Reviewer' } },
        { id: 'c4', name: 'run_command', args: { CommandLine: 'npm test' } }
      ]
    },
    { step_index: 3, type: 'CODE_ACTION', source: 'MODEL', content: { text: 'edited app.js' } },
    { step_index: 4, type: 'LIST_DIRECTORY', source: 'MODEL', content: ['a.js', { text: 'b.js' }] },
    { step_index: 5, type: 'INVOKE_SUBAGENT', source: 'MODEL', content: 'Created the following subagent:\n{"conversationId": "sub-12345678"}' },
    { step_index: 6, type: 'ERROR_MESSAGE', source: 'SYSTEM', content: '', error: 'command failed: exit 1', media: [{ path: '/tmp/private-error.png' }] },
    { step_index: 7, type: 'GENERIC', content: 'generic tool output' },
    {
      step_index: 8,
      type: 'SYSTEM_MESSAGE',
      content: 'The following is a <SYSTEM_MESSAGE> not sent by user.\n<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-10T01:02:00Z sender=sub-12345678 content=Review complete\nAll checks green.\n</SYSTEM_MESSAGE>'
    },
    { step_index: 9, type: 'CHECKPOINT', content: 'Compacted summary of earlier steps.' },
    { step_index: 10, type: 'ERROR_MESSAGE', content: '', error: 'Upstream quota exceeded' }
  ]);

  assert.equal(messages[0].role, 'user');
  assert.equal(messages[0].kind, 'message');
  assert.equal(messages[0].text, 'Inspect screenshot\n[图片附件]');
  assert.equal(messages[1].role, 'system');
  assert.equal(messages[1].kind, 'context');
  assert.ok(messages[1].text.includes(t3Instructions));
  assert.ok(messages[1].text.includes(metadata));

  const toolCalls = messages.filter((m) => m.role === 'tool' && m.kind !== 'tool_result');
  assert.equal(toolCalls.length, 4);
  assert.ok(toolCalls[0].text.includes('"TargetFile": "app.js"'));

  const toolResults = messages.filter((m) => m.role === 'tool' && m.kind === 'tool_result');
  assert.equal(toolResults.length, 5);
  assert.equal(toolResults[0].text, 'edited app.js');
  assert.equal(toolResults[1].text, 'a.js\nb.js');
  assert.equal(toolResults[3].text, 'command failed: exit 1\n[图片附件]');
  assert.equal(toolResults[4].text, 'generic tool output');

  const subagent = messages.find((m) => m.kind === 'subagent');
  assert.ok(subagent);
  assert.equal(subagent.role, 'system');
  assert.equal(subagent.text, '[Code-Reviewer]\nReview complete\nAll checks green.');

  const checkpoint = messages.find((m) => m.kind === 'compaction');
  assert.ok(checkpoint);
  assert.equal(checkpoint.text, 'Compacted summary of earlier steps.');

  const standaloneErr = messages.find((m) => m.kind === 'error');
  assert.ok(standaloneErr);
  assert.equal(standaloneErr.text, 'Upstream quota exceeded');

  const serialized = JSON.stringify(messages);
  assert.ok(!serialized.includes('base64-secret-image-payload'));
  assert.ok(!serialized.includes('/tmp/private-error.png'));
});

test('Antigravity v4.0.52 sync: discovers Orca slots (taking precedence), standalone ACP and T3 Code ACP roots', (t) => {
  const root = home(t);
  const slot = '0123456789abcdef0123456789abcdef';
  const defaultLog = path.join(root, '.gemini/antigravity/brain/resumed/.system_generated/logs/transcript_full.jsonl');
  const orcaLog = path.join(root, `.config/orca/agy-sessions/${slot}/brain/resumed/.system_generated/logs/transcript_full.jsonl`);
  write(defaultLog, [{ step_index: 1, type: 'USER_INPUT', content: 'stale default copy' }]);
  write(orcaLog, [{ step_index: 1, type: 'USER_INPUT', content: 'continued in orca' }]);
  const orcaPage = readSessionConversation(query('antigravity:resumed'), { home: root, env: {}, platform: 'linux' });
  assert.equal(orcaPage.messages[0].text, 'continued in orca');

  // Non-32-hex dirs under orca/agy-sessions must be ignored.
  const invalidSlot = path.join(root, '.config/orca/agy-sessions/not-a-hex-slot/brain/ignored/.system_generated/logs/transcript_full.jsonl');
  write(invalidSlot, [{ step_index: 1, type: 'USER_INPUT', content: 'ignore me' }]);
  assert.equal(readSessionConversation(query('antigravity:ignored'), { home: root, env: {}, platform: 'linux' }).error, 'source_unavailable');

  // Standalone ACP root under ~/.gemini/antigravity-acp.
  const acpLog = path.join(root, '.gemini/antigravity-acp/brain/acp-chat/.system_generated/logs/transcript_full.jsonl');
  write(acpLog, [{ step_index: 1, type: 'USER_INPUT', content: 'from standalone acp' }]);
  assert.equal(readSessionConversation(query('antigravity:acp-chat'), { home: root, env: {}, platform: 'linux' }).messages[0].text, 'from standalone acp');

  // T3 Code ACP isolated GEMINI_HOME under ~/.t3 and T3CODE_HOME.
  const t3Log = path.join(root, '.t3/userdata/providers/antigravity/inst-1/antigravity-acp/brain/t3-chat/.system_generated/logs/transcript_full.jsonl');
  write(t3Log, [{ step_index: 1, type: 'USER_INPUT', content: '<t3_code_instructions>rules</t3_code_instructions>\n<user_request>from t3</user_request>' }]);
  const t3Page = readSessionConversation(query('antigravity:t3-chat'), { home: root, env: {}, platform: 'linux' });
  assert.equal(t3Page.messages[0].role, 'user');
  assert.equal(t3Page.messages[0].text, 'from t3');
  assert.equal(t3Page.messages[1].kind, 'context');

  const customT3Home = path.join(root, 'custom-t3');
  const t3DevLog = path.join(customT3Home, 'dev/providers/antigravity/inst-2/antigravity-acp/brain/t3-dev/.system_generated/logs/transcript_full.jsonl');
  write(t3DevLog, [{ step_index: 1, type: 'USER_INPUT', content: 'from t3 dev' }]);
  assert.equal(
    readSessionConversation(query('antigravity:t3-dev'), { home: root, env: { T3CODE_HOME: '~/custom-t3' }, platform: 'linux' }).messages[0].text,
    'from t3 dev'
  );

  // Legacy v1 Antigravity cursor must be rejected as source_changed.
  const v1Revision = createHash('sha256').update('antigravity-user-request-v1\0').update(fs.readFileSync(acpLog)).digest('hex').slice(0, 24);
  assert.equal(
    readSessionConversation(query('antigravity:acp-chat', `${v1Revision}:0`), { home: root, env: {}, platform: 'linux' }).error,
    'source_changed'
  );
});

test('Codex v4.0.52 sync: thread_goal_updated dedupe, injected/IDE user context, PascalCase item_completed, web search and image output privacy', () => {
  const longObjective = `Migrate the docs site. ${'Keep every link working. '.repeat(40)}`;
  const records = [
    record('event_msg', { type: 'thread_goal_updated', goal: { objective: longObjective, status: 'active' } }),
    record('event_msg', { type: 'task_started', turn_id: 'turn-1' }),
    record('response_item', {
      type: 'message',
      role: 'user',
      content: [
        { type: 'input_text', text: '<codex_internal_context source="user_goal">\nUser set the goal: [objective omitted; exceeds the evidence limit].\n</codex_internal_context>' },
        { type: 'input_text', text: '# Context from my IDE setup:\n\n## Active file: src/main.ts\n\n## My request for Codex:\nFix the login bug' }
      ]
    }),
    record('event_msg', { type: 'user_message', message: '# Context from my IDE setup:\n\n## Active file: src/main.ts\n\n## My request for Codex:\nFix the login bug' }),
    record('response_item', { type: 'function_call', call_id: 'call-1', name: 'exec_command', arguments: '{"cmd":"ls"}' }),
    record('response_item', {
      type: 'function_call_output',
      call_id: 'call-1',
      output: [
        { type: 'output_text', text: 'rendered screenshot' },
        { type: 'input_image', image_url: 'data:image/png;base64,SECRET_TOOL_IMAGE' }
      ]
    }),
    // Late Codex 0.119+ item_completed matching call-1 must not duplicate the tool step.
    record('event_msg', { type: 'item_completed', item: { type: 'CommandExecution', id: 'call-1', command: 'ls', aggregated_output: 'rendered screenshot' } }),
    // Standalone PascalCase item_completed (no matching call_id) is preserved.
    record('event_msg', { type: 'item_completed', item: { type: 'CommandExecution', id: 'standalone-1', command: 'git status', aggregated_output: 'clean' } }),
    record('event_msg', { type: 'item_completed', item: { type: 'ImageView', id: 'img-1', path: '/tmp/secret-screenshot.png' } }),
    record('response_item', { type: 'web_search_call', id: 'ws-1', action: { query: 'codex rollout' } }),
    record('response_item', { type: 'agent_message', author: 'explorer', content: [{ type: 'output_text', text: 'Found 3 files' }] }),
    record('response_item', { type: 'compaction' }),
    record('compacted', { message: 'Compacted summary text' }),
    record('event_msg', { type: 'item_completed', item: { type: 'ContextCompaction' } }),
    record('event_msg', { type: 'thread_goal_updated', goal: { objective: longObjective, status: 'active' } }),
    record('event_msg', { type: 'thread_goal_updated', goal: { objective: longObjective, status: 'complete' } }),
    record('event_msg', { type: 'thread_goal_updated', goal: { objective: '   ', status: 'active' } }),
    record('event_msg', { type: 'turn_aborted', reason: 'user_cancelled' })
  ];

  const messages = parseCodexConversation(records);
  const goals = messages.filter((m) => m.kind === 'goal');
  assert.equal(goals.length, 2);
  assert.equal(goals[0].role, 'system');
  assert.equal(goals[0].text, `[active]\n${longObjective}`);
  assert.equal(goals[1].text, `[complete]\n${longObjective}`);

  const users = messages.filter((m) => m.role === 'user');
  assert.equal(users.length, 1);
  assert.equal(users[0].text, 'Fix the login bug');

  const contexts = messages.filter((m) => m.role === 'system' && m.kind === 'context');
  assert.ok(contexts.some((m) => m.text.includes('objective omitted')));
  assert.ok(contexts.some((m) => m.text.includes('# Context from my IDE setup:')));

  assert.equal(messages.filter((m) => m.kind === 'command').length, 1);
  assert.ok(messages.some((m) => m.kind === 'tool_result' && m.text === 'rendered screenshot\n[图片附件]'));
  assert.ok(messages.some((m) => m.kind === 'image_view' && m.text === '[图片附件]'));
  assert.ok(messages.some((m) => m.kind === 'web_search' && m.text.includes('codex rollout')));
  assert.ok(messages.some((m) => m.kind === 'subagent' && m.text === '[explorer]\nFound 3 files'));
  assert.equal(messages.filter((m) => m.kind === 'compaction').length, 1);
  assert.equal(messages.find((m) => m.kind === 'compaction').text, 'Compacted summary text');
  assert.ok(messages.some((m) => m.kind === 'aborted' && m.text === 'user_cancelled'));

  const serialized = JSON.stringify(messages);
  assert.ok(!serialized.includes('SECRET_TOOL_IMAGE'));
  assert.ok(!serialized.includes('/tmp/secret-screenshot.png'));
});

test('Codex v4.0.52 sync: resolves threads via sqlite_home / CODEX_SQLITE_HOME and rejects legacy cursors', (t) => {
  const root = home(t);
  const thread = '11111111-2222-3333-4444-555555555555';
  const rollout = path.join(root, `.codex/sessions/2026/12/10/rollout-2026-12-10T00-00-00-${thread}.jsonl`);
  write(rollout, [
    record('session_meta', { id: thread }),
    record('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'via sqlite_home' }] })
  ]);
  const sqliteDir = path.join(root, 'custom-codex-sqlite');
  fs.mkdirSync(sqliteDir, { recursive: true });
  const sqlite = require('node:sqlite');
  const db = new sqlite.DatabaseSync(path.join(sqliteDir, 'state_5.sqlite'));
  db.exec('CREATE TABLE threads(id TEXT, rollout_path TEXT)');
  db.prepare('INSERT INTO threads VALUES (?, ?)').run(thread, rollout);
  db.close();

  // Via CODEX_SQLITE_HOME env var.
  const envPage = readSessionConversation(query(`codex:${thread}`), {
    home: root,
    env: { CODEX_SQLITE_HOME: '~/custom-codex-sqlite' }
  });
  assert.equal(envPage.messages[0].text, 'via sqlite_home');

  // Via config.toml sqlite_home.
  fs.writeFileSync(path.join(root, '.codex/config.toml'), 'sqlite_home = "~/custom-codex-sqlite"\n');
  const configPage = readSessionConversation(query(`codex:${thread}`), { home: root, env: {} });
  assert.equal(configPage.messages[0].text, 'via sqlite_home');

  // Legacy unsalted Codex cursor must be rejected as source_changed.
  const legacyRevision = createHash('sha256').update(fs.readFileSync(rollout)).digest('hex').slice(0, 24);
  assert.equal(readSessionConversation(query(`codex:${thread}`, `${legacyRevision}:0`), { home: root, env: {} }).error, 'source_changed');

  if (process.platform === 'win32') {
    const winThread = '22222222-3333-4444-5555-666666666666';
    const winRollout = path.join(root, `.codex/sessions/2026/12/10/rollout-2026-12-10T01-00-00-${winThread}.jsonl`);
    write(winRollout, [
      record('session_meta', { id: winThread }),
      record('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'win32 verbatim rollout' }] })
    ]);
    const dbWin = new sqlite.DatabaseSync(path.join(sqliteDir, 'state_5.sqlite'));
    dbWin.prepare('INSERT INTO threads VALUES (?, ?)').run(winThread, `\\\\?\\${winRollout}`);
    dbWin.close();
    const verbatimPage = readSessionConversation(query(`codex:${winThread}`), {
      home: root,
      env: { CODEX_HOME: `\\\\?\\${path.join(root, '.codex')}` },
      platform: 'win32'
    });
    assert.equal(verbatimPage.messages[0].text, 'win32 verbatim rollout');
  }
});
