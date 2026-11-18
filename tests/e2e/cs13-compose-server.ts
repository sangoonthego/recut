import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import react from '@vitejs/plugin-react';
import { createDatabaseContext } from '../../server/src/infrastructure/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { startDispatcher } from '../../server/src/infrastructure/queue/dispatcher';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import { runtimeConfig } from '../../server/src/infrastructure/config/runtime';

const evidence = path.resolve(process.env.RECUT_CS13_EVIDENCE_DIR!);
const repoRoot=path.resolve(fileURLToPath(new URL('../..',import.meta.url))).toLowerCase();
if (!process.env.RECUT_CS13_EVIDENCE_DIR || evidence.toLowerCase()===repoRoot || evidence.toLowerCase().startsWith(repoRoot + path.sep)) throw Error('External evidence required');
const runId = randomBytes(10).toString('hex'), project = 'recut-cs13-' + runId;
const password = randomBytes(24).toString('hex'), token = randomBytes(24).toString('hex');
const featureSuite = process.env.RECUT_CREATIVE_SETUP_SUITE === '1';
const foreignToken = randomBytes(24).toString('hex'), foreignOwner = randomUUID();
const suiteRunId = process.env.RECUT_FEATURE_RUN_ID;
const performanceToken = process.env.RECUT_FEATURE_PERF_TOKEN;
if (featureSuite && (!/^[a-f0-9]{32}$/.test(suiteRunId ?? '') || !/^[a-f0-9]{48}$/.test(performanceToken ?? '')))
  throw Error('Missing owned feature-suite identity');
const composeFile = path.resolve('tests/e2e/cs13.compose.yaml'), envFile = path.join(evidence, 'compose-empty.env');
const docker = (args: string[]) => execFileSync('docker', ['--context','desktop-linux',...args],
  { env: { ...process.env, RECUT_CS13_DB_PASSWORD: password }, encoding: 'utf8', stdio: ['ignore','pipe','pipe'], timeout: 90000 }).trim();
