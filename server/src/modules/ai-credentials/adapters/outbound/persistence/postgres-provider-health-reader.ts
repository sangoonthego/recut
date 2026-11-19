import { eq } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { aiProviderHealth } from '../../../../../shared/database/schema';
import type { ProviderHealthState } from '../../../domain/provider-health';
import { providerIndexOf, type AiProviderId } from '../../../domain/provider-id';
import type {
  ProviderHealthReader,
  ProviderHealthSnapshot,
} from '../../../application/ports/provider-health-reader';

function mapHealthRow(row: typeof aiProviderHealth.$inferSelect): ProviderHealthSnapshot {
  return {
    provider: row.provider as AiProviderId,
    state: row.state as ProviderHealthState,
    lastOkAt: row.lastOkAt,
    lastErrorAt: row.lastErrorAt,
    lastErrorCategory: (row.lastErrorCategory as ProviderHealthState | null) ?? null,
  };
}

export class PostgresProviderHealthReader implements ProviderHealthReader {
  constructor(private readonly database: RecutDatabase) {}

  async list(): Promise<readonly ProviderHealthSnapshot[]> {
    const rows = await this.database.select().from(aiProviderHealth);
    return rows
      .map(mapHealthRow)
      .sort((a, b) => providerIndexOf(a.provider) - providerIndexOf(b.provider));
  }

  async get(provider: AiProviderId): Promise<ProviderHealthSnapshot | undefined> {
    const [row] = await this.database
      .select()
      .from(aiProviderHealth)
      .where(eq(aiProviderHealth.provider, provider));
    return row ? mapHealthRow(row) : undefined;
  }
}
