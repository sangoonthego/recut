import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../../database/schema/recut-db-v1.sql', import.meta.url), 'utf8');
const dbml = readFileSync(new URL('../../database/schema/recut-db-v1.dbml', import.meta.url), 'utf8');

// Independent oracle captured BEFORE schema edits using git show at HEAD
// 0c54c848d7c880d464e9889e4931ff08172f4d3a for both logical source files.
const oldTables = [
  'users', 'projects', 'assets', 'jobs', 'ai_runs', 'products', 'product_sources',
  'product_media', 'product_profile_versions', 'creative_setup_versions', 'creative_angles',
  'scripts', 'script_scenes', 'patterns', 'pattern_embeddings', 'pattern_retrievals',
  'intervention_candidates', 'evidence_items', 'experiments', 'variants',
  'variant_validations', 'renders', 'exports',
];
const expectedColumns = [
  ['id', 'uuid', true, true],
  ['actor_user_id', 'uuid', false, false],
  ['actor_kind', 'varchar(16)', true, false],
  ['action', 'varchar(64)', true, false],
  ['target_user_id', 'uuid', false, false],
  ['before', 'jsonb', true, false],
  ['after', 'jsonb', true, false],
  ['reason', 'text', true, false],
  ['request_id', 'varchar(128)', false, false],
  ['created_at', 'timestamptz', true, false],
];
const normalize = value => (value.match(/'(?:''|[^'])*'|"(?:""|[^"])*"|[^'"]+/g) ?? []).map(token => {
  if (token.startsWith("'")) return token; // SQL literal case/whitespace changes values.
  if (token.startsWith('"')) return /^"[a-z_]+"$/.test(token) ? token.slice(1, -1) : token;
  return token.replace(/\s+/g, '').toLowerCase();
}).join('');

