import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
export default async function teardown(){
  const base=process.env.RECUT_CREATIVE_SETUP_SUITE==='1'?'http://127.0.0.1:4313':'http://127.0.0.1:4193';
  const evidence=process.env.RECUT_CS13_EVIDENCE_DIR!;
  const recorded=await readFile(path.join(evidence,'environment.json'),'utf8').catch(()=>undefined);
  if(!recorded){
    // Never infer ownership from a server occupying the port if this execution did not start it.
    const cleanup=await readFile(path.join(evidence,'cleanup.json'),'utf8').catch(()=>undefined);
    if(cleanup&&JSON.parse(cleanup).cleanup!=='PASS')throw Error('Startup cleanup incomplete');
    return;
  }
  const expected=JSON.parse(recorded);
  if(!/^[a-f0-9]{20}$/.test(expected.runId)||expected.project!=='recut-cs13-'+expected.runId)throw Error('Invalid current run identity');
  const response=await fetch(base+'/__cs13/identity',{signal:AbortSignal.timeout(3000)}).catch(()=>undefined);
  if(response?.ok){
    const identity=await response.json();
    if(identity.purpose!=='CS13-COMPOSE'||identity.runId!==expected.runId||identity.project!==expected.project)throw Error('Refusing to stop a different CS13 run');
    const closed=await fetch(base+'/__cs13/shutdown',{method:'POST',headers:{'x-cs13-run':expected.runId},signal:AbortSignal.timeout(5000)});
    if(!closed.ok)throw Error('Cleanup refused');
  }
  for(let n=0;n<150;n++){
    const result=await readFile(path.join(evidence,'cleanup.json'),'utf8').catch(()=>undefined);
    if(result){const value=JSON.parse(result);if(value.project!==expected.project||value.runId!==expected.runId||value.cleanup!=='PASS')throw Error('Cleanup proof mismatch');return;}
    await delay(200);
  }
  throw Error('Cleanup not verified: '+expected.project);
}
