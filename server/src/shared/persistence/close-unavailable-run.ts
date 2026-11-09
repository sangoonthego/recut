import { and, eq } from 'drizzle-orm';
import type { RecutDatabase } from '../database/client';
import { aiRuns } from '../database/schema';

export async function closeUnavailableRun(database: RecutDatabase, runId: string, latencyMs: number) {
  const rows = await database.update(aiRuns).set({ status: 'failed', errorCode: 'AI_PROVIDER_ERROR',
    latencyMs, completedAt: new Date() }).where(and(eq(aiRuns.id, runId), eq(aiRuns.status, 'running')))
    .returning({ id: aiRuns.id });
  if (rows.length !== 1) throw new Error('Cannot switch models after the AI run has closed.');
}
