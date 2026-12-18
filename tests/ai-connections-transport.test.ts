import assert from 'node:assert/strict';
import { test } from 'node:test';
const modulePath = '../server/src/modules/ai-connections/adapters/outbound/http/safe-transport.ts';
const load = async () => {
  const api = await import(modulePath).catch(() => null);
  assert.ok(api, 'AICI01 safe transport must exist');
  return api;
};
test('AICI01 rejects local, reserved, mapped and ambiguous endpoints before any outbound work', async () => {
  const { normalizeEndpoint, isPublicAddress } = await load();
  for (const url of ['http://api.example/v1', 'https://user:pass@api.example/v1', 'https://api.example/v1?x=1', 'https://api.example/#x', 'https://api.example/a/../v1', 'https://api.example/%2e%2e/v1', 'https://api.example/a%2fb', 'https://localhost/v1', 'https://127.1/v1', 'https://2130706433/v1', 'https://[::1]/v1']) assert.throws(() => normalizeEndpoint(url));
  assert.equal(normalizeEndpoint('https://api.example/v1/'), 'https://api.example/v1');
  for (const ip of ['0.0.0.0', '10.1.2.3', '100.64.1.1', '127.0.0.1', '169.254.169.254', '172.31.1.1', '192.168.1.1', '198.18.0.1', '203.0.113.1', '224.1.1.1', '::1', '::ffff:127.0.0.1', 'fe80::1', 'fc00::1', '2001:db8::1', '2002:7f00:1::']) assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) assert.equal(isPublicAddress(ip), true, ip);
});
test('AICI01 mixed DNS answer is denied; each request resolves afresh and pins the checked address', async () => {
  const { SafeEndpointTransport } = await load();
  let calls = 0, resolves = 0;
  const transport = new SafeEndpointTransport({
    resolve: async () => ++resolves === 1 ? [{ address: '8.8.8.8', family: 4 }] : [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }],
    execute: async (_url: URL, options: { headers: Record<string, string>; servername: string; lookup: (host:string,options:{all:boolean},callback:(error:unknown,address:string)=>void)=>void; agent: boolean }) => {
      calls++;
      assert.equal(options.servername, 'api.example');
      assert.equal(options.agent, false);
      assert.equal(options.headers.Authorization, 'Bearer synthetic-secret');
      options.lookup('api.example', { all: false }, (error: unknown, address: string) => { assert.equal(error, null); assert.equal(address, '8.8.8.8'); });
      return { status: 200, body: { data: [] } };
    },
  });
  await transport.request('https://api.example/v1', 'synthetic-secret', '/models');
  await assert.rejects(transport.request('https://api.example/v1', 'synthetic-secret', '/models'), /blocked/i);
  assert.equal(calls, 1);
  assert.equal(resolves, 2);
});
test('AICI01 redirects fail without a second request or key/body leakage', async () => {
  const { SafeEndpointTransport } = await load();
  let calls = 0;
  const transport = new SafeEndpointTransport({ resolve: async () => [{ address: '8.8.8.8', family: 4 }], execute: async () => { calls++; return { status: 302, body: { apiKey: 'synthetic-secret', location: 'http://127.0.0.1/' } }; } });
  await assert.rejects(transport.request('https://api.example/v1', 'synthetic-secret', '/models'), (error: Error) => /blocked/i.test(error.message) && !JSON.stringify(error).includes('synthetic-secret'));
  assert.equal(calls, 1);
});
test('AICI02 a provider echoing the credential cannot return it through a catalog or model response',async()=>{
  const {SafeEndpointTransport}=await load();
  const transport=new SafeEndpointTransport({resolve:async()=>[{address:'8.8.8.8',family:4}],
    execute:async()=>({status:200,body:{data:[{id:'echo-synthetic-secret'}]}})});
  await assert.rejects(transport.request('https://api.example/v1','synthetic-secret','/models'),{code:'AI_UPSTREAM_INVALID'});
});
