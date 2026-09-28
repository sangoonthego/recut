import { defineConfig } from 'drizzle-kit';

// Offline generate/check commands do not connect. Mutating CLI commands must set DATABASE_URL explicitly.
const databaseUrl = process.env.DATABASE_URL ?? 'postgresql://recut:local-only@127.0.0.1:5432/recut_dev';

export default defineConfig({
  dialect: 'postgresql',
  schema: './server/src/shared/database/schema.ts',
  out: './database/migrations',
  dbCredentials: { url: databaseUrl },
  strict: true,
  verbose: true,
});
