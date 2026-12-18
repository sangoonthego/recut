import { randomUUID } from 'node:crypto';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseContext } from '../../server/src/infrastructure/database/client';
import { databaseConfig } from '../../server/src/infrastructure/database/config';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { createHttpServer } from '../../server/src/app/server/http';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import { isActiveAdmin } from '../../server/src/modules/admin';
import { AiConnectionsService, EncryptedConnectionCipher, PostgresConnectionStore, normalizeEndpoint, registerAiConnectionsRoutes } from '../../server/src/modules/ai-connections';

export async function startOwnedAiBrowserRuntime(){
  delete process.env.DATABASE_URL;
  process.env.TESTCONTAINERS_RYUK_DISABLED='true';
  const actor=randomUUID(),project=randomUUID(),token='owned-browser-test-token';
  const container=await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm').withDatabase('aic_browser').withUsername('aic_browser').withPassword('owned-browser-only').start();
  const db=createDatabaseContext(databaseConfig({DATABASE_URL:container.getConnectionUri()}));
  const app=createHttpServer({mode:'dev',verifier:new DevIdentityVerifier(new Map([[token,actor]])),userRepository:{findOrProvisionUser:async()=>({id:actor,role:'admin',status:'active'})}},false);
  let providerCalls=0;
  try{
    await migrateDatabase(db);
    await db.pool.query("insert into users(id,email,role,status,created_at,updated_at) values($1,'browser@fixture.invalid','admin','active',now(),now())",[actor]);
    await db.pool.query("insert into projects(id,owner_user_id,idempotency_key,title,created_at,updated_at) values($1,$2,$3,'Browser project',now(),now())",[project,actor,project]);
    const service=new AiConnectionsService(new PostgresConnectionStore(db.db),new EncryptedConnectionCipher(Buffer.alloc(32,11)),
      {request:async()=>{providerCalls++;return {status:200,body:{data:[{id:'browser-fixture-model'}]}};}},
      {test:async()=>{providerCalls++;return 'ok';}},normalizeEndpoint);
    registerAiConnectionsRoutes(app,service,isActiveAdmin);
    const origin=await app.listen({host:'127.0.0.1',port:0});
    return {origin,actor,project,token,get providerCalls(){return providerCalls;},
      selectionId:async()=>String((await db.pool.query('select id from ai_model_selections')).rows[0].id),
      binding:async()=>String((await db.pool.query('select product_profile_selection_id from ai_project_configs')).rows[0].product_profile_selection_id),
      close:async()=>{try{await app.close();}finally{try{await db.close();}finally{await container.stop();}}}};
  }catch(error){await app.close();await db.close();await container.stop();throw error;}
}
