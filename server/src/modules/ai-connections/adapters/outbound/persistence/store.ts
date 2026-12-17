import { sql, getTableColumns, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { aiConnections, aiConnectionVersions, aiModelCatalogs, aiModelSelections, aiModelTests, aiProjectConfigs,
  aiJobExecutionConfigs, aiConnectionCommands, aiConnectionAudit } from '../../../../../shared/database/schema';
import type { ConnectionStore, ConnectionUnit, QueryOptions } from '../../../application/ports/store';
import type { Records, CommandRecord, ProjectRecord } from '../../../domain/records';
import { ConnectionError } from '../../../domain/model';
import { defaults } from './defaults-schema';
import { designTests, designConfigs, designPins } from './design-schema';

export type ConnectionTransaction = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
const tables = { defaults, designTests, designConfigs, designPins, connections: aiConnections, versions: aiConnectionVersions, catalogs: aiModelCatalogs,
  selections: aiModelSelections, tests: aiModelTests, configs: aiProjectConfigs, executions: aiJobExecutionConfigs,
  commands: aiConnectionCommands, audit: aiConnectionAudit };
const camel = (key: string) => key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
function mapRow<T>(row: Record<string, unknown>): T {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [camel(key), value instanceof Date ? value.toISOString() : value])) as T;
}
export class PostgresConnectionUnit implements ConnectionUnit {
  constructor(private readonly db: Pick<RecutDatabase, 'execute'>) {}
  async find<K extends keyof Records>(kind: K, filters: Partial<Records[K]> = {}, options: QueryOptions<Records[K]> = {}): Promise<Records[K][]> {
    const table = tables[kind], columns: Record<string, AnyPgColumn> = getTableColumns(table);
    const column = (name: string) => { const value = columns[name as keyof typeof columns]; if (!value) throw new Error('Unknown connection field'); return value; };
    const terms: SQL[] = Object.entries(filters).map(([key, value]) => value === null ? sql`${column(key)} is null` : sql`${column(key)} = ${value}`);
    if (options.since) terms.push(sql`${column(String(options.since.field))} > ${options.since.value}`);
    const order = options.orderBy ? column(String(options.orderBy)) : undefined;
    if (options.after && order) terms.push(sql`(${order}, ${column('id')}) > (${options.after.value}::timestamptz, ${options.after.id}::uuid)`);
    const result = await this.db.execute(sql`select * from ${table}
      ${terms.length ? sql`where ${sql.join(terms, sql` and `)}` : sql``}
      ${order ? sql`order by ${order} ${options.descending ? sql`desc` : sql`asc`}, ${column('id')} ${options.descending ? sql`desc` : sql`asc`}` : sql``}
      ${options.limit ? sql`limit ${options.limit}` : sql``}`);
    return result.rows.map(row => mapRow<Records[K]>(row));
  }
  async insert<K extends keyof Records>(kind: K, value: Records[K]): Promise<void> {
    const table = tables[kind], columns: Record<string, AnyPgColumn> = getTableColumns(table);
    const entries = Object.entries(value);
    const names = entries.map(([key]) => {
      const column = columns[key as keyof typeof columns]; if (!column) throw new Error('Unknown connection field');
      return sql.identifier(column.name);
    });
    const values = entries.map(([key, value]) => {
      const column = columns[key as keyof typeof columns];
      return column.dataType === 'json' && value !== null ? sql`${JSON.stringify(value)}::jsonb` : sql`${value instanceof Uint8Array ? Buffer.from(value) : value}`;
    });
    await this.db.execute(sql`insert into ${table} (${sql.join(names, sql`,`)}) values (${sql.join(values, sql`,`)})`);
  }
  async updateCommand(id: string, patch: Partial<CommandRecord>) {
    const columns = getTableColumns(aiConnectionCommands);
    const values = Object.entries(patch).map(([key, value]) => {
      const column = columns[key as keyof typeof columns];
      if (!column || !['state','response','responseStatus','outboundStartedAt','finishedAt'].includes(key)) throw new Error('Immutable command field');
      return sql`${sql.identifier(column.name)} = ${column.dataType === 'json' && value !== null ? sql`${JSON.stringify(value)}::jsonb` : sql`${value}`}`;
    });
    await this.db.execute(sql`update ${aiConnectionCommands} set ${sql.join(values, sql`, `)} where id=${id}`);
  }
  async removeCommand(id: string) { await this.db.execute(sql`delete from ${aiConnectionCommands} where id=${id}`); }
  async defaultsAvailable() {
    const result = await this.db.execute(sql`
      select to_regclass('public.ai_system_defaults') is not null
        and exists(select 1 from pg_trigger where tgname='ai_defaults_on_project'
          and tgrelid=to_regclass('public.projects') and tgenabled in ('O','A')) as ready`);
    return result.rows[0]?.ready === true;
  }
  async designAvailable() {
    const result = await this.db.execute(sql`
      select to_regclass('public.design_ai_model_tests') is not null
        and to_regclass('public.design_ai_configs') is not null
        and to_regclass('public.design_ai_job_pins') is not null
        and exists(select 1 from pg_trigger where tgname='design_ai_snapshot'
          and tgrelid=to_regclass('public.design_jobs') and tgenabled in ('O','A')) as ready`);
    return result.rows[0]?.ready === true;
  }
  async assertAdmin(actorId: string) {
    const result = await this.db.execute(sql`select id from users where id=${actorId} and role='admin' and coalesce(status,'active')='active' for share`);
    if (!result.rows.length) throw new ConnectionError(403, 'FORBIDDEN');
  }
  async lockProject(projectId: string) {
    const result = await this.db.execute(sql`select id from projects where id=${projectId} for update`);
    if (!result.rows.length) throw new ConnectionError(404, 'NOT_FOUND');
  }
  async projects(query: { q?: string; ownerId?: string; limit: number; after?: { value: string; id: string } }): Promise<ProjectRecord[]> {
    const terms: SQL[] = [];
    if (query.q) terms.push(sql`(position(lower(${query.q}) in lower(title))>0 or id::text=${query.q})`);
    if (query.ownerId) terms.push(sql`owner_user_id=${query.ownerId}`);
    if (query.after) terms.push(sql`(created_at,id)>(${query.after.value}::timestamptz,${query.after.id}::uuid)`);
    const result = await this.db.execute(sql`select id,title as name,owner_user_id as owner_id,created_at from projects
      ${terms.length ? sql`where ${sql.join(terms, sql` and `)}` : sql``} order by created_at,id limit ${query.limit}`);
    return result.rows.map(row => mapRow<ProjectRecord>(row));
  }
}
export class PostgresConnectionStore implements ConnectionStore {
  constructor(private readonly db: RecutDatabase) {}
  read<T>(action: (unit: ConnectionUnit) => Promise<T>): Promise<T> { return action(new PostgresConnectionUnit(this.db)); }
  transaction<T>(locks: readonly string[], action: (unit: ConnectionUnit) => Promise<T>): Promise<T> {
    return this.db.transaction(async tx => {
      for (const lock of [...new Set(locks)].sort()) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`recut:aic:${lock}`},0))`);
      return action(new PostgresConnectionUnit(tx));
    });
  }
}
