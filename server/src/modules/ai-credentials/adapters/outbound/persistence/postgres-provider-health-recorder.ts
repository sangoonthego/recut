import { sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { aiProviderHealth } from '../../../../../shared/database/schema';
import type { ProviderHealthState } from '../../../domain/provider-health';
import { isAiProviderId, type AiProviderId } from '../../../domain/provider-id';
import type { ProviderHealthRecorder } from '../../../application/ports/provider-health-recorder';

export class PostgresProviderHealthRecorder implements ProviderHealthRecorder {
  constructor(private readonly database: RecutDatabase) {}

  async record(provider: AiProviderId, state: ProviderHealthState, at: Date): Promise<void> {
    if (!isAiProviderId(provider)) return;

    try {
      if (state === 'ok') {
        await this.database
          .insert(aiProviderHealth)
          .values({
            provider,
            state: 'ok',
            lastOkAt: at,
            lastErrorAt: null,
            lastErrorCategory: null,
            updatedAt: at,
          })
          .onConflictDoUpdate({
            target: aiProviderHealth.provider,
            set: {
              state: 'ok',
              lastOkAt: at,
              updatedAt: at,
            },
            setWhere: sql`${aiProviderHealth.updatedAt} <= excluded.updated_at`,
          });
        return;
      }

      await this.database
        .insert(aiProviderHealth)
        .values({
          provider,
          state,
          lastOkAt: null,
          lastErrorAt: at,
          lastErrorCategory: state,
          updatedAt: at,
        })
        .onConflictDoUpdate({
          target: aiProviderHealth.provider,
          set: {
            state,
            lastErrorAt: at,
            lastErrorCategory: state,
            updatedAt: at,
          },
          setWhere: sql`${aiProviderHealth.updatedAt} <= excluded.updated_at`,
        });
    } catch {
      // Best-effort persistence (E4): swallow DB errors so runtime jobs never fail on health updates.
    }
  }
}
