import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const names = ['ai_connections', 'ai_connection_versions', 'ai_model_catalogs', 'ai_model_selections', 'ai_model_tests', 'ai_project_configs', 'ai_job_execution_configs', 'ai_connection_commands', 'ai_connection_audit'];
function read(extension) {
  const path = new URL(`../../database/schema/ai-connections-v1.${extension}`, import.meta.url);
  assert.ok(existsSync(path), 'Logical addendum missing');
  return readFileSync(path, 'utf8');
}
test('AICD01 SQL/DBML contain exactly nine additive tables', () => {
  assert.deepEqual([...read('sql').matchAll(/CREATE TABLE "(\w+)"/g)].map(m => m[1]), names);
  assert.deepEqual([...read('dbml').matchAll(/^Table (\w+) \{/gm)].map(m => m[1]), names);
});
test('AICD02 secrets stay encrypted and GCM envelope bounds are explicit', () => {
  const sql = read('sql');
  assert.match(sql, /"ciphertext" bytea NOT NULL/);
  assert.match(sql, /octet_length\("iv"\) = 12/);
  assert.match(sql, /octet_length\("auth_tag"\) = 16/);
  assert.doesNotMatch(sql, /"(?:api_key|plaintext|secret|token)"\s+\w+/i);
  assert.match(read('dbml'), /ciphertext bytea \[not null\]/);
});
test('AICD03 immutable identity binds catalogs/selections/configs/jobs with compound references', () => {
  const sql = read('sql');
  for (const expected of [
    'UNIQUE ("connection_id", "revision")',
    'UNIQUE ("project_id", "revision")',
    'FOREIGN KEY ("catalog_id", "connection_version_id") REFERENCES "ai_model_catalogs" ("id", "connection_version_id") ON DELETE RESTRICT',
    'FOREIGN KEY ("config_id", "project_id") REFERENCES "ai_project_configs" ("id", "project_id") ON DELETE RESTRICT',
    'FOREIGN KEY ("selection_id", "connection_version_id", "model_id") REFERENCES "ai_model_selections" ("id", "connection_version_id", "model_id") ON DELETE RESTRICT',
    'UNIQUE ("actor_id", "operation", "resource", "request_key")',
  ]) assert.ok(sql.includes(expected), expected);
});
test('AICD04 protocol, capability, test mode, command state and catalog bounds are constrained', () => {
  const sql = read('sql');
  for (const value of ['openai_chat_completions', 'openai_responses', 'product_profile', 'creative_angle', 'control_script', 'in_doubt', 'upstream_invalid', 'output_invalid']) assert.ok(sql.includes(`'${value}'`));
  assert.match(sql, /"mode" = 'smoke' AND "capability" IS NULL/);
  assert.match(sql, /jsonb_array_length\("models"\) <= 500/);
  assert.match(sql, /"result" = 'ok' OR "models" = '\[\]'::jsonb/);
  for (const ext of ['sql', 'dbml']) {
    assert.match(read(ext), /"response_status" IS NOT NULL AND "response_status" BETWEEN 200 AND 599/,
      'Completed command must reject SQL NULL status, not permit CHECK UNKNOWN');
  }
});
test('AICD05 original frozen logical models are byte-preserved (newline-normalized)', () => {
  for (const ext of ['sql', 'dbml']) {
    const path = `database/schema/recut-db-v1.${ext}`;
    const original = execFileSync('git', ['show', 'HEAD:' + path], { encoding: 'utf8' });
    assert.equal(readFileSync(path, 'utf8').replace(/\r\n/g, '\n'), original.replace(/\r\n/g, '\n'));
  }
});
test('AICD06 every foreign key restricts deletion and append-only trigger obligations are recorded', () => {
  const sql = read('sql');
  const foreignKeys = sql.split('\n').filter(line => line.includes('FOREIGN KEY'));
  assert.ok(foreignKeys.length >= 15);
  assert.ok(foreignKeys.every(line => line.includes('ON DELETE RESTRICT')));
  assert.doesNotMatch(sql, /CREATE (?:FUNCTION|TRIGGER)/);
  for (const ext of ['sql', 'dbml']) {
    assert.match(read(ext), /BEFORE UPDATE OR DELETE/);
    assert.match(read(ext), /BEFORE TRUNCATE/);
  }
});
