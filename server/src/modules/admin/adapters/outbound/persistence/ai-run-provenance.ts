import { sql } from 'drizzle-orm';

/** S-AI-04: the same ->> expression serves statistics and metadata lists. */
export const aiRunProvenance = sql<'simulated' | 'real' | 'unknown'>`case when config->>'simulated' = 'true' then 'simulated'
  when config->>'simulated' = 'false' then 'real' else 'unknown' end`;
