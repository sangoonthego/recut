import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = join(repository, 'ai/kaggle-runtime');
const notebookPath = join(sourceRoot, 'kaggle/recut_p0f_inference.ipynb');
const python = [process.env.RECUT_PYTHON, 'E:/Programs/Programs/Python/Python313/python.exe']
  .find(path => path && existsSync(path)) ?? (process.platform === 'win32' ? 'python' : 'python3');
const tempParent = realpathSync(tmpdir());
function removeOwned(path) {
  assert.equal(dirname(path), tempParent); assert.ok(path.startsWith(tempParent + sep));
  assert.ok(path.split(/[\\/]/).at(-1).startsWith('recut-p0f-runtime-test-'));
  assert.equal(realpathSync(path), path); rmSync(path, { recursive: true, force: true });
}
function temporary(t) {
  const root = realpathSync(mkdtempSync(join(tempParent, 'recut-p0f-runtime-test-')));
  t.after(() => removeOwned(root)); return root;
}
function py(program, args = []) {
  const result = spawnSync(python, ['-I', '-B', '-c', program, ...args], { cwd: repository, encoding: 'utf8', timeout: 25000,
    maxBuffer: 2 * 1024 * 1024, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' } });
  assert.ifError(result.error); return result;
}
function succeeds(program, args = []) {
  const result = py(program, args); assert.equal(result.status, 0, result.stderr + result.stdout); return result.stdout.trim();
}
const bootstrap = String.raw`
import json, sys, zipfile, struct, stat, hashlib, warnings
from pathlib import Path
notebook = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
cell = next(c for c in notebook['cells'] if c['cell_type'] == 'code')
namespace = {'__name__': 'recut_notebook_test'}
exec(compile(''.join(cell['source']), '<notebook-bootstrap>', 'exec'), namespace)
discover_input, safe_extract = namespace['discover_input'], namespace['safe_extract']
`;
const imports = String.raw`
import json, sys, hashlib, struct
from pathlib import Path
root = Path(sys.argv[1])
sys.path.insert(0, str(root / 'runtime'))
import verify_bundle, model_resolver, run_inference
def document(path): return json.loads((root / path).read_text(encoding='utf-8'))
def write_document(path, value): (root / path).write_text(json.dumps(value, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
def rehash_bundle():
    manifest = document('bundle-manifest.json')
    for path in manifest['files']:
        data = (root / path).read_bytes()
        manifest['files'][path] = {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
    write_document('bundle-manifest.json', manifest)
def rehash_experiment():
    experiment = document('experiment/package-manifest.json')
    for path in experiment['files']:
        data = (root / 'experiment' / path).read_bytes()
        experiment['files'][path] = {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
    encoded = json.dumps(experiment['files'], separators=(',', ':'), ensure_ascii=False).encode()
    experiment['experimentId'] = 'research-' + hashlib.sha256(encoded).hexdigest()[:24]
    write_document('experiment/package-manifest.json', experiment)
    manifest = document('bundle-manifest.json'); manifest['experimentId'] = experiment['experimentId']
    write_document('bundle-manifest.json', manifest); rehash_bundle()
def blocked(action, *codes):
    try: action()
    except (ValueError, OSError) as error:
        code = getattr(error, 'code', str(error))
        assert any(expected in code for expected in codes), (code, codes)
        return code
    raise AssertionError('Invalid input returned success')
`;

let baseRoot;
function deliveredZip() {
  if (process.env.RECUT_KAGGLE_TEST_ZIP) return resolve(process.env.RECUT_KAGGLE_TEST_ZIP);
  const folder = join(repository, 'ai/export/kaggle-bundles');
  const names = existsSync(folder) ? readdirSync(folder).filter(name => /^recut-p0f-.*\.zip$/.test(name)) : [];
  assert.equal(names.length, 1, 'Provide the actual staged ZIP through RECUT_KAGGLE_TEST_ZIP or build exactly one persistent Kaggle ZIP first.');
  return join(folder, names[0]);
}
function bundle(t) {
  if (!baseRoot) {
    baseRoot = realpathSync(mkdtempSync(join(tempParent, 'recut-p0f-runtime-test-')));
    succeeds(bootstrap + `\nsafe_extract(Path(sys.argv[2]), Path(sys.argv[3]))\n`, [notebookPath, deliveredZip(), join(baseRoot, 'base')]);
  }
  const root = temporary(t), destination = join(root, 'bundle'); cpSync(join(baseRoot, 'base'), destination, { recursive: true });
  return destination;
}
after(() => { if (baseRoot) removeOwned(baseRoot); });

test('P0F-PY01 stdlib compile() checks real Python and notebook cells without pycache or ML imports', () => {
  succeeds(String.raw`
import json, sys
from pathlib import Path
root = Path(sys.argv[1]); files = sorted((root / 'runtime').glob('*.py'))
assert {p.name for p in files} == {'run_inference.py', 'model_resolver.py', 'verify_bundle.py'}
for path in files: compile(path.read_text(encoding='utf-8'), str(path), 'exec')
notebook = json.loads((root / 'kaggle/recut_p0f_inference.ipynb').read_text(encoding='utf-8'))
assert notebook['nbformat'] == 4 and notebook['cells']
for index, cell in enumerate(notebook['cells']):
    if cell['cell_type'] == 'code':
        compile(''.join(cell['source']), 'notebook-cell-' + str(index), 'exec')
        assert cell.get('outputs', []) == [] and cell.get('execution_count') is None
assert not list(root.rglob('__pycache__'))
assert not any(name in sys.modules for name in ('torch', 'diffusers', 'transformers'))
`, [sourceRoot]);
});
test('P0F-NB01 launcher has portable Kaggle bootstrap, verification, preflight and real inference ordering', () => {
  const notebook = JSON.parse(readFileSync(notebookPath, 'utf8'));
  assert.equal(notebook.nbformat, 4); assert.ok(notebook.cells.every(cell => Array.isArray(cell.source) || typeof cell.source === 'string'));
  const source = notebook.cells.map(cell => Array.isArray(cell.source) ? cell.source.join('') : cell.source).join('\n');
  assert.match(source, /\/kaggle\/input/); assert.match(source, /\/kaggle\/working/);
  assert.match(source, /verify_bundle\.py/); assert.match(source, /run_inference\.py/); assert.match(source, /--preflight/);
  assert.ok(source.indexOf('verify_bundle.py') < source.lastIndexOf('run_inference.py'));
  assert.doesNotMatch(source, /google\.colab|drive\.mount|\/content\/drive|[A-Za-z]:[\\/](?:Users|saves|Programs)/i);
});
test('P0F-NB02 zero or multiple ZIPs fail clearly; no dataset slug is assumed', t => {
  const root = temporary(t);
  succeeds(bootstrap + String.raw`
root = Path(sys.argv[2])
try: discover_input(root)
except ValueError as error: assert 'NOT_FOUND' in str(error)
else: raise AssertionError('Missing input accepted')
for name in ('recut-p0f-a.zip', 'recut-p0f-b.zip'): (root / name).write_bytes(b'not used for discovery')
try: discover_input(root)
except ValueError as error: assert 'AMBIGUOUS' in str(error)
else: raise AssertionError('Ambiguous input silently selected')
`, [notebookPath, root]);
});
test('P0F-NB03 exactly one ZIP or expanded bundle can be discovered without developer paths', t => {
  const root = temporary(t);
  succeeds(bootstrap + String.raw`
root = Path(sys.argv[2]); archive = root / 'recut-p0f-unit.zip'; archive.write_bytes(b'discovery only')
assert discover_input(root) == archive
archive.unlink(); expanded = root / 'arbitrary-dataset-name' / 'recut-p0f-bundle'
expanded.mkdir(parents=True); (expanded / 'bundle-manifest.json').write_text('{}')
assert discover_input(root) == expanded
`, [notebookPath, root]);
});
test('P0F-NB04 safe extraction rejects traversal, duplicate entries, links and normalized aliases', t => {
  const root = temporary(t);
  succeeds(bootstrap + String.raw`
root = Path(sys.argv[2])
cases = [('parent', ['recut-p0f-bundle/../outside.txt']), ('absolute', ['/outside.txt']),
    ('backslash', ['recut-p0f-bundle/dir\\escape.txt']), ('duplicate', ['recut-p0f-bundle/a.txt'] * 2),
    ('dot-alias', ['recut-p0f-bundle/./a.txt']), ('slash-alias', ['recut-p0f-bundle//a.txt'])]
for label, names in cases:
    archive = root / (label + '.zip')
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', UserWarning)
        with zipfile.ZipFile(archive, 'w') as z:
            for name in names:
                entry = zipfile.ZipInfo(name)
                # ZipInfo normalizes native Windows backslashes in its constructor;
                # restore the raw hostile archive name to test the actual boundary.
                entry.filename = name
                z.writestr(entry, b'untrusted')
    try: safe_extract(archive, root / (label + '-out'))
    except (ValueError, zipfile.BadZipFile): pass
    else: raise AssertionError('Unsafe ZIP accepted: ' + label)
link = zipfile.ZipInfo('recut-p0f-bundle/link'); link.create_system = 3; link.external_attr = (stat.S_IFLNK | 0o777) << 16
archive = root / 'link.zip'
with zipfile.ZipFile(archive, 'w') as z: z.writestr(link, '../outside')
try: safe_extract(archive, root / 'link-out')
except (ValueError, zipfile.BadZipFile): pass
else: raise AssertionError('ZIP symlink accepted')
assert not (root / 'outside.txt').exists()
`, [notebookPath, root]);
});
test('P0F-NB05 oversized ZIP headers are rejected before decompression or publication', t => {
  const root = temporary(t);
  succeeds(bootstrap + String.raw`
root = Path(sys.argv[2]); archive = root / 'bomb.zip'
with zipfile.ZipFile(archive, 'w') as z: z.writestr('recut-p0f-bundle/a.txt', b'a')
data = bytearray(archive.read_bytes()); central = data.index(b'PK\x01\x02'); local = data.index(b'PK\x03\x04')
struct.pack_into('<I', data, central + 24, 0x7fffffff); struct.pack_into('<I', data, local + 22, 0x7fffffff)
archive.write_bytes(data)
try: safe_extract(archive, root / 'output')
except (ValueError, OSError, zipfile.BadZipFile): pass
else: raise AssertionError('Oversized ZIP accepted')
assert not (root / 'output').exists()
`, [notebookPath, root]);
});
test('P0F-NB06 extraction is idempotent only for identical bytes and refuses collisions', t => {
  const root = temporary(t);
  succeeds(bootstrap + String.raw`
root = Path(sys.argv[2]); archive = root / 'safe.zip'; destination = root / 'extracted'
with zipfile.ZipFile(archive, 'w') as z: z.writestr('recut-p0f-bundle/a.txt', b'original')
assert safe_extract(archive, destination) == destination
assert safe_extract(archive, destination) == destination
(destination / 'a.txt').write_bytes(b'user-owned-different')
try: safe_extract(archive, destination)
except ValueError as error: assert 'COLLISION' in str(error)
else: raise AssertionError('Different existing extraction overwritten')
assert (destination / 'a.txt').read_bytes() == b'user-owned-different'
`, [notebookPath, root]);
});

test('P0F-PY02 actual archived bundle passes the packaged stdlib verifier, with no GPU validation claim', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
result = verify_bundle.verify_bundle(root)
assert result['valid'] is True and result['probeId'] == 'research-hero-01'
assert result['gpuRuntimeValidated'] is False
assert not any(name in sys.modules for name in ('torch', 'diffusers', 'transformers'))
assert not list(root.rglob('__pycache__'))
print(json.dumps(result))
`, [root]);
});
test('P0F-PY03 missing and corrupt archived files fail exact inventory/hash verification', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
path = root / 'experiment/assets/model-input.png'; original = path.read_bytes()
path.write_bytes(original + b'corruption'); blocked(lambda: verify_bundle.verify_bundle(root), 'HASH_MISMATCH')
path.unlink(); blocked(lambda: verify_bundle.verify_bundle(root), 'FILE_SET', 'MISSING')
`, [root]);
});
test('P0F-PY04 invalid selected shot cannot fall back to an unrelated prompt', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
blocked(lambda: run_inference.load_inputs(root, 'missing-probe'), 'P0F_PROBE_INVALID', 'P0F_INPUT_INVALID')
`, [root]);
});
test('P0F-PY05 rehashed invalid image input fails before model import or checkpoint download', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
(root / 'experiment/assets/model-input.png').write_bytes(b'not a PNG image')
rehash_experiment()
blocked(lambda: run_inference.load_inputs(root), 'P0F_IMAGE_INVALID', 'P0F_INPUT_INVALID')
assert not any(name in sys.modules for name in ('torch', 'diffusers', 'transformers'))
`, [root]);
});
test('P0F-PY06 runtime config rejects altered model identity, frame count and GPU policy', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
path = root / 'runtime/runtime-config.json'; original = path.read_text()
config = model_resolver.load_runtime_config(path)
for mutation in (lambda c: c['model'].update(repoId='unapproved/model'), lambda c: c['inference'].update(frameCount=-1),
                 lambda c: c['runtime'].update(minTotalVramGiB=-1),
                 lambda c: c['runtime'].update(minTotalVramGiB=float('nan'), minFreeVramGiB=float('nan'))):
    value = json.loads(original); mutation(value); path.write_text(json.dumps(value))
    blocked(lambda: model_resolver.load_runtime_config(path), 'P0F_CONFIG_INVALID')
path.write_text(original)
`, [root]);
});
test('P0F-PY07 missing attached checkpoint cannot initiate an implicit model download', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
import socket
def forbidden(*args, **kwargs): raise AssertionError('Unexpected network access')
socket.create_connection = forbidden
config = model_resolver.load_runtime_config(root / 'runtime/runtime-config.json')
empty = root / 'empty-input'; empty.mkdir()
blocked(lambda: model_resolver.resolve_model(config, search_root=empty, allow_download=False), 'P0F_MODEL_MISSING')
assert 'huggingface_hub' not in sys.modules
`, [root]);
});
test('P0F-PY08 an attached snapshot with missing or incorrect pinned bytes cannot resolve', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
config = model_resolver.load_runtime_config(root / 'runtime/runtime-config.json')
snapshot = root / 'checkpoint'; snapshot.mkdir()
blocked(lambda: model_resolver.verify_snapshot(snapshot, config), 'P0F_MODEL_MISSING', 'P0F_MODEL_HASH_MISMATCH', 'P0F_MODEL_IDENTITY_MISMATCH', 'P0F_MODEL_INVENTORY_MISMATCH')
(snapshot / 'model_index.json').write_text('{}')
blocked(lambda: model_resolver.verify_snapshot(snapshot, config), 'P0F_MODEL_MISSING', 'P0F_MODEL_HASH_MISMATCH', 'P0F_MODEL_IDENTITY_MISMATCH', 'P0F_MODEL_INVENTORY_MISMATCH')
(snapshot / 'text_encoder').mkdir()
# Deliberately invalid tiny test bytes, never a checkpoint or bundle payload.
(snapshot / 'text_encoder/model.safetensors').write_bytes(b'unexpected loader shadow')
blocked(lambda: model_resolver.verify_snapshot(snapshot, config), 'P0F_MODEL_INVENTORY_MISMATCH')
`, [root]);
});
test('P0F-PY09 injected no-CUDA and insufficient-memory preflight cases never report GPU readiness', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
from types import SimpleNamespace
config = model_resolver.load_runtime_config(root / 'runtime/runtime-config.json')
absent = SimpleNamespace(cuda=SimpleNamespace(is_available=lambda: False))
blocked(lambda: run_inference.gpu_preflight(config, torch_module=absent), 'P0F_CUDA_UNAVAILABLE')
low = SimpleNamespace(cuda=SimpleNamespace(is_available=lambda: True, device_count=lambda: 1, get_device_properties=lambda *_: SimpleNamespace(total_memory=16 * 1024**3, name='test T4'),
    get_device_name=lambda *_: 'test T4', mem_get_info=lambda *_: (15 * 1024**3, 16 * 1024**3)), version=SimpleNamespace(cuda='test-only'), __version__='test-only')
blocked(lambda: run_inference.gpu_preflight(config, torch_module=low), 'P0F_GPU_MEMORY_BLOCKED')
`, [root]);
});
test('P0F-PY10 output reservation refuses existing directories without overwriting user bytes', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
output = root / 'output'; assert run_inference.reserve_output(output) == output
marker = output / 'preserve.txt'; marker.write_text('user bytes')
blocked(lambda: run_inference.reserve_output(output), 'P0F_OUTPUT_EXISTS')
assert marker.read_text() == 'user bytes'
assert not list(output.glob('*.mp4'))
`, [root]);
});
test('P0F-PY11 unavailable real inference records failure diagnostics, never success or placeholder video', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
from contextlib import redirect_stdout
from io import StringIO
import os, subprocess
output = root.parent / 'runtime-output'
for preflight in (True, False):
    capture = StringIO()
    arguments = ['--bundle', str(root), '--output', str(output), '--model-path', str(root / 'missing-model')]
    if preflight: arguments.append('--preflight')
    with redirect_stdout(capture): result = run_inference.main(arguments)
    report = json.loads(capture.getvalue().strip().splitlines()[-1])
    assert result == 1 and report['status'] in ('BLOCKED', 'FAILED')
    assert report['gpuRuntimeValidated'] is False and report['videoGenerated'] is False
    if preflight: assert not output.exists()
assert (output / 'failure-manifest.json').is_file() and (output / 'failure.log').is_file()
assert not (output / 'execution-manifest.json').exists() and not list(output.glob('*.mp4'))
actual = subprocess.run([sys.executable, str(root / 'runtime/run_inference.py'), '--bundle', str(root),
                         '--preflight', '--model-path', str(root / 'missing-model')], capture_output=True, text=True, timeout=20,
                        env={key: value for key, value in os.environ.items() if key != 'PYTHONDONTWRITEBYTECODE'})
assert actual.returncode == 1, actual.stderr + actual.stdout
assert actual.stdout.strip(), actual.stderr
assert json.loads(actual.stdout.strip().splitlines()[-1])['videoGenerated'] is False
assert not list(root.rglob('__pycache__')), 'Normal CLI must not alter the verified runtime inventory'
assert verify_bundle.verify_bundle(root)['valid'] is True
`, [root]);
});
test('P0F-PY12 inference output cannot contaminate its own verified bundle', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
from contextlib import redirect_stdout
from io import StringIO
output = root / 'unsafe-output'; capture = StringIO()
with redirect_stdout(capture): result = run_inference.main(['--bundle', str(root), '--output', str(output), '--model-path', str(root / 'missing-model')])
report = json.loads(capture.getvalue().strip().splitlines()[-1])
assert result == 1 and report['code'] in ('P0F_UNSAFE_PATH', 'P0F_OUTPUT_INVALID')
assert not output.exists()
assert verify_bundle.verify_bundle(root)['valid'] is True
`, [root]);
});
test('P0F-PY13 verifier rejects a regular bundle reached through a linked ancestor', t => {
  const root = bundle(t), links = temporary(t), linkedParent = join(links, 'linked-parent');
  symlinkSync(dirname(root), linkedParent, process.platform === 'win32' ? 'junction' : 'dir');
  succeeds(imports + String.raw`
linked = Path(sys.argv[2]) / root.name
assert linked.is_dir() and not linked.is_symlink(), 'Fixture must put the link in an ancestor'
blocked(lambda: verify_bundle.verify_bundle(linked), 'LINK', 'ROOT_INVALID', 'UNSAFE_PATH')
assert verify_bundle.verify_bundle(root)['valid'] is True
`, [root, linkedParent]);
});
test('P0F-PY14 outer rights confirmation cannot be rebound to another product or source hash', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
original = document('bundle-manifest.json')
for field, value in [('productId', 'another-product'), ('sourceImageSha256', '0' * 64)]:
    manifest = json.loads(json.dumps(original)); manifest['rights'][field] = value
    write_document('bundle-manifest.json', manifest)
    blocked(lambda: verify_bundle.verify_bundle(root), 'RIGHTS', 'MANIFEST_INVALID')
write_document('bundle-manifest.json', original)
assert verify_bundle.verify_bundle(root)['valid'] is True
source = root / 'experiment/assets/product-source.png'
source.write_bytes(source.read_bytes() + b'rehashed-source-drift')
rehash_experiment()
blocked(lambda: verify_bundle.verify_bundle(root), 'RIGHTS', 'MANIFEST_INVALID')
`, [root]);
});
test('P0F-PY15 runtime configuration digest and unexecuted GPU readiness flags are enforced', t => {
  const root = bundle(t);
  succeeds(imports + String.raw`
original = document('bundle-manifest.json')
mutations = [lambda m: m.update(runtimeConfigHash='0' * 64),
             lambda m: m['readiness'].update(gpuRuntimeValidated=True),
             lambda m: m['readiness'].update(videoGenerated=True),
             lambda m: m['readiness'].update(localIntegrity='NOT_VERIFIED')]
for mutation in mutations:
    manifest = json.loads(json.dumps(original)); mutation(manifest)
    write_document('bundle-manifest.json', manifest)
    blocked(lambda: verify_bundle.verify_bundle(root), 'CONFIG', 'READINESS', 'MANIFEST_INVALID', 'METADATA_INVALID')
write_document('bundle-manifest.json', original)
assert verify_bundle.verify_bundle(root)['valid'] is True
`, [root]);
});
