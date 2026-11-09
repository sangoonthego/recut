import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { EXPERIMENT, PREFIX, packT4, verifyT4Files, validateT4Graph } from './kaggle-t4-pack.mjs';
import { digest, readSafeTree, readZip } from './kaggle-archive.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const runtime = join(repo, 'ai/kaggle-t4-runtime');
const notebook = join(runtime, 'kaggle/recut_p0f_t4_inference.ipynb');
const python = process.env.RECUT_PYTHON ?? 'E:/Programs/Programs/Python/Python313/python.exe';
const temp = realpathSync(tmpdir());
const roots = [];
function temporary() { const path = realpathSync(mkdtempSync(join(temp, 'recut-t4-test-'))); roots.push(path); return path; }
after(() => { for (const path of roots) { assert.equal(dirname(path), temp); assert.ok(path.startsWith(temp + sep)); assert.equal(realpathSync(path), path); rmSync(path, { recursive: true, force: true }); } });
function py(program, args = []) {
  const result = spawnSync(python, ['-I', '-B', '-c', program, ...args], { cwd: repo, encoding: 'utf8', timeout: 30000,
    maxBuffer: 3 * 1024 * 1024, env: { ...process.env, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' } });
  assert.ifError(result.error); assert.equal(result.status, 0, result.stdout + result.stderr); return result.stdout;
}
const bootstrap = `
import sys,json,zipfile,stat,hashlib,copy,os,subprocess,types,struct,zlib
from pathlib import Path
n=json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
ns={'__name__':'notebook_test'}
exec(compile(''.join(next(c for c in n['cells'] if c['cell_type']=='code')['source']),'<bootstrap>','exec'),ns)
discover,safe_extract=ns['discover_input'],ns['safe_extract']
`;
const imports = `
import sys,json,copy,hashlib,os,subprocess,types,struct,zlib
from pathlib import Path
root=Path(sys.argv[1]);sys.path.insert(0,str(root/'runtime'))
import model_resolver as resolver,workflow,preflight,run_inference as runner,verify_bundle,bootstrap
def doc(path):return json.loads((root/path).read_text(encoding='utf-8'))
def write(path,value):(root/path).write_text(json.dumps(value),encoding='utf-8')
def blocked(action,*codes):
 try: action()
 except (ValueError,OSError) as error:
  assert any(code in str(error) for code in codes),(str(error),codes)
  return
 raise AssertionError('Invalid condition returned success')
def rehash():
 m=doc('bundle-manifest.json')
 for key in m['files']:
  data=(root/key).read_bytes();m['files'][key]={'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
 m['runtimeConfigHash']=m['files']['runtime/runtime-config.json']['sha256'];write('bundle-manifest.json',m)
def rehash_experiment():
 m=doc('experiment/package-manifest.json')
 for key in m['files']:
  data=(root/'experiment'/key).read_bytes();m['files'][key]={'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
 write('experiment/package-manifest.json',m);rehash()
config=resolver.read_config(root/'runtime/runtime-config.json')
`;
const zipPath = process.env.RECUT_T4_TEST_ZIP ?? join(repo, 'ai/export/kaggle-bundles', 'recut-p0f-t4-v1-r2-' + EXPERIMENT + '.zip');
let base;
function bundle() {
  if (!base) {
    base = join(temporary(), 'base');
    py(bootstrap + '\nsafe_extract(Path(sys.argv[2]),Path(sys.argv[3]))\n', [notebook, zipPath, base]);
  }
  const path = join(temporary(), 'bundle'); cpSync(base, path, { recursive: true }); return path;
}
const check = program => py(imports + program, [bundle()]);

test('T4-PY01: all Python sources and notebook code cells compile without bytecode artifacts', () => {
  py(`import sys,json;from pathlib import Path
r=Path(sys.argv[1]);files=list((r/'runtime').glob('*.py'));assert len(files)==6
for path in files:compile(path.read_text(encoding='utf-8'),str(path),'exec')
n=json.loads((r/'kaggle/recut_p0f_t4_inference.ipynb').read_text());assert n['nbformat']==4
assert len(set(c['id'] for c in n['cells']))==len(n['cells'])
for c in n['cells']:
 if c['cell_type']=='code':compile(''.join(c['source']),'<cell>','exec')
assert not list(r.rglob('__pycache__'))
`, [runtime]);
});

test('T4-PY02: actual extracted bundle verifies and source prompt/image/StageA graph remain bound', () => check(`
assert verify_bundle.verify_bundle(root)['files']==33
graph,inputs=workflow.build_graph(root,config,'A')
assert workflow.validate_graph(graph,doc('workflow/node-contracts.json')['nodes'])['valid']
assert graph==doc('workflow/wan22-ti2v-api.json')
prompt=next(p for p in doc('experiment/planning/prompt-manifest.json')['prompts'] if p.get('probeId')=='research-hero-01')
assert graph['6']['inputs']['text']==prompt['positiveText']
assert graph['55']['inputs']['start_image']==['56',0] and graph['55']['inputs']['length']==49
assert all(not any('mask' in key.lower() for key in node['inputs']) for node in graph.values())
assert inputs['inputSha256']=='4d2d3e76e97fb90cb34e2845460df8a1c94fd75597961cd6bccee18887162c69'
`));

test('T4-PY03: StageB changes technical frame count; invalid probe/stage and unreviewed baseline fail', () => check(`
a,inputs=workflow.build_graph(root,config,'A');b,_=workflow.build_graph(root,config,'B')
assert b['55']['inputs']['length']==81 and a['6']==b['6'] and a['56']==b['56']
blocked(lambda:workflow.build_graph(root,config,'C'),'STAGE_INVALID')
blocked(lambda:workflow.build_graph(root,config,'A','scene_1'),'PROBE_INVALID')
blocked(lambda:runner.verify_baseline(None,inputs,'x',False),'STAGE_A_REVIEW_REQUIRED')
`));

test('T4-PY04: source-node contract rejects missing nodes, wrong conditioning socket and cycles', () => check(`
graph,_=workflow.build_graph(root,config);definitions=doc('workflow/node-contracts.json')['nodes']
live=copy.deepcopy(definitions);live['CLIPLoader']['input']['required']['type'][0].append('stable_diffusion')
assert workflow.validate_graph(graph,live)['valid']
del live['UnetLoaderGGUF'];blocked(lambda:workflow.validate_graph(graph,live),'NODE_UNAVAILABLE')
bad=copy.deepcopy(graph);bad['55']['inputs']['start_image']=['56',1]
blocked(lambda:workflow.validate_graph(bad,definitions),'GRAPH_LINK_TYPE_INVALID')
bad=copy.deepcopy(graph);bad['48']['inputs']['model']=['48',0]
blocked(lambda:workflow.validate_graph(bad,definitions),'GRAPH_CYCLE')
bad=copy.deepcopy(graph);bad['38']['inputs']['type']='flux'
blocked(lambda:workflow.validate_graph(bad,definitions),'NODE_ENUM_INVALID')
bad=copy.deepcopy(graph);bad['55']['inputs']['width']=450
blocked(lambda:workflow.validate_graph(bad,definitions),'WAN_DIMENSIONS_INVALID')
`));

test('T4-PY05: checkpoint pin, source revision, stage and finite resource policy cannot drift', () => check(`
original=doc('runtime/runtime-config.json')
for mutate in [lambda c:c['models']['diffusion'].update(revision='0'*40),lambda c:c['sources']['gguf'].update(revision='0'*40),lambda c:c['stages']['A'].update(width=450),lambda c:c['resources'].update(minGpuFreeGiB=float('nan')),lambda c:c['resources'].update(minGpuFreeGiB=0),lambda c:c['environment'].update(python='3.13.18')]:
 c=copy.deepcopy(original);mutate(c);write('runtime/runtime-config.json',c)
 blocked(lambda:resolver.read_config(root/'runtime/runtime-config.json'),'INVALID')
write('runtime/runtime-config.json',original)
`));

test('T4-PY06: missing checkpoints do not trigger network resolution by default', () => check(`
empty=root.parent/'models';empty.mkdir()
resolver.urllib.request.urlopen=lambda *a,**k:(_ for _ in ()).throw(AssertionError('unexpected network'))
blocked(lambda:resolver.resolve_models(config,empty),'CHECKPOINT_MISSING:diffusion')
`));

test('T4-PY07: resolver hashes all three component fixtures and rejects corruption/ambiguity', () => check(`
models=root.parent/'models';models.mkdir();synthetic=copy.deepcopy(config)
for role,row in synthetic['models'].items():
 data=(b'GGUF'+(3).to_bytes(4,'little')+b'test') if role=='diffusion' else (8).to_bytes(8,'little')+b'{}      '
 row['bytes']=len(data);row['sha256']=hashlib.sha256(data).hexdigest();(models/Path(row['path']).name).write_bytes(data)
resolved=resolver.resolve_models(synthetic,models);assert set(resolved)==set(config['models'])
for row in resolved.values():assert row['source']=='attached-pinned-input'
diffusion=models/Path(synthetic['models']['diffusion']['path']).name
diffusion.write_bytes(b'broken');blocked(lambda:resolver.resolve_models(synthetic,models,True),'CHECKPOINT_HASH_INVALID')
duplicate=models/'duplicate';duplicate.mkdir();(duplicate/diffusion.name).write_bytes(b'broken')
blocked(lambda:resolver.resolve_models(synthetic,models),'CHECKPOINT_AMBIGUOUS')
`));

test('T4-PY08: interrupted/oversized checkpoint download cannot publish or delete occupied staging', () => check(`
import io
cache=root.parent/'download';cache.mkdir()
row=copy.deepcopy(config['models']['diffusion']);row.update(bytes=12,sha256=hashlib.sha256(b'GGUF'+(3).to_bytes(4,'little')+b'test').hexdigest())
part=cache/(Path(row['path']).name+'.part');part.write_bytes(b'owned elsewhere')
try:resolver.download_model(row,cache)
except FileExistsError:pass
else:raise AssertionError('occupied stage accepted')
assert part.read_bytes()==b'owned elsewhere';part.unlink()
resolver.urllib.request.urlopen=lambda *a,**k:io.BytesIO(b'x'*13)
blocked(lambda:resolver.download_model(row,cache),'CHECKPOINT_SIZE_EXCEEDED')
assert not list(cache.iterdir())
resolver.urllib.request.urlopen=lambda *a,**k:io.BytesIO(b'GGUF'+(3).to_bytes(4,'little')+b'test')
target=resolver.download_model(row,cache);assert resolver.sha_file(target)==row['sha256']
`));

const resourceFixture = String.raw`
gpus=preflight.parse_gpu_csv('0, Tesla T4, GPU-fixture0, 550.54.15, 15360, 14500, 860, 0\n1, Tesla T4, GPU-fixture1, 550.54.15, 15360, 14500, 860, 0')
torch_info={'version':'2.8.0+cu126','cuda':'12.6','available':True,'deviceName':'Tesla T4','uuid':'fixture0','deviceCount':1,'capability':[7,5],'architectures':['sm_75','sm_80'],'freeBytes':14*1024**3,'deviceOperationPassed':True}
ram=20*1024**3
`;

test('T4-PY09: realistic dual-T4 physical fixture uses only visible GPU0 and never pools VRAM', () => check(resourceFixture + `
result=preflight.validate_resources(config,gpus,ram,torch_info)
assert result['visibleGpuCount']==1 and result['selectedGpu']['index']==0 and len(result['allPhysicalGpus'])==2
assert result['gpuLoadingTested'] is False and result['gpuInferenceTested'] is False
bad=copy.deepcopy(gpus)
for gpu in bad:gpu.update(totalBytes=8*1024**3,freeBytes=8*1024**3)
blocked(lambda:preflight.validate_resources(config,bad,ram,torch_info),'GPU_MEMORY_INSUFFICIENT')
`));

test('T4-PY10: CPU-only wheels, old driver, missing CUDA, insufficient RAM/VRAM and NaN are blocked', () => check(resourceFixture + `
for changes,code in [({'version':'2.8.0+cpu','cuda':None},'CUDA_TORCH_VERSION_MISMATCH'),({'available':False},'CUDA_DEVICE_CHECK_FAILED'),({'deviceCount':2},'CUDA_DEVICE_CHECK_FAILED'),({'freeBytes':float('nan')},'GPU_MEMORY_INVALID'),({'deviceOperationPassed':False},'CUDA_DEVICE_CHECK_FAILED'),({'uuid':'different-physical-device'},'GPU_INDEX_UUID_MISMATCH')]:
 bad=copy.deepcopy(torch_info);bad.update(changes);blocked(lambda:preflight.validate_resources(config,gpus,ram,bad),code)
bad=copy.deepcopy(gpus);bad[0]['driver']='470.00.00';blocked(lambda:preflight.validate_resources(config,bad,ram,torch_info),'NVIDIA_DRIVER_TOO_OLD')
blocked(lambda:preflight.validate_resources(config,gpus,1024,torch_info),'CPU_RAM_INSUFFICIENT')
blocked(lambda:preflight.parse_gpu_csv('0,T4,uuid,550,NaN,1,1,0'),'invalid literal')
`));

test('T4-PY11: actual preflight path rejects absent CUDA before model loading', () => check(resourceFixture + `
bootstrap.environment_report=lambda c:{}
preflight.query_gpus=lambda:gpus
sys.modules['torch']=types.SimpleNamespace(cuda=types.SimpleNamespace(is_available=lambda:False))
sys.modules['psutil']=types.SimpleNamespace()
os.environ['CUDA_VISIBLE_DEVICES']='0'
os.environ['CUDA_DEVICE_ORDER']='PCI_BUS_ID'
blocked(lambda:preflight.actual_preflight(config),'CUDA_UNAVAILABLE')
`));

test('T4-PY12: altered manifest readiness/rights and corrupted or rebased model-image bytes fail', () => check(`
original=doc('bundle-manifest.json')
for mutate in [lambda m:m['readiness'].update(gpuRuntimeValidated=True),lambda m:m['rights'].update(sourceImageSha256='0'*64),lambda m:m.update(runtimeConfigHash='0'*64)]:
 m=copy.deepcopy(original);mutate(m);write('bundle-manifest.json',m)
 blocked(lambda:verify_bundle.verify_bundle(root),'INVALID','MISMATCH')
write('bundle-manifest.json',original)
image=root/'experiment/assets/model-input.png';data=image.read_bytes();image.write_bytes(data[:-3]+b'bad')
blocked(lambda:workflow.source_inputs(root),'HASH_MISMATCH')
rehash_experiment();blocked(lambda:workflow.source_inputs(root),'MODEL_IMAGE_INVALID')
`));

test('T4-PY13: output reservation refuses existing folders and all input/work overlap', () => check(`
outside=root.parent/'output';work=root.parent/'work';work.mkdir()
assert runner.reserve_output(outside,root,work)==outside.absolute()
blocked(lambda:runner.reserve_output(outside,root,work),'OUTPUT_EXISTS')
for target in [root,root/'output',root.parent,work/'output',work]:
 blocked(lambda target=target:runner.reserve_output(target,root,work),'UNSAFE_OUTPUT')
assert not (root/'output').exists() and not (work/'output').exists()
`));

test('T4-PY14: normal unavailable-runtime CLI produces honest failure only and no bytecode/input mutation', () => check(`
before={p.relative_to(root).as_posix():p.read_bytes() for p in root.rglob('*') if p.is_file()}
output=root.parent/'failed-output';env=os.environ.copy();env.pop('PYTHONDONTWRITEBYTECODE',None);env['CUDA_VISIBLE_DEVICES']='0'
result=subprocess.run([sys.executable,str(root/'runtime/run_inference.py'),'--bundle',str(root),'--output',str(output)],env=env,capture_output=True,text=True)
assert result.returncode==1,(result.stdout,result.stderr)
report=json.loads(result.stdout);assert report['gpuInferenceTested'] is False and report['videoGenerated'] is False
assert set(p.name for p in output.iterdir())=={'failure-manifest.json','failure.log'}
assert not list(root.rglob('__pycache__'))
assert before=={p.relative_to(root).as_posix():p.read_bytes() for p in root.rglob('*') if p.is_file()}
assert runner.main(['--bundle',str(root),'--output',str(root/'bad-output')])==1
assert not (root/'bad-output').exists()
`));

test('T4-PY15: linked bundle ancestors fail before reading through aliases', () => check(`
alias=root.parent/'alias'
if os.name=='nt':
 result=subprocess.run(['cmd','/c','mklink','/J',str(alias),str(root.parent)],capture_output=True,text=True)
 assert result.returncode==0,(result.stdout,result.stderr)
else:alias.symlink_to(root.parent,target_is_directory=True)
try:blocked(lambda:verify_bundle.verify_bundle(alias/root.name),'BUNDLE_LINK_ESCAPE')
finally:
 if os.name=='nt':os.rmdir(alias)
 else:alias.unlink()
`));

test('T4-NB01: bootstrap finds exactly the new ZIP/expanded root and rejects ambiguity', () => {
  const root = temporary();
  py(bootstrap + `
r=Path(sys.argv[2]);old=r/'recut-p0f-old.zip';old.write_bytes(b'old')
try:discover(r)
except ValueError:pass
else:raise AssertionError('old ZIP selected')
one=r/'recut-p0f-t4-v1-one.zip';one.write_bytes(b'one');assert discover(r)==one
two=r/'recut-p0f-t4-v1-two.zip';two.write_bytes(b'two')
try:discover(r)
except ValueError:pass
else:raise AssertionError('ambiguous ZIP accepted')
one.unlink();two.unlink();expanded=r/'recut-p0f-t4-bundle';expanded.mkdir();(expanded/'bundle-manifest.json').write_text('{}')
assert discover(r)==expanded
`, [notebook, root]);
});

test('T4-NB02: safe extraction rejects traversal, duplicate paths, raw backslashes and symlinks', () => {
  py(bootstrap + `
r=Path(sys.argv[2])
for i,kind in enumerate(['traversal','duplicate','backslash','link']):
 archive=r/(str(i)+'.zip')
 with zipfile.ZipFile(archive,'w') as z:
  if kind=='traversal':z.writestr('recut-p0f-t4-bundle/../escape',b'bad')
  elif kind=='duplicate':
   import warnings
   with warnings.catch_warnings():
    warnings.simplefilter('ignore');z.writestr('recut-p0f-t4-bundle/x',b'one');z.writestr('recut-p0f-t4-bundle/x',b'two')
  elif kind=='backslash':z.writestr('recut-p0f-t4-bundle/x',b'bad')
  else:
   entry=zipfile.ZipInfo('recut-p0f-t4-bundle/x');entry.create_system=3;entry.external_attr=(stat.S_IFLNK|0o777)<<16;z.writestr(entry,b'outside')
 if kind=='backslash':archive.write_bytes(archive.read_bytes().replace(b'/x',bytes([92])+b'x'))
 try:safe_extract(archive,r/('destination'+str(i)))
 except ValueError:pass
 else:raise AssertionError(kind+' accepted')
assert not (r/'escape').exists()
`, [notebook, temporary()]);
});

test('T4-NB03: extraction is idempotent for identical bytes and fails an occupied different destination', () => {
  py(bootstrap + `
archive=Path(sys.argv[2]);target=Path(sys.argv[3]);safe_extract(archive,target);safe_extract(archive,target)
(target/'README.md').write_bytes(b'occupied')
try:safe_extract(archive,target)
except ValueError:pass
else:raise AssertionError('different destination overwritten')
assert (target/'README.md').read_bytes()==b'occupied'
`, [notebook, zipPath, join(temporary(), 'extracted')]);
});

test('T4-NB04: notebook invokes isolated environment, live preflight, StageA, gated StageB and output decode', () => {
  const document = JSON.parse(readFileSync(notebook)), code = document.cells.filter(cell => cell.cell_type === 'code').map(cell => cell.source.join('')).join('\n');
  for (const value of ['INSTALL_ENVIRONMENT = False', 'ALLOW_MODEL_DOWNLOAD = False', 'venv/bin/python', "CUDA_VISIBLE_DEVICES='0'", "'--preflight'", "'--stage', 'A'", "'--stage-a-reviewed'", 'validate_video', 'output-checksums.json']) assert.ok(code.includes(value), value);
  assert.ok(!/drive\.mount|[A-Za-z]:[\\/](Users|saves)[\\/]/.test(code));
});

test('T4-PACK01: actual ZIP has33 files, byte-identical original experiment and no checkpoint payloads', async () => {
  const archive = readFileSync(zipPath), entries = readZip(archive);
  assert.equal(Object.keys(entries).length, 33); assert.ok(Object.keys(entries).every(key => key.startsWith(PREFIX)));
  const files = Object.fromEntries(Object.entries(entries).map(([key, bytes]) => [key.slice(PREFIX.length), bytes]));
  await verifyT4Files(files);
  const original = readSafeTree(join(repo, 'ai/export/experiments', EXPERIMENT));
  assert.equal(Object.keys(original).length, 18);
  for (const [key, bytes] of Object.entries(original)) assert.deepEqual(files['experiment/' + key], bytes);
  assert.ok(!Object.keys(files).some(key => /\.(gguf|safetensors)$/.test(key)));
  assert.equal(createHash('sha256').update(archive).digest('hex'), digest(archive));
});

test('T4-PACK02: packaging is deterministic, validates real extraction and rejects collisions', async () => {
  const output = temporary(), first = await packT4({ exportRoot: output }), again = await packT4({ exportRoot: output });
  assert.equal(first.zipSha256, again.zipSha256); assert.equal(first.fileCount, 33);
  assert.equal(first.gpuInferenceTested, false); assert.equal(first.oldZipPreserved, true);
  writeFileSync(first.zipPath, 'collision');
  await assert.rejects(packT4({ exportRoot: output }), /T4_ZIP_COLLISION/);
  assert.equal(readFileSync(first.zipPath, 'utf8'), 'collision');
});

test('T4-PACK03: byte corruption, missing runtime, invalid rights/readiness and graph substitutions fail', async () => {
  const entries = readZip(readFileSync(zipPath));
  const original = Object.fromEntries(Object.entries(entries).map(([key, bytes]) => [key.slice(PREFIX.length), bytes]));
  for (const change of [files => { files['runtime/bootstrap.py'] = Buffer.from('corrupt'); }, files => { delete files['runtime/preflight.py']; }, files => {
    const m = JSON.parse(files['bundle-manifest.json']); m.readiness.gpuRuntimeValidated = true; files['bundle-manifest.json'] = Buffer.from(JSON.stringify(m));
  }, files => { const m = JSON.parse(files['bundle-manifest.json']); m.rights.productId = 'other'; files['bundle-manifest.json'] = Buffer.from(JSON.stringify(m)); }]) {
    const files = { ...original }; change(files); await assert.rejects(verifyT4Files(files));
  }
  const graph = JSON.parse(original['workflow/wan22-ti2v-api.json']), definitions = JSON.parse(original['workflow/node-contracts.json']).nodes;
  graph['55'].inputs.start_image = ['56', 1]; assert.throws(() => validateT4Graph(graph, definitions), /T4_/);
});

test('T4-PACK04: requirements are exact and agree with pinned source/runtime dependency declarations', () => {
  const config = JSON.parse(readFileSync(join(runtime, 'runtime/runtime-config.json')));
  const requirements = readFileSync(join(runtime, 'runtime/requirements.txt'), 'utf8').split(/\r?\n/).filter(line => line && !line.startsWith('#') && !line.startsWith('--'));
  assert.deepEqual(Object.fromEntries(requirements.map(line => line.split('=='))), config.environment.packages);
  assert.equal(config.sources.comfyui.revision, '72212fef660bcd7d9702fa52011d089c027a64d8');
  assert.equal(config.sources.gguf.revision, 'be2a08330d7ec232d684e50ab938870d7529471e');
  assert.equal(config.environment.packages.gguf, '0.17.1');
  assert.equal(config.environment.packages.torch, '2.8.0+cu126');
  assert.equal(config.environment.python, '3.12.11');
  assert.equal(Object.values(config.models).reduce((sum, model) => sum + model.bytes, 0), 11578423857);
});

test('T4-PACK05: actual ZIP corruption and unsafe export destinations fail without writes', async () => {
  const corrupted = Buffer.from(readFileSync(zipPath)); corrupted[50] ^= 1; assert.throws(() => readZip(corrupted));
  await assert.rejects(packT4({ exportRoot: repo }), /T4_EXPORT_ROOT_INVALID/);
  await assert.rejects(packT4({ experimentId: 'research-unapproved' }), /T4_EXPERIMENT_ID_INVALID/);
});

test('T4-PACK06: previous verified ZIP remains byte-identical', () => {
  const old = readFileSync(join(repo, 'ai/export/kaggle-bundles', 'recut-p0f-' + EXPERIMENT + '.zip'));
  assert.equal(old.length, 5035076); assert.equal(digest(old), '153df6c2b28fba1defda73bf29494cc61c73514d46b6233996ba4f1f83d94734');
  assert.ok(readdirSync(runtime).includes('workflow'));
});

test('T4-PACK07: occupied package lock is preserved without publishing or overwriting', async () => {
  const output = temporary(), lock = join(output, '.t4-pack.lock'); writeFileSync(lock, 'another writer');
  await assert.rejects(packT4({ exportRoot: output }));
  assert.equal(readFileSync(lock, 'utf8'), 'another writer');
  assert.deepEqual(readdirSync(output), ['.t4-pack.lock']);
});

test('T4-ENV01: all79 locked distributions have hashes and include the CUDA/model dependency closure', () => {
  const config = JSON.parse(readFileSync(join(runtime, 'runtime/runtime-config.json')));
  const bytes = readFileSync(join(runtime, 'runtime/requirements.lock')), lock = bytes.toString('utf8');
  assert.equal(digest(bytes), config.environment.requirementsLockSha256);
  const rows = [...lock.matchAll(/^([A-Za-z0-9_.-]+)==([^\s;\\]+)([\s\S]*?)(?=^[A-Za-z0-9_.-]+==|(?![\s\S]))/gm)];
  assert.equal(rows.length, 79);
  for (const row of rows) assert.match(row[3], /--hash=sha256:[a-f0-9]{64}/, row[1]);
  const pins = Object.fromEntries(rows.map(row => [row[1].toLowerCase(), row[2]]));
  for (const [name, version] of Object.entries(config.environment.packages)) assert.equal(pins[name.toLowerCase()], version);
  assert.equal(pins.torch, '2.8.0+cu126'); assert.equal(pins['nvidia-cuda-runtime-cu12'], '12.6.77');
  assert.equal(pins['nvidia-cublas-cu12'], '12.6.4.1'); assert.equal(pins.triton, '3.4.0');
  const code = readFileSync(join(runtime, 'runtime/bootstrap.py'), 'utf8');
  for (const value of ['"sync"', '"--require-hashes"', '"--no-build"', 'UV_NO_CACHE="1"', '#sha256=8efec4']) assert.ok(code.includes(value), value);
});

test('T4-ENV02: explicit bootstrap install cannot run on an unauthorized local work root', () => check(`
before=set(p.relative_to(root).as_posix() for p in root.rglob('*'))
blocked(lambda:bootstrap.install(root,root.parent/'local-environment',True),'KAGGLE_WORKING_REQUIRED')
assert before==set(p.relative_to(root).as_posix() for p in root.rglob('*'))
assert not (root.parent/'local-environment').exists()
`));
