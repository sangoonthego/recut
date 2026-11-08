import assert from 'node:assert/strict';
import { test } from 'node:test';
import frozen from '../contracts/fixtures/control-script-v1.json';
import { createQwenDiagnosticTransport, diagnoseQwenHttpFailure, diagnoseQwenScriptResponse,
  diagnoseQwenTransportFailure, type ScriptDiagnostic } from './e2e/qwen-live-diagnostics';

function response(content: string) {
  return { choices: [{ finish_reason: 'stop', message: { content } }] };
}

test('QLE-DIAG-001: valid Qwen Script reports only its safe category', () => {
  const diagnostic = diagnoseQwenScriptResponse(response(JSON.stringify(frozen.result.content)), frozen.input);
  assert.deepEqual(diagnostic, { category: 'valid', reasons: [] });
});

test('QLE-DIAG-002: malformed and schema-invalid replies expose no raw content', () => {
  assert.deepEqual(diagnoseQwenScriptResponse(response('private-unparseable-text'), frozen.input),
    { category: 'malformed', reasons: [] });
  const diagnostic = diagnoseQwenScriptResponse(response(JSON.stringify({ privateKey: 'never-report-this' })), frozen.input);
  assert.equal(diagnostic.category, 'schema-invalid');
  assert.ok(!JSON.stringify(diagnostic).includes('never-report-this'));
  assert.ok(!JSON.stringify(diagnostic).includes('privateKey'));
});

test('QLE-DIAG-007: missing and wrong-type fields use only allowlisted structural paths', () => {
  const invalid = structuredClone(frozen.result.content) as Record<string, unknown>;
  delete invalid.title;
  const scenes = invalid.scenes as Array<Record<string, unknown>>;
  scenes[0].voiceOver = { privateValue: 'never-report-this-secret' };
  const diagnostic = diagnoseQwenScriptResponse(response(JSON.stringify(invalid)), frozen.input);
  assert.equal(diagnostic.category, 'schema-invalid');
  assert.ok(diagnostic.reasons.includes('required'));
  assert.ok(diagnostic.reasons.includes('type'));
  assert.deepEqual(diagnostic.fields, ['/scenes/*/voiceOver', '/title']);
  assert.ok(!JSON.stringify(diagnostic).includes('never-report-this-secret'));
  assert.ok(!JSON.stringify(diagnostic).includes('privateValue'));

  const extra = structuredClone(frozen.result.content) as Record<string, unknown>;
  extra['private-field-name'] = 'private-value';
  const unknown = diagnoseQwenScriptResponse(response(JSON.stringify(extra)), frozen.input);
  assert.equal(unknown.category, 'schema-invalid');
  assert.deepEqual(unknown.fields, []);
  assert.ok(!JSON.stringify(unknown).includes('private-field-name'));
  assert.ok(!JSON.stringify(unknown).includes('private-value'));
});

test('QLE-DIAG-003: a schema-valid duration mismatch is classified as a semantic rejection', () => {
  const invalid = structuredClone(frozen.result.content);
  invalid.durationSeconds += 1;
  const diagnostic = diagnoseQwenScriptResponse(response(JSON.stringify(invalid)), frozen.input);
  assert.equal(diagnostic.category, 'semantic-invalid');
  assert.ok(diagnostic.reasons.includes('setup-mismatch'));
  assert.ok(!JSON.stringify(diagnostic).includes(invalid.title));
});

test('QLE-DIAG-004: provider HTTP failures expose only a numeric status', () => {
  assert.deepEqual(diagnoseQwenHttpFailure(429), { category: 'provider-http-error', reasons: ['http-429'] });
  assert.deepEqual(diagnoseQwenHttpFailure(503), { category: 'provider-http-error', reasons: ['http-503'] });
  assert.deepEqual(diagnoseQwenHttpFailure(0), { category: 'unavailable', reasons: [] });
});

