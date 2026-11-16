import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const readText = rel => readFileSync(resolve(root, rel), 'utf8');
const sql = () => readText('database/schema/recut-db-v1.sql');
const dbml = () => readText('database/schema/recut-db-v1.dbml');
const keysContract = () => JSON.parse(readText('contracts/schemas/ai-provider-keys-v1.json'));

// Independent literal oracle captured from git show a432d74:database/schema/recut-db-v1.{sql,dbml}
// BEFORE any schema edits in AIK-CONTRACT-02.
const old24Tables = [
  'users',
  'admin_audit_log',
  'projects',
  'assets',
  'jobs',
  'ai_runs',
  'products',
  'product_sources',
  'product_media',
  'product_profile_versions',
  'creative_setup_versions',
  'creative_angles',
  'scripts',
  'script_scenes',
  'patterns',
  'pattern_embeddings',
  'pattern_retrievals',
  'intervention_candidates',
  'evidence_items',
  'experiments',
  'variants',
  'variant_validations',
  'renders',
  'exports',
];
const old23Tables = old24Tables.filter(name => name !== 'admin_audit_log');

const newTables = [
  'ai_provider_credentials',
  'ai_provider_credential_events',
  'ai_provider_health',
];

const expectedColumns = {
  ai_provider_credentials: [
    ['provider', 'varchar(32)', true, true],
    ['ciphertext', 'bytea', true, false],
    ['iv', 'bytea', true, false],
    ['auth_tag', 'bytea', true, false],
    ['key_version', 'integer', true, false],
    ['last4', 'varchar(4)', true, false],
    ['revision', 'integer', true, false],
    ['updated_by', 'uuid', true, false],
    ['created_at', 'timestamptz', true, false],
    ['updated_at', 'timestamptz', true, false],
  ],
  ai_provider_credential_events: [
    ['id', 'uuid', true, true],
    ['provider', 'varchar(32)', true, false],
    ['action', 'varchar(24)', true, false],
    ['actor_user_id', 'uuid', true, false],
    ['last4_before', 'varchar(4)', false, false],
    ['last4_after', 'varchar(4)', false, false],
    ['verified', 'boolean', true, false],
    ['reason', 'text', false, false],
    ['created_at', 'timestamptz', true, false],
  ],
  ai_provider_health: [
    ['provider', 'varchar(32)', true, true],
    ['state', 'varchar(24)', true, false],
    ['last_ok_at', 'timestamptz', false, false],
    ['last_error_at', 'timestamptz', false, false],
    ['last_error_category', 'varchar(32)', false, false],
    ['updated_at', 'timestamptz', true, false],
  ],
};

const expectedChecks = {
  ai_provider_credentials: [
    "providerin('xkiro','groq','openai','gemini')",
    'octet_length(ciphertext)>0',
    'octet_length(iv)=12',
    'octet_length(auth_tag)=16',
    'key_version>=1',
    'char_length(last4)=4',
    'revision>=1',
  ],
  ai_provider_credential_events: [
    "providerin('xkiro','groq','openai','gemini')",
    "actionin('key.set','key.removed')",
    'last4_beforeisnullorchar_length(last4_before)=4',
    'last4_afterisnullorchar_length(last4_after)=4',
    'reasonisnullorchar_length(reason)between1and500',
    "(action='key.set')=(last4_afterisnotnull)",
    "action<>'key.removed'orlast4_beforeisnotnull",
  ],
  ai_provider_health: [
    "providerin('xkiro','groq','openai','gemini')",
    "statein('ok','auth_rejected','quota_limited','upstream_unavailable','not_configured')",
    "last_error_categoryisnullorlast_error_categoryin('auth_rejected','quota_limited','upstream_unavailable','not_configured')",
    '(last_error_atisnull)=(last_error_categoryisnull)',
  ],
};

const normalize = value => (value.match(/'(?:''|[^'])*'|"(?:""|[^"])*"|[^'"]+/g) ?? []).map(token => {
  if (token.startsWith("'")) return token;
  if (token.startsWith('"')) return /^"[a-z0-9_]+"$/.test(token) ? token.slice(1, -1) : token;
  return token.replace(/\s+/g, '').toLowerCase();
}).join('');