const compose = (args: string[]) => docker(['compose','--env-file',envFile,'-f',composeFile,'-p',project,...args]);
let database: ReturnType<typeof createDatabaseContext> | undefined;
let backend: Awaited<ReturnType<typeof composeApp>> | undefined;
let frontend: Awaited<ReturnType<typeof preview>> | undefined;
let dispatcher: ReturnType<typeof startDispatcher> | undefined;
let created = false, closing: Promise<void> | undefined;
const metadata: Record<string, unknown> = { runId, project, infrastructure:'Docker Compose', provider:'fake' };
function close() {
  return closing ??= (async () => {
    const failures:string[]=[];
    for(const [label,operation] of [
      ['frontend',()=>frontend?.close()],['dispatcher',()=>dispatcher?.stop()],
      ['backend',()=>backend?.app.close()],['database',()=>database?.close()],
    ] as const){try{await operation();}catch{failures.push(label);}}
    try { if (created) {
      const ids = compose(['ps','-a','-q']).split(/\r?\n/).filter(Boolean);
      for (const id of ids) {
        const label = docker(['inspect','--format','{{index .Config.Labels "com.docker.compose.project"}}',id]);
        if (label !== project) throw Error('Refusing unowned cleanup');
      }
      compose(['down']);
      if (compose(['ps','-a','-q'])) throw Error('Owned containers remain');
    } } catch { failures.push('owned-compose-cleanup'); }
    await writeFile(path.join(evidence,'cleanup.json'),JSON.stringify({ project,runId,
      cleanup:failures.length?'FAIL':'PASS',failures,
      manualInspection:['docker','--context','desktop-linux','compose','--env-file',envFile,'-f',composeFile,'-p',project,'ps','-a'],
    }),{flag:'wx'});
    if(failures.length)throw Error('CS13 owned cleanup incomplete; inspect cleanup.json for project identity');
  })();
}
for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal, () => {
  void close().then(()=>process.exit(0),()=>process.exit(1));
});
try {
  await mkdir(evidence,{recursive:true});
  await writeFile(envFile,'',{flag:'wx'});
  const ownershipPending = path.join(evidence, 'ownership-pending.json');
  await writeFile(ownershipPending, JSON.stringify({ purpose: 'CS13-COMPOSE', runId, project,
    pid: process.pid, started: new Date().toISOString() }), { flag: 'wx' });
  await rename(ownershipPending, path.join(evidence, 'ownership.json'));
  created = true; compose(['up','-d','--wait']);
  const port = /^127\.0\.0\.1:(\d+)$/.exec(compose(['port','postgres','5432']))?.[1];
  if (!port || Number(port)<=1024 || ['5432','54322'].includes(port)) throw Error('Unsafe DB binding');
  database = createDatabaseContext({ connectionString:'postgres://postgres:'+password+'@127.0.0.1:'+port+'/recut_cs13_test',
    poolMax:5,idleTimeoutMs:5000,statementTimeoutMs:20000 });
  if ((await database.pool.query('select current_database() as name')).rows[0]?.name !== 'recut_cs13_test') throw Error('Wrong DB');
  await migrateDatabase(database); await migrateDatabase(database);
  const schema = (await database.pool.query("select (select count(*) from drizzle.__drizzle_migrations)::int as migrations,(select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE')::int as tables")).rows[0];
  if (schema.migrations!==6 || schema.tables!==23) throw Error('Schema verification failed');
  metadata.schema=schema;
  const ownedEnv = {
    AUTH_MODE:'dev',RECUT_DEV_TOKEN:token,NODE_ENV:'test',SWAGGER_ENABLED:'false',
    RECUT_AI_PROVIDER:'fake',RECUT_ANGLE_PROVIDER:'fake',RECUT_SCRIPT_PROVIDER:'fake',
  };
  const ownedAuth = runtimeConfig(ownedEnv);
  if (ownedAuth.mode !== 'dev') throw Error('Owned test identity must use dev auth');
  backend = await composeApp({ database,logger:false,env:ownedEnv,
    verifier:featureSuite?new DevIdentityVerifier(new Map([[token,ownedAuth.ownerId],[foreignToken,foreignOwner]])):undefined });
  if(featureSuite)await backend.foundation.createUser({id:foreignOwner,email:'foreign-suite@recut.invalid'});
  for (const worker of backend.composition.workers) await worker.recoverInterruptedJobs();
  dispatcher = startDispatcher(backend.composition.workers.map(w=>({jobType:w.jobType,run:()=>w.processNext()})),
    ()=>{ console.error('CS13 deterministic worker failure'); });
  await backend.app.listen({host:'127.0.0.1',port:0});
  const address=backend.app.server.address();
  if (!address || typeof address==='string') throw Error('No backend address');
  const target='http://127.0.0.1:'+address.port;
  const health=await fetch(target+'/api/v1/health');
  if (!health.ok) throw Error('Backend health failed');
  const denied=await fetch(target+'/api/v1/projects');
  if (denied.status!==401) throw Error('Auth guard missing');
  metadata.backendHealth=health.status;metadata.anonymousDenied=denied.status;
  const bundle=path.join(evidence,'bundle');
  await build({configFile:false,envFile:false,plugins:[react()],resolve:{alias:{'@':path.resolve('src')}},
    define:{'import.meta.env.VITE_AUTH_MODE':JSON.stringify('dev')},build:{outDir:bundle,emptyOutDir:false},logLevel:'warn'});
  frontend=await preview({configFile:false,envFile:false,build:{outDir:bundle},logLevel:'warn',
    plugins:[{name:'cs13-owned-identity',configurePreviewServer(server){
      server.middlewares.use('/__e2e/identity',(_req,res)=>{res.setHeader('content-type','application/json');
        res.end(JSON.stringify({purpose:'FE-CONTROL-SCRIPT-01',database:'owned-container',provider:'fake'}));});
      server.middlewares.use('/__cs13/identity',(_req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({purpose:'CS13-COMPOSE',runId,project}));});
      if(featureSuite)server.middlewares.use('/__recut_perf_ready',(req,res)=>{
        if(req.headers.authorization!=='Bearer '+performanceToken){res.statusCode=401;res.end();return;}
        res.setHeader('content-type','application/json');res.end(JSON.stringify({runId:suiteRunId}));
      });
      server.middlewares.use('/__cs13/shutdown',(req,res)=>{
        if(req.method!=='POST'||req.headers['x-cs13-run']!==runId){res.statusCode=403;res.end();return;}
        res.setHeader('Connection','close');res.end('closing');
        setImmediate(()=>{void close().then(()=>process.exit(0),()=>process.exit(1));});
      });
    }}],preview:{host:'127.0.0.1',port:featureSuite?4313:4193,strictPort:true,proxy:{'/api':{target,changeOrigin:true,
      configure(proxy){proxy.on('proxyReq',(req,incoming)=>{
        req.removeHeader('authorization');
        if(incoming.headers['x-recut-test-identity']!=='anonymous')req.setHeader('authorization','Bearer '+
          (featureSuite&&incoming.headers['x-recut-test-identity']==='foreign'?foreignToken:token));
      });}}}}});
  metadata.ready=true;await writeFile(path.join(evidence,'environment.json'),JSON.stringify(metadata,null,2),{flag:'wx'});
  console.log('CS13 Compose stack ready');
}catch{
  await close();
  throw Error('CS13 stack initialization failed; sensitive driver details suppressed');
}