test('QLE-DIAG-005: transport failures never expose exception messages', () => {
  const error = new Error('secret-provider-message');
  assert.deepEqual(diagnoseQwenTransportFailure(error), { category: 'transport-error', reasons: ['transport-failed'] });
  assert.ok(!JSON.stringify(diagnoseQwenTransportFailure(error)).includes(error.message));
  error.name = 'AbortError';
  assert.deepEqual(diagnoseQwenTransportFailure(error), { category: 'transport-error', reasons: ['aborted-or-timeout'] });
});

test('QLE-DIAG-006: diagnostic transport reports HTTP and network failures without changing provider behavior', async () => {
  const request = { method: 'POST', body: JSON.stringify({ messages: [
    { content: 'Return only the ControlScriptContent JSON object.' }, { content: JSON.stringify(frozen.input) },
  ] }) };
  const reports: ScriptDiagnostic[] = [];
  const http = createQwenDiagnosticTransport(async () => new Response('private-body', { status: 429 }), value => reports.push(value));
  const response = await http('https://example.test', request);
  assert.equal(response.status, 429);
  assert.equal(await response.text(), 'private-body');
  assert.deepEqual(reports, [{ category: 'provider-http-error', reasons: ['http-429'] }]);
  const network = createQwenDiagnosticTransport(async () => { throw new Error('private-network-message'); }, value => reports.push(value));
  await assert.rejects(network('https://example.test', request));
  assert.deepEqual(reports[1], { category: 'transport-error', reasons: ['transport-failed'] });
  assert.ok(!JSON.stringify(reports).includes('private'));
});

test('QLE-DIAG-008: transport forwards a schema-invalid reply while reporting only safe fields', async () => {
  const invalid = structuredClone(frozen.result.content) as Record<string, unknown>;
  delete invalid.title;
  const raw = JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(invalid) } }] });
  const reports: ScriptDiagnostic[] = [];
  const transport = createQwenDiagnosticTransport(async () => new Response(raw, {
    status: 200, headers: { 'content-type': 'application/json' },
  }), value => reports.push(value));
  const reply = await transport('https://example.test', { method: 'POST', body: JSON.stringify({ messages: [
    { content: 'Return only the ControlScriptContent JSON object.' }, { content: JSON.stringify(frozen.input) },
  ] }) });
  assert.equal(await reply.text(), raw);
  assert.deepEqual(reports, [{ category: 'schema-invalid', reasons: ['required'], fields: ['/title'] }]);
});

test('QLE-DIAG-009: HTTP 503 and parsed required/type output remain distinct without raw leakage', async () => {
  const invalid = structuredClone(frozen.result.content) as Record<string, unknown>;
  delete invalid.title;
  (invalid.scenes as Array<Record<string, unknown>>)[0].voiceOver = { secret: 'never-report-this' };
  const request = { method: 'POST', body: JSON.stringify({ messages: [
    { content: 'Return only the ControlScriptContent JSON object.' }, { content: JSON.stringify(frozen.input) },
  ] }) };
  const reports: ScriptDiagnostic[] = [];
  const providerFailure = createQwenDiagnosticTransport(async () =>
    new Response('private-provider-body', { status: 503 }), value => reports.push(value));
  assert.equal((await providerFailure('https://example.test', request)).status, 503);
  assert.deepEqual(reports, [{ category: 'provider-http-error', reasons: ['http-503'] }]);

  const parsedFailure = createQwenDiagnosticTransport(async () => new Response(JSON.stringify(response(JSON.stringify(invalid))),
    { status: 200, headers: { 'content-type': 'application/json' } }), value => reports.push(value));
  assert.equal((await parsedFailure('https://example.test', request)).status, 200);
  assert.deepEqual(reports[1], { category: 'schema-invalid', reasons: ['required', 'type'],
    fields: ['/scenes/*/voiceOver', '/title'] });
  assert.ok(!JSON.stringify(reports).includes('never-report-this'));
  assert.ok(!JSON.stringify(reports).includes('private-provider-body'));
});