function balanced(source, start, opening, closing) {
  let depth = 1;
  let quote = '';
  for (let i = start + 1; i < source.length; i++) {
    const char = source[i];
    if (quote) {
      if (char === '\\') i++;
      else if (char === quote) {
        if (source[i + 1] === quote) i++;
        else quote = '';
      }
    } else if (['\'', '"', '`'].includes(char)) quote = char;
    else if (char === opening) depth++;
    else if (char === closing && --depth === 0) return { body: source.slice(start + 1, i), end: i + 1 };
  }
  assert.fail('Unclosed logical schema block');
}

function block(source, pattern, opening, closing, label) {
  const matches = [...source.matchAll(pattern)];
  assert.equal(matches.length, 1, `Expected exactly one ${label}, found ${matches.length}`);
  const match = matches[0];
  return balanced(source, match.index + match[0].lastIndexOf(opening), opening, closing).body;
}

const sqlTableBody = (source, name) =>
  block(source, new RegExp(`CREATE TABLE\\s+"${name}"\\s*\\(`, 'g'), '(', ')', `SQL ${name} table`);
const dbmlTableBody = (source, name) =>
  block(source, new RegExp(`Table\\s+${name}\\s*\\{`, 'g'), '{', '}', `DBML ${name} table`);

function sqlChecks(body) {
  const checks = [];
  for (const match of body.matchAll(/\bCHECK\s*\(/gi)) {
    const start = match.index + match[0].lastIndexOf('(');
    checks.push({ start: match.index, ...balanced(body, start, '(', ')') });
  }
  return checks;
}

function dbmlChecks(body) {
  const matches = [...body.matchAll(/\bchecks\s*\{/g)];
  assert.equal(matches.length, 1, 'Expected exactly one DBML checks block');
  const start = matches[0].index + matches[0][0].lastIndexOf('{');
  return [...balanced(body, start, '{', '}').body.matchAll(/`([^`]+)`/g)].map(m => m[1]);
}

function extractInLiterals(normalizedExpr, column) {
  const match = normalizedExpr.match(new RegExp(`${column}in\\(([^)]+)\\)`));
  assert.ok(match, `Missing IN(...) list for ${column} in ${normalizedExpr}`);
  return [...match[1].matchAll(/'([^']*)'/g)].map(m => m[1]);
}

test('AIK-D01: both .sql and .dbml declare each of the three AIK tables once, contiguously after admin_audit_log and before projects', () => {
  const expectedOrder = ['users', 'admin_audit_log', ...newTables, 'projects'];
  for (const [label, source, pattern] of [
    ['SQL', sql(), /^CREATE TABLE "([a-z_]+)"/gm],
    ['DBML', dbml(), /^Table ([a-z_]+) \{/gm],
  ]) {
    const names = [...source.matchAll(pattern)].map(m => m[1]);
    for (const name of newTables) {
      assert.equal(names.filter(n => n === name).length, 1, `${label}: expected exactly one ${name}`);
    }
    const adminIdx = names.indexOf('admin_audit_log');
    assert.ok(adminIdx >= 1, `${label}: missing admin_audit_log`);
    assert.deepEqual(names.slice(adminIdx - 1, adminIdx + 5), expectedOrder, `${label}: contiguous placement mismatch`);
  }
});

test('AIK-D02: each new table has the exact approved columns, types, NOT NULL and primary key in both .sql and .dbml', () => {
  const sqlSrc = sql();
  const dbmlSrc = dbml();
  for (const table of newTables) {
    // SQL columns
    let sqlBody = sqlTableBody(sqlSrc, table);
    for (const check of sqlChecks(sqlBody).reverse()) {
      sqlBody = sqlBody.slice(0, check.start) + sqlBody.slice(check.end);
    }
    const sqlColPat = /^\s*"([a-z0-9_]+)"\s+([a-z]+(?:\(\d+\))?)([^\r\n]*)/gm;
    const actualSqlCols = [...sqlBody.matchAll(sqlColPat)].map(([, name, type, tail]) => {
      const settings = tail.trim().replace(/,$/, '').trim().toUpperCase();
      assert.ok(['', 'NOT NULL', 'PRIMARY KEY'].includes(settings), `SQL ${table}.${name} unapproved setting: ${settings}`);
      return [name, type, settings === 'NOT NULL' || settings === 'PRIMARY KEY', settings === 'PRIMARY KEY'];
    });
    assert.deepEqual(actualSqlCols, expectedColumns[table], `SQL columns mismatch on ${table}`);
    assert.equal(sqlBody.replace(sqlColPat, '').replace(/[\s,]/g, ''), '', `Unapproved SQL declaration in ${table}`);

    // DBML columns
    let dbmlBody = dbmlTableBody(dbmlSrc, table);
    for (const blockName of ['checks', 'indexes']) {
      const matches = [...dbmlBody.matchAll(new RegExp(`\\b${blockName}\\s*\\{`, 'g'))];
      if (blockName === 'indexes' && table !== 'ai_provider_credential_events') {
        assert.equal(matches.length, 0, `DBML ${table} must not have an indexes block`);
        continue;
      }
      assert.equal(matches.length, 1, `DBML ${table} must have one ${blockName} block`);
      const start = matches[0].index + matches[0][0].lastIndexOf('{');
      const { end } = balanced(dbmlBody, start, '{', '}');
      dbmlBody = dbmlBody.slice(0, matches[0].index) + dbmlBody.slice(end);
    }
    const dbmlColPat = /^\s*([a-z0-9_]+)\s+([a-z]+(?:\(\d+\))?)(?:\s+\[([^\]]*)\])?\s*$/gm;
    const actualDbmlCols = [...dbmlBody.matchAll(dbmlColPat)].map(([, name, type, settings = '']) => {
      assert.ok(['', 'not null', 'pk'].includes(settings), `DBML ${table}.${name} unapproved setting: ${settings}`);
      return [name, type, settings === 'not null' || settings === 'pk', settings === 'pk'];
    });
    assert.deepEqual(actualDbmlCols, expectedColumns[table], `DBML columns mismatch on ${table}`);
    assert.equal(dbmlBody.replace(dbmlColPat, '').trim(), '', `Unapproved DBML declaration in ${table}`);
  }
});

test('AIK-D03: CHECK constraints on all three tables match exact design expressions in both .sql and .dbml', () => {
  const sqlSrc = sql();
  const dbmlSrc = dbml();
  for (const table of newTables) {
    const sqlExprs = sqlChecks(sqlTableBody(sqlSrc, table)).map(c => normalize(c.body)).sort();
    const dbmlExprs = dbmlChecks(dbmlTableBody(dbmlSrc, table)).map(normalize).sort();
    const expected = [...expectedChecks[table]].sort();
    assert.deepEqual(sqlExprs, expected, `SQL CHECK mismatch on ${table}`);
    assert.deepEqual(dbmlExprs, expected, `DBML CHECK mismatch on ${table}`);
  }
});

test('AIK-D04: provider CHECK enums and health state enums match AiProviderId and AiProviderHealthState in contracts/schemas/ai-provider-keys-v1.json', () => {
  const schema = keysContract();
  const expectedProviders = schema.$defs.AiProviderId.enum;
  const expectedStates = schema.$defs.AiProviderHealthState.enum;
  const expectedErrorCats = expectedStates.filter(s => s !== 'ok');

  const sqlSrc = sql();
  const dbmlSrc = dbml();

  for (const table of newTables) {
    const sqlNorms = sqlChecks(sqlTableBody(sqlSrc, table)).map(c => normalize(c.body));
    const dbmlNorms = dbmlChecks(dbmlTableBody(dbmlSrc, table)).map(normalize);
    const sqlProv = sqlNorms.find(e => e.startsWith('providerin('));
    const dbmlProv = dbmlNorms.find(e => e.startsWith('providerin('));
    assert.ok(sqlProv && dbmlProv, `Missing provider IN check on ${table}`);
    assert.deepEqual(extractInLiterals(sqlProv, 'provider'), expectedProviders, `SQL ${table} provider enum mismatch`);
    assert.deepEqual(extractInLiterals(dbmlProv, 'provider'), expectedProviders, `DBML ${table} provider enum mismatch`);
  }

  const sqlHealth = sqlChecks(sqlTableBody(sqlSrc, 'ai_provider_health')).map(c => normalize(c.body));
  const dbmlHealth = dbmlChecks(dbmlTableBody(dbmlSrc, 'ai_provider_health')).map(normalize);
  assert.deepEqual(
    extractInLiterals(sqlHealth.find(e => e.startsWith('statein(')), 'state'),
    expectedStates,
    'SQL ai_provider_health.state enum mismatch',
  );
  assert.deepEqual(
    extractInLiterals(dbmlHealth.find(e => e.startsWith('statein(')), 'state'),
    expectedStates,
    'DBML ai_provider_health.state enum mismatch',
  );
  assert.deepEqual(
    extractInLiterals(sqlHealth.find(e => e.includes('last_error_categoryin(')), 'last_error_category'),
    expectedErrorCats,
    'SQL ai_provider_health.last_error_category enum mismatch',
  );
  assert.deepEqual(
    extractInLiterals(dbmlHealth.find(e => e.includes('last_error_categoryin(')), 'last_error_category'),
    expectedErrorCats,
    'DBML ai_provider_health.last_error_category enum mismatch',
  );
});

test('AIK-D05: exactly two new RESTRICT FKs to users.id exist and no FKs exist between the three new tables', () => {
  const sqlSrc = sql();
  const dbmlSrc = dbml();
  for (const table of newTables) {
    sqlTableBody(sqlSrc, table);
    dbmlTableBody(dbmlSrc, table);
  }
  const expectedRefs = [
    ['ai_provider_credentials', 'updated_by', 'users', 'id', 'on delete restrict'],
    ['ai_provider_credential_events', 'actor_user_id', 'users', 'id', 'on delete restrict'],
  ];

  const sqlAllRefs = [...sqlSrc.matchAll(
    /ALTER TABLE\s+"([a-z_]+)"\s+ADD FOREIGN KEY\s*\("([a-z_]+)"\)\s+REFERENCES\s+"([a-z_]+)"\s*\("([a-z_]+)"\)\s*([^;]+);/g,
  )]
    .map(([, fromTable, col, toTable, toCol, tail]) => [
      fromTable, col, toTable, toCol, tail.trim().replace(/\s+/g, ' ').toLowerCase(),
    ])
    .filter(([fromTable, , toTable]) => newTables.includes(fromTable) || newTables.includes(toTable));
  assert.deepEqual(sqlAllRefs, expectedRefs, 'SQL foreign keys involving new tables mismatch');

  const dbmlAllRefs = [...dbmlSrc.matchAll(
    /^Ref:\s*([a-z_]+)\.([a-z_]+)\s*>\s*([a-z_]+)\.([a-z_]+)\s*\[([^\]]+)\]\s*$/gm,
  )]
    .map(([, fromTable, col, toTable, toCol, settings]) => {
      if (newTables.includes(fromTable) || newTables.includes(toTable)) {
        assert.equal(normalize(settings), 'delete:restrict');
        return [fromTable, col, toTable, toCol, 'on delete restrict'];
      }
      return null;
    })
    .filter(Boolean);
  assert.deepEqual(dbmlAllRefs, expectedRefs, 'DBML Refs involving new tables mismatch');
});

test('AIK-D06: exactly one index ai_provider_credential_events_provider_created_idx exists on (provider, created_at) and no other index on the three tables', () => {
  const sqlSrc = sql();
  const dbmlSrc = dbml();
  for (const table of newTables) {
    sqlTableBody(sqlSrc, table);
    dbmlTableBody(dbmlSrc, table);
  }

  const expectedIdx = [
    ['ai_provider_credential_events', 'ai_provider_credential_events_provider_created_idx', ['provider', 'created_at']],
  ];
  const cols = value => value.replace(/[()"\s]/g, '').split(',');

  const sqlNewIndexes = [...sqlSrc.matchAll(
    /CREATE\s+(UNIQUE\s+)?INDEX\s+"([a-z_]+)"\s+ON\s+"([a-z_]+)"\s*\(([^)]+)\)([^;]*);/g,
  )]
    .filter(([, , , table]) => newTables.includes(table))
    .map(([, unique, idxName, table, fields, suffix]) => {
      assert.equal(unique, undefined, `New index ${idxName} must be non-unique`);
      assert.equal(suffix.trim(), '', `Unexpected suffix on ${idxName}`);
      return [table, idxName, cols(fields)];
    });
  assert.deepEqual(sqlNewIndexes, expectedIdx, 'SQL indexes on new tables mismatch');

  const dbmlNewIndexes = [];
  for (const table of newTables) {
    const body = dbmlTableBody(dbmlSrc, table);
    const idxMatches = [...body.matchAll(/\bindexes\s*\{/g)];
    if (table !== 'ai_provider_credential_events') {
      assert.equal(idxMatches.length, 0, `${table} must not declare indexes in DBML`);
      continue;
    }
    assert.equal(idxMatches.length, 1);
    const start = idxMatches[0].index + idxMatches[0][0].lastIndexOf('{');
    const idxBody = balanced(body, start, '{', '}').body.trim();
    for (const line of idxBody.split(/\r?\n/)) {
      const m = line.trim().match(/^(\([a-z_,\s]+\)|[a-z_]+)\s+\[name:\s*'([a-z_]+)'\]$/);
      assert.ok(m, `Unexpected DBML index line: ${line}`);
      dbmlNewIndexes.push([table, m[2], cols(m[1])]);
    }
  }
  assert.deepEqual(dbmlNewIndexes, expectedIdx, 'DBML indexes on new tables mismatch');
});

test('AIK-D07: physical append-only comment is present for ai_provider_credential_events in both files and no triggers/functions exist in .sql', () => {
  const sqlSrc = sql();
  const dbmlSrc = dbml();
  sqlTableBody(sqlSrc, 'ai_provider_credential_events');
  dbmlTableBody(dbmlSrc, 'ai_provider_credential_events');

  for (const [label, src] of [['SQL', sqlSrc], ['DBML', dbmlSrc]]) {
    assert.match(
      src,
      /ai_provider_credential_events[\s\S]*BEFORE UPDATE OR DELETE[\s\S]*row-level|BEFORE UPDATE OR DELETE.*row-level[\s\S]*ai_provider_credential_events/,
      `${label}: missing row-level BEFORE UPDATE OR DELETE comment for ai_provider_credential_events`,
    );
    assert.match(
      src,
      /ai_provider_credential_events[\s\S]*BEFORE TRUNCATE[\s\S]*statement-level|BEFORE TRUNCATE.*statement-level[\s\S]*ai_provider_credential_events/,
      `${label}: missing statement-level BEFORE TRUNCATE comment for ai_provider_credential_events`,
    );
  }
  assert.match(sqlSrc, /COMMENT ON TABLE "ai_provider_credentials"/);
  assert.match(sqlSrc, /COMMENT ON TABLE "ai_provider_credential_events"/);
  assert.match(sqlSrc, /COMMENT ON TABLE "ai_provider_health"/);
  assert.doesNotMatch(sqlSrc.replace(/^\s*--.*$/gm, ''), /\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:TRIGGER|FUNCTION)\b/i);
});

test('AIK-D08: no plaintext secret column names exist in the three new tables; encrypted key is ciphertext bytea', () => {
  const forbidden = new Set(['api_key', 'key', 'secret', 'plaintext', 'token']);
  const sqlSrc = sql();
  const dbmlSrc = dbml();

  for (const table of newTables) {
    let sqlBody = sqlTableBody(sqlSrc, table);
    for (const check of sqlChecks(sqlBody).reverse()) {
      sqlBody = sqlBody.slice(0, check.start) + sqlBody.slice(check.end);
    }
    const cols = [...sqlBody.matchAll(/^\s*"([a-z_]+)"\s+([a-z]+(?:\(\d+\))?)/gm)].map(([, n, t]) => [n, t]);
    for (const [colName] of cols) {
      assert.ok(!forbidden.has(colName), `Forbidden secret column "${colName}" in SQL ${table}`);
    }
    if (table === 'ai_provider_credentials') {
      assert.ok(cols.some(([n, t]) => n === 'ciphertext' && t === 'bytea'), 'SQL ciphertext must be bytea');
    }

    let dbmlBody = dbmlTableBody(dbmlSrc, table);
    for (const blockName of ['checks', 'indexes']) {
      for (const m of [...dbmlBody.matchAll(new RegExp(`\\b${blockName}\\s*\\{`, 'g'))].reverse()) {
        const start = m.index + m[0].lastIndexOf('{');
        const { end } = balanced(dbmlBody, start, '{', '}');
        dbmlBody = dbmlBody.slice(0, m.index) + dbmlBody.slice(end);
      }
    }
    const dbmlCols = [...dbmlBody.matchAll(/^\s*([a-z_]+)\s+([a-z]+(?:\(\d+\))?)/gm)].map(([, n, t]) => [n, t]);
    for (const [colName] of dbmlCols) {
      assert.ok(!forbidden.has(colName), `Forbidden secret column "${colName}" in DBML ${table}`);
    }
    if (table === 'ai_provider_credentials') {
      assert.ok(dbmlCols.some(([n, t]) => n === 'ciphertext' && t === 'bytea'), 'DBML ciphertext must be bytea');
    }
  }
});

test('AIK-D09: existing 24 tables remain byte-identical to git commit a432d74 when new AIK blocks are stripped', () => {
  const norm = value => value.replace(/\r\n/g, '\n');
  const baseSql = norm(execFileSync('git', ['-C', root, 'show', 'a432d74:database/schema/recut-db-v1.sql'], { encoding: 'utf8' }));
  const baseDbml = norm(execFileSync('git', ['-C', root, 'show', 'a432d74:database/schema/recut-db-v1.dbml'], { encoding: 'utf8' }));

  const strippedSql = norm(sql())
    .replace(/\n-- AI provider credential & health metadata \(AI-KEYS-PLAN-01 \/ AIK-CONTRACT-02\)[\s\S]*?(?=\nCREATE TABLE "projects")/, '')
    .replace(/\n\nCREATE INDEX "ai_provider_credential_events_provider_created_idx"[^\n]*;/g, '')
    .replace(/\n\nCOMMENT ON TABLE "ai_provider_(?:credentials|credential_events|health)" IS '[^']*';/g, '')
    .replace(/\n\nALTER TABLE "ai_provider_(?:credentials|credential_events)" ADD FOREIGN KEY[^\n]*;/g, '');

  const strippedDbml = norm(dbml())
    .replace(/\n\/\/ AI provider credential & health metadata \(AI-KEYS-PLAN-01 \/ AIK-CONTRACT-02\)[\s\S]*?(?=\nTable projects \{)/, '')
    .replace(/\n\nRef: ai_provider_credentials\.updated_by > users\.id \[delete: restrict\]\nRef: ai_provider_credential_events\.actor_user_id > users\.id \[delete: restrict\]/, '');

  assert.equal(strippedSql, baseSql, 'SQL 24 existing tables/statements must stay byte-identical to a432d74');
  assert.equal(strippedDbml, baseDbml, 'DBML 24 existing tables/refs must stay byte-identical to a432d74');
});

test('AIK-D10: total table count is 27 in both files and removing admin_audit_log + three AIK tables leaves exact 23 old tables', () => {
  for (const [label, source, pattern] of [
    ['SQL', sql(), /^CREATE TABLE "([a-z_]+)"/gm],
    ['DBML', dbml(), /^Table ([a-z_]+) \{/gm],
  ]) {
    const names = [...source.matchAll(pattern)].map(m => m[1]);
    assert.equal(names.length, 27, `${label}: expected 27 total tables`);
    assert.deepEqual(
      names.filter(n => n !== 'admin_audit_log' && !newTables.includes(n)),
      old23Tables,
      `${label}: 23 old tables oracle mismatch`,
    );
  }
});
