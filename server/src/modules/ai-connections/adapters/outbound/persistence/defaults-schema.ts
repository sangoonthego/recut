import { integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export const defaults = pgTable('ai_system_defaults', {
  id: uuid('id').primaryKey(),
  workflow: varchar('workflow', { length: 8 }).notNull(),
  revision: integer('revision').notNull(),
  productProfileSelectionId: uuid('product_profile_selection_id'),
  creativeAngleSelectionId: uuid('creative_angle_selection_id'),
  controlScriptSelectionId: uuid('control_script_selection_id'),
  understandingId: uuid('understanding_id'),
  plannerId: uuid('planner_id'),
  contentId: uuid('content_id'),
  updatedBy: uuid('updated_by').notNull(),
  reason: varchar('reason', { length: 500 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});