// A small delimiter reader handles nested CHECK parentheses / DBML indexes without
// adding a parser dependency or connecting to a database. Strings are not delimiters.
function balanced(source, start, opening, closing) {
  let depth = 1, quote = '';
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
  const match = pattern.exec(source);
  assert.ok(match, `Missing ${label}`);
  return balanced(source, match.index + match[0].lastIndexOf(opening), opening, closing).body;
}
const sqlTable = () => block(sql, /CREATE TABLE\s+"admin_audit_log"\s*\(/, '(', ')', 'SQL admin_audit_log table');
const dbmlTable = () => block(dbml, /Table\s+admin_audit_log\s*\{/, '{', '}', 'DBML admin_audit_log table');

function sqlChecks(body) {
  const checks = [];
  for (const match of body.matchAll(/\bCHECK\s*\(/gi)) {
    const start = match.index + match[0].lastIndexOf('(');
    checks.push({ start: match.index, ...balanced(body, start, '(', ')') });
  }
  return checks;
}

function assertCheckExpressions(expressions) {
  assert.deepEqual(expressions.map(normalize).sort(), [
    "actor_kindin('user','system')",
    "actionin('user.status_changed','user.role_changed')",
    'char_length(reason)between10and500',
    "(actor_kind='user')=(actor_user_idisnotnull)",
  ].sort());
}

function assertSqlColumns(tableBody) {
  let body = tableBody;
  for (const check of sqlChecks(body).reverse()) body = body.slice(0, check.start) + body.slice(check.end);
  const columnPattern = /^\s*"([a-z_]+)"\s+([a-z]+(?:\(\d+\))?)([^\r\n]*)/gm;
  const sqlColumns = [...body.matchAll(columnPattern)].map(([, name, type, tail]) => {
    const settings = tail.trim().replace(/,$/, '').trim().toUpperCase();
    assert.ok(['', 'NOT NULL', 'PRIMARY KEY'].includes(settings), `Unapproved SQL column setting: ${name}: ${settings}`);
    return [name, type, settings === 'NOT NULL' || settings === 'PRIMARY KEY', settings === 'PRIMARY KEY'];
  });
  assert.deepEqual(sqlColumns, expectedColumns);
  assert.equal(body.replace(columnPattern, '').replace(/[\s,]/g, ''), '', 'Unapproved SQL table declaration');
}

function assertDbmlColumns(tableBody) {
  let body = tableBody;
  for (const name of ['checks', 'indexes']) {
    const matches = [...body.matchAll(new RegExp('\\b' + name + '\\s*\\{', 'g'))];
    assert.equal(matches.length, 1, `Exactly one DBML ${name} block is allowed`);
    const match = matches[0];
    const start = match.index + match[0].lastIndexOf('{');
    const { end } = balanced(body, start, '{', '}');
    body = body.slice(0, match.index) + body.slice(end);
  }
  const columnPattern = /^\s*([a-z_]+)\s+([a-z]+(?:\(\d+\))?)(?:\s+\[([^\]]*)\])?\s*$/gm;
  const dbmlColumns = [...body.matchAll(columnPattern)]
    .map(([, name, type, settings = '']) => {
      assert.ok(['', 'not null', 'pk'].includes(settings), `Unapproved DBML column setting: ${name}: ${settings}`);
      return [name, type, settings === 'not null' || settings === 'pk', settings === 'pk'];
    });
  assert.deepEqual(dbmlColumns, expectedColumns);
  assert.equal(body.replace(columnPattern, '').trim(), '', 'Unapproved DBML table declaration');
}

test('ADM-C10: SQL and DBML have exactly the approved audit columns, types, nullability and primary key', () => {
  assertSqlColumns(sqlTable());
  assertDbmlColumns(dbmlTable());
});

test('ADM-C10: unapproved table-level SQL constraints cannot be silently ignored', () => {
  for (const clause of ['UNIQUE ("reason")', 'CONSTRAINT audit_reason_unique UNIQUE ("reason")']) {
    assert.throws(() => assertSqlColumns(sqlTable() + '\n  ' + clause), assert.AssertionError);
  }
});

test('ADM-C10: an extra DBML column cannot hide behind a different indentation level', () => {
  assert.throws(() => assertDbmlColumns(dbmlTable() + '\n    shadow text'), assert.AssertionError);
});

test('ADM-C11: both sources carry exactly the four DB-01 CHECKs and defer append-only triggers to migration', () => {
  assertCheckExpressions(sqlChecks(sqlTable()).map(check => check.body));
  const checks = block(dbmlTable(), /checks\s*\{/, '{', '}', 'DBML audit CHECK block');
  assertCheckExpressions([...checks.matchAll(/`([^`]+)`/g)].map(match => match[1]));
  for (const source of [sql, dbml]) {
    assert.match(source, /BEFORE UPDATE OR DELETE.*row-level/);
    assert.match(source, /BEFORE TRUNCATE.*statement-level/);
    assert.match(source, /physical migration.*not part of (?:the )?logical schema/);
  }
  assert.doesNotMatch(sql.replace(/^\s*--.*$/gm, ''), /\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:TRIGGER|FUNCTION)\b/i);
});

test('ADM-C11: changing an enum literal case or embedded whitespace is rejected in both formats', () => {
  for (const literal of ["'USER.STATUS_CHANGED'", "'user. status_changed'"]) {
    const changedSql = sqlTable().replace("'user.status_changed'", literal);
    assert.throws(() => assertCheckExpressions(sqlChecks(changedSql).map(check => check.body)), assert.AssertionError);
    const changedDbml = dbmlTable().replace("'user.status_changed'", literal);
    const checks = block(changedDbml, /checks\s*\{/, '{', '}', 'mutated DBML CHECK block');
    assert.throws(() => assertCheckExpressions([...checks.matchAll(/`([^`]+)`/g)].map(match => match[1])), assert.AssertionError);
  }
});

test('ADM-C12: audit references use RESTRICT and both indexes have the approved names and ordered columns', () => {
  sqlTable(); dbmlTable();
  const expectedRefs = [
    ['actor_user_id', 'users', 'id', 'on delete restrict'],
    ['target_user_id', 'users', 'id', 'on delete restrict'],
  ];
  const sqlRefs = [...sql.matchAll(/ALTER TABLE\s+"admin_audit_log"\s+ADD FOREIGN KEY\s*\("([a-z_]+)"\)\s+REFERENCES\s+"([a-z_]+)"\s*\("([a-z_]+)"\)\s+([^;]+);/g)]
    .map(([, column, table, target, settings]) => [column, table, target, settings.trim().replace(/\s+/g, ' ').toLowerCase()]);
  assert.deepEqual(sqlRefs, expectedRefs);
  const dbmlRefs = [...dbml.matchAll(/^Ref:\s*admin_audit_log\.([a-z_]+)\s*>\s*([a-z_]+)\.([a-z_]+)\s*\[([^\]]+)\]\s*$/gm)]
    .map(([, column, table, target, settings]) => {
      assert.equal(normalize(settings), 'delete:restrict');
      return [column, table, target, 'on delete restrict'];
    });
  assert.deepEqual(dbmlRefs, expectedRefs);
  const expectedIndexes = [
    ['admin_audit_log_created_at_idx', ['created_at']],
    ['admin_audit_log_target_created_idx', ['target_user_id', 'created_at']],
  ];
  const columns = value => value.replace(/[()"\s]/g, '').split(',');
  const sqlIndexes = [...sql.matchAll(/CREATE\s+(UNIQUE\s+)?INDEX\s+"([a-z_]+)"\s+ON\s+"admin_audit_log"\s*\(([^)]+)\)([^;]*);/g)]
    .map(([, unique, name, fields, suffix]) => {
      assert.equal(unique, undefined); assert.equal(suffix.trim(), '');
      return [name, columns(fields)];
    });
  assert.deepEqual(sqlIndexes, expectedIndexes);
  const indexBlock = block(dbmlTable(), /indexes\s*\{/, '{', '}', 'DBML audit index block');
  const dbmlIndexes = indexBlock.trim().split(/\r?\n/).map(line => {
    const match = line.trim().match(/^(\([a-z_,\s]+\)|[a-z_]+)\s+\[name:\s*'([a-z_]+)'\]$/);
    assert.ok(match, 'Unexpected audit index declaration: ' + line);
    return [match[2], columns(match[1])];
  });
  assert.deepEqual(dbmlIndexes, expectedIndexes);
});

const aikTables = [
  'ai_provider_credentials',
  'ai_provider_credential_events',
  'ai_provider_health',
];

function assertLogicalTables(sqlSource, dbmlSource) {
  for (const [source, pattern] of [[sqlSource, /^CREATE TABLE "([a-z_]+)"/gm], [dbmlSource, /^Table ([a-z_]+) \{/gm]]) {
    const names = [...source.matchAll(pattern)].map(match => match[1]);
    assert.deepEqual(
      names.filter(name => name !== 'admin_audit_log' && !aikTables.includes(name)),
      oldTables,
      'Unapproved table or altered 23-table oracle order',
    );
    assert.equal(
      names.length,
      oldTables.length + 1 + aikTables.length,
      'Only the approved audit and AIK-CONTRACT-02 tables may be added (total 27)',
    );
    assert.equal(names.filter(name => name === 'admin_audit_log').length, 1);
    for (const aikTable of aikTables) {
      assert.equal(names.filter(name => name === aikTable).length, 1, `Missing or duplicated AIK table: ${aikTable}`);
    }
  }
}

test('ADM-C13: independent HEAD oracle retains the same 23 old table names and adds only admin_audit_log and the three AIK-CONTRACT-02 tables', () => {
  assertLogicalTables(sql, dbml);
});

test('ADM-C14: an unapproved table in a cloned SQL or DBML schema is rejected', () => {
  assert.equal(typeof assertLogicalTables, 'function', 'assertLogicalTables helper must exist');
  assert.throws(
    () => assertLogicalTables(sql + '\nCREATE TABLE "unapproved_table" ("id" uuid PRIMARY KEY);', dbml),
    /unapproved|oracle|total|table/i,
  );
  assert.throws(
    () => assertLogicalTables(sql, dbml + '\nTable unapproved_table {\n  id uuid [pk]\n}'),
    /unapproved|oracle|total|table/i,
  );
});

test('ADM-C15: missing an AIK table, duplicating admin_audit_log or reordering old tables in a clone is rejected', () => {
  assert.equal(typeof assertLogicalTables, 'function', 'assertLogicalTables helper must exist');
  assert.throws(
    () => assertLogicalTables(sql.replace('CREATE TABLE "ai_provider_health"', 'CREATE TABLE "dropped_health"'), dbml),
    assert.AssertionError,
  );
  assert.throws(
    () => assertLogicalTables(sql, dbml.replace('Table ai_provider_health {', 'Table dropped_health {')),
    assert.AssertionError,
  );
  assert.throws(
    () => assertLogicalTables(sql + '\nCREATE TABLE "admin_audit_log" ("id" uuid PRIMARY KEY);', dbml),
    assert.AssertionError,
  );
  assert.throws(
    () => assertLogicalTables(sql, dbml + '\nTable admin_audit_log {\n  id uuid [pk]\n}'),
    assert.AssertionError,
  );
  // Swap two old tables ('exports' and 'renders') in SQL and DBML
  const swappedSql = sql
    .replace('CREATE TABLE "renders"', 'CREATE TABLE "tmp_swap"')
    .replace('CREATE TABLE "exports"', 'CREATE TABLE "renders"')
    .replace('CREATE TABLE "tmp_swap"', 'CREATE TABLE "exports"');
  const swappedDbml = dbml
    .replace('Table renders {', 'Table tmp_swap {')
    .replace('Table exports {', 'Table renders {')
    .replace('Table tmp_swap {', 'Table exports {');
  assert.throws(() => assertLogicalTables(swappedSql, dbml), assert.AssertionError);
  assert.throws(() => assertLogicalTables(sql, swappedDbml), assert.AssertionError);
});
