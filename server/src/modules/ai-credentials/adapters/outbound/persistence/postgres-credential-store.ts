import { randomUUID } from 'node:crypto';
import { eq, is, sql } from 'drizzle-orm';
import { PgTransaction } from 'drizzle-orm/pg-core';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { aiProviderCredentialEvents, aiProviderCredentials } from '../../../../../shared/database/schema';
import { providerIndexOf, type AiProviderId } from '../../../domain/provider-id';
import type {
  CredentialStore,
  RemoveCredentialCommand,
  RemoveCredentialResult,
  SetCredentialCommand,
  StoredCredential,
} from '../../../application/ports/credential-store';

// ASCII "RAKY" (0x52414b59): int4 namespace reserved ONLY for AI provider credential locks.
// Never reuse ADMIN_GOVERNANCE_LOCK. Paired with 0-based provider index in AI_PROVIDER_IDS.
export const AI_CREDENTIAL_LOCK_NAMESPACE = 0x52414b59;

type CredentialTx = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];

export function providerAdvisoryKey(provider: AiProviderId): { namespace: number; key: number } {
  return { namespace: AI_CREDENTIAL_LOCK_NAMESPACE, key: providerIndexOf(provider) };
}

function mapCredentialRow(row: typeof aiProviderCredentials.$inferSelect): StoredCredential {
  return {
    provider: row.provider as AiProviderId,
    ciphertext: row.ciphertext,
    iv: row.iv,
    authTag: row.authTag,
    keyVersion: row.keyVersion,
    last4: row.last4,
    revision: row.revision,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Unwrap DrizzleQueryError so encrypted parameter bytes never appear in error.message. */
function toSafePersistenceError(error: unknown): Error {
  if (error instanceof Error && error.message.startsWith('Failed query:') && error.cause instanceof Error) {
    const pgErr = error.cause as Error & { code?: string };
    const safe = new Error(pgErr.message);
    safe.name = pgErr.name || 'DatabaseError';
    if (typeof pgErr.code === 'string') {
      (safe as Error & { code?: string }).code = pgErr.code;
    }
    return safe;
  }
  return error instanceof Error ? error : new Error('Credential store operation failed.');
}

export class PostgresCredentialStore implements CredentialStore {
  constructor(private readonly database: RecutDatabase) {}

  private async withProviderLock<T>(provider: AiProviderId, action: (tx: CredentialTx) => Promise<T>): Promise<T> {
    if (is(this.database, PgTransaction)) {
      throw new Error('PostgresCredentialStore requires a root database context.');
    }
    const { namespace, key } = providerAdvisoryKey(provider);

    try {
      return await this.database.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(${namespace}::int4, ${key}::int4)`);
        return action(tx);
      }, { isolationLevel: 'read committed' });
    } catch (error) {
      throw toSafePersistenceError(error);
    }
  }

  async get(provider: AiProviderId): Promise<StoredCredential | null> {
    const [row] = await this.database
      .select()
      .from(aiProviderCredentials)
      .where(eq(aiProviderCredentials.provider, provider));
    return row ? mapCredentialRow(row) : null;
  }

  async list(): Promise<StoredCredential[]> {
    const rows = await this.database.select().from(aiProviderCredentials);
    return rows
      .map(mapCredentialRow)
      .sort((a, b) => providerIndexOf(a.provider) - providerIndexOf(b.provider));
  }

  async set(command: SetCredentialCommand): Promise<StoredCredential> {
    return this.withProviderLock(command.provider, async (tx) => {
      const [existing] = await tx
        .select()
        .from(aiProviderCredentials)
        .where(eq(aiProviderCredentials.provider, command.provider));

      let saved: typeof aiProviderCredentials.$inferSelect;
      if (!existing) {
        const [inserted] = await tx
          .insert(aiProviderCredentials)
          .values({
            provider: command.provider,
            ciphertext: command.encrypted.ciphertext,
            iv: command.encrypted.iv,
            authTag: command.encrypted.authTag,
            keyVersion: command.encrypted.keyVersion,
            last4: command.last4,
            revision: 1,
            updatedBy: command.actorUserId,
            createdAt: command.now,
            updatedAt: command.now,
          })
          .returning();
        saved = inserted!;
      } else {
        const [updated] = await tx
          .update(aiProviderCredentials)
          .set({
            ciphertext: command.encrypted.ciphertext,
            iv: command.encrypted.iv,
            authTag: command.encrypted.authTag,
            keyVersion: command.encrypted.keyVersion,
            last4: command.last4,
            revision: existing.revision + 1,
            updatedBy: command.actorUserId,
            updatedAt: command.now,
          })
          .where(eq(aiProviderCredentials.provider, command.provider))
          .returning();
        saved = updated!;
      }

      await tx.insert(aiProviderCredentialEvents).values({
        id: randomUUID(),
        provider: command.provider,
        action: 'key.set',
        actorUserId: command.actorUserId,
        last4Before: existing ? existing.last4 : null,
        last4After: command.last4,
        verified: command.verified,
        reason: command.reason,
        createdAt: command.now,
      });

      return mapCredentialRow(saved);
    });
  }

  async remove(command: RemoveCredentialCommand): Promise<RemoveCredentialResult> {
    return this.withProviderLock(command.provider, async (tx) => {
      const [existing] = await tx
        .select({ last4: aiProviderCredentials.last4 })
        .from(aiProviderCredentials)
        .where(eq(aiProviderCredentials.provider, command.provider));

      if (!existing) {
        return { removed: false, previousLast4: null };
      }

      await tx
        .delete(aiProviderCredentials)
        .where(eq(aiProviderCredentials.provider, command.provider));

      await tx.insert(aiProviderCredentialEvents).values({
        id: randomUUID(),
        provider: command.provider,
        action: 'key.removed',
        actorUserId: command.actorUserId,
        last4Before: existing.last4,
        last4After: null,
        verified: false,
        reason: command.reason,
        createdAt: command.now,
      });

      return { removed: true, previousLast4: existing.last4 };
    });
  }
}
