import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { databaseConfig, type DatabaseConfig } from '../../../../../shared/database/config';
import type { GrantFirstAdmin } from '../../../application/use-cases/grant-first-admin';
import type { BootstrapSelector } from '../../../application/ports/bootstrap-user-writer';
import { createAdminBootstrapRuntime } from '../../../index';

export interface BootstrapCliIo { stdout(value: string): void; stderr(value: string): void }
interface BootstrapRuntime { grant: Pick<GrantFirstAdmin, 'execute'>; close(): Promise<void> }
export interface BootstrapCliDependencies {
  connect(config: DatabaseConfig, io: BootstrapCliIo): BootstrapRuntime | Promise<BootstrapRuntime>;
}
function parseArgs(args: readonly string[]): BootstrapSelector {
  if (args.length !== 2 || !['--email', '--id'].includes(args[0])) throw new Error('Invalid arguments.');
  const value = args[1];
  if (!value || value.startsWith('--') || value.includes('\u0000')) throw new Error('Invalid arguments.');
  if (args[0] === '--email') return { email: value };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error('Invalid arguments.');
  return { id: value };
}
async function connect(config: DatabaseConfig, io: BootstrapCliIo): Promise<BootstrapRuntime> {
  return createAdminBootstrapRuntime(config, () => io.stderr('Bootstrap database operation failed.\n'));
}

/** No .env loading or implicit connection target. Dependencies are composed at
 * this inbound boundary so tests can exercise argument/config/cleanup handling. */
export async function runGrantFirstAdmin(args: readonly string[], env: NodeJS.ProcessEnv, io: BootstrapCliIo,
  dependencies: BootstrapCliDependencies = { connect }): Promise<number> {
  let selector: BootstrapSelector;
  try { selector = parseArgs(args); } catch {
    io.stderr('Usage: grant-first-admin --email <email> | --id <uuid>\n'); return 2;
  }
  let runtime: BootstrapRuntime | undefined, id: string | undefined, failed = false;
  try {
    runtime = await dependencies.connect(databaseConfig(env), io);
    id = await runtime.grant.execute(selector);
  } catch { failed = true; }
  finally {
    try { await runtime?.close(); } catch { failed = true; }
  }
  if (failed || !id) { io.stderr('Bootstrap request failed.\n'); return 1; }
  io.stdout(id + '\n'); return 0;
}

// Importing this module only defines the entry point; it never starts the CLI.
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  process.exitCode = await runGrantFirstAdmin(process.argv.slice(2), process.env,
    { stdout: value => { process.stdout.write(value); }, stderr: value => { process.stderr.write(value); } });
}
