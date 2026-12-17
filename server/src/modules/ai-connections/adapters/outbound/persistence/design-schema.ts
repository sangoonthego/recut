import { integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

// Module-owned read/write projections for the 0012 Design AI extension.
export const designTests = pgTable('design_ai_model_tests', {
  id: uuid('id').primaryKey(),
  selectionId: uuid('selection_id').notNull(),
  capability: varchar('capability', { length: 32 }).notNull(),
  result: varchar('result', { length: 32 }).notNull(),
  adapterVersion: varchar('adapter_version', { length: 64 }).notNull(),
  testedAt: timestamp('tested_at', { withTimezone: true }).notNull(),
});
export const designConfigs = pgTable('design_ai_configs', {
  id: uuid('id').primaryKey(),
  projectId: uuid('project_id').notNull(),
  revision: integer('revision').notNull(),
  understandingId: uuid('understanding_id'),
  plannerId: uuid('planner_id'),
  contentId: uuid('content_id'),
  updatedBy: uuid('updated_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});
export const designPins = pgTable('design_ai_job_pins', {
  jobId: uuid('job_id').primaryKey(),
  projectId: uuid('project_id').notNull(),
  configId: uuid('config_id').notNull(),
});
