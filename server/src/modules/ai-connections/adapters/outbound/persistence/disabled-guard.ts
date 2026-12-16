import { sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { ProviderNotConfiguredError } from '../../../../../shared/kernel/provider-source';
import type { Capability } from '../../../domain/model';

/** Disabling the feature never silently sends managed Jobs or bound steps to legacy providers. */
export async function guardDisabledManagedExecution(db:Pick<RecutDatabase,'execute'>,
  target:{jobId:string}|{projectId:string;capability:Capability}):Promise<void> {
  const table='jobId' in target?'ai_job_execution_configs':'ai_project_configs';
  const exists=await db.execute<{name:string|null}>(sql`select to_regclass(${`public.${table}`})::text as name`);
  if(!exists.rows[0]?.name)return;
  let found:boolean;
  if('jobId' in target){
    const result=await db.execute(sql`select job_id from ai_job_execution_configs where job_id=${target.jobId}`);
    found=result.rows.length>0;
  }else{
    const result=await db.execute<{selection:string|null}>(sql`select case ${target.capability}
      when 'product_profile' then product_profile_selection_id when 'creative_angle' then creative_angle_selection_id
      when 'control_script' then control_script_selection_id end as selection
      from ai_project_configs where project_id=${target.projectId} order by revision desc limit 1`);
    found=!!result.rows[0]?.selection;
  }
  if(found)throw new ProviderNotConfiguredError(['managed-ai-disabled']);
}
