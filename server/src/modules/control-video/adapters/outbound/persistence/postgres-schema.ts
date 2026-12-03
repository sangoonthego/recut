import { sql } from 'drizzle-orm';
import { check, integer, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';
import { scripts, users } from '../../../../../shared/database/schema';

/** Candidate-only mapping. The active Drizzle schema remains on its reviewed migration chain. */
export const controlVideoRevocations = pgTable('control_video_revocations', {
  scriptId: uuid('script_id').notNull().references(() => scripts.id, { onDelete: 'restrict' }),
  scriptRevision: integer('script_revision').notNull(),
  revokedBy: uuid('revoked_by').notNull().references(() => users.id, { onDelete: 'restrict' }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }).notNull(),
}, (table) => [
  primaryKey({ name: 'control_video_revocations_pk', columns: [table.scriptId, table.scriptRevision] }),
  check('control_video_revocations_revision_check', sql`${table.scriptRevision} > 0`),
]);
