"""Deterministic packager for RECUT-DESIGN-WORKER-S4 bundle, checksum, and 3-cell Colab notebook."""

import ast
import hashlib
import json
import sys
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
WORKER_DIR = REPO_ROOT / "ai" / "design-worker"
DEFAULT_OUT_DIR = REPO_ROOT / "ai" / "export" / "design-worker-s4"

sys.path.insert(0, str(WORKER_DIR))
from historical import PROFILE_ID as BASELINE_PROFILE_ID, load_profile  # noqa: E402
from profiles import (  # noqa: E402
    BASELINE_PROFILE_PATH,
    COMFY_REVISION,
    V3_MODELS,
    V3_PROFILE_ID,
    V3_PROFILE_PATH,
    build_v3_profile_document,
)
from protocol import digest  # noqa: E402

BUNDLE_NAME = "recut-design-worker-s4.zip"
CHECKSUM_NAME = f"{BUNDLE_NAME}.sha256"
NOTEBOOK_NAME = "ReCut_FLUX_Worker_Runtime_S4.ipynb"
HANDOFF_NAME = "S4_DEPLOYMENT_HANDOFF.md"

BUNDLE_FILES = [
    "ai/design-worker/.gitattributes",
    "ai/design-worker/client.py",
    "ai/design-worker/comfy.py",
    "ai/design-worker/evidence/flux3_worker_evidence_20261216_082312.json",
    "ai/design-worker/flux3-int8-convrot-profile.json",
    "ai/design-worker/flux3-lora-v3-profile.json",
    "ai/design-worker/historical.py",
    "ai/design-worker/http_api.py",
    "ai/design-worker/jobs.py",
    "ai/design-worker/mock-profile.json",
    "ai/design-worker/profiles.py",
    "ai/design-worker/protocol.py",
    "ai/design-worker/requirements.in",
    "ai/design-worker/runtime.py",
    "ai/design-worker/test_s4_worker.py",
    "ai/design-worker/test_worker.py",
    "ai/design-worker/workflow.py",
    "ai/design-worker/workflows/historical/01_hero.workflow.json",
    "contracts/schemas/design-generation-ai-v1.json",
    "contracts/schemas/design-generation-v1.json",
    "contracts/schemas/design-generation-worker-v1.json",
    "contracts/schemas/foundation.json",
]

ZIP_FIXED_DATE_TIME = (2026, 12, 29, 0, 0, 0)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(1024 * 1024):
            h.update(chunk)
    return h.hexdigest()


def build_bundle(out_dir: Path) -> tuple[Path, Path, str]:
    out_dir.mkdir(parents=True, exist_ok=True)
    # Verify both profiles before packaging.
    baseline = load_profile(BASELINE_PROFILE_PATH, simulation=False)
    v3_doc = build_v3_profile_document(1.0)
    if not V3_PROFILE_PATH.is_file() or digest(json.loads(V3_PROFILE_PATH.read_text(encoding="utf-8"))) != digest(v3_doc):
        V3_PROFILE_PATH.write_text(json.dumps(v3_doc, indent=2) + "\n", encoding="utf-8")

    bundle_path = out_dir / BUNDLE_NAME
    tmp_path = out_dir / f"{BUNDLE_NAME}.tmp"
    try:
        with zipfile.ZipFile(tmp_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for rel in sorted(BUNDLE_FILES):
                src = REPO_ROOT / rel
                if not src.is_file() or src.is_symlink():
                    raise RuntimeError(f"Missing or invalid bundle source: {rel}")
                info = zipfile.ZipInfo(filename=rel, date_time=ZIP_FIXED_DATE_TIME)
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = (0o100644 & 0xFFFF) << 16
                archive.writestr(info, src.read_bytes())
        tmp_path.replace(bundle_path)
    finally:
        tmp_path.unlink(missing_ok=True)

    # Verify archive integrity immediately.
    with zipfile.ZipFile(bundle_path, "r") as archive:
        if archive.testzip() is not None:
            raise RuntimeError("Generated S4 archive failed CRC check")
        names = archive.namelist()
        if names != sorted(BUNDLE_FILES):
            raise RuntimeError("Generated S4 archive entry inventory mismatch")
        for item in archive.infolist():
            if (item.external_attr >> 16) & 0o170000 == 0o120000:
                raise RuntimeError(f"Symlink entry detected in archive: {item.filename}")

    bundle_sha = sha256_file(bundle_path)
    checksum_path = out_dir / CHECKSUM_NAME
    checksum_path.write_text(f"{bundle_sha}  {BUNDLE_NAME}\n", encoding="utf-8")
    assert baseline.capabilities["id"] == BASELINE_PROFILE_ID
    return bundle_path, checksum_path, bundle_sha


def _to_cell_lines(source: str) -> list[str]:
    return [line + "\n" for line in source.strip("\n").splitlines()]


def build_colab_notebook(bundle_sha: str) -> dict:
    baseline = load_profile(BASELINE_PROFILE_PATH, simulation=False)
    v3_doc = build_v3_profile_document(1.0)

    cell_1 = f"""# RECUT | CELL 1/3 | S4 MODEL VARIANT SELECTION & VERIFIED CACHE
# Switch between FLUX Klein INT8 ConvRot baseline and FLUX Klein Base BF16 + ReCut Serum LoRA V3
# without rebuilding or re-uploading the deployment bundle.

MODEL_VARIANT = "v3"  # baseline | v3
LORA_STRENGTH = 1.0   # 0.0 to 2.0 (applied when MODEL_VARIANT == "v3")

# Set True once you confirm the runtime/provider permits remote ngrok transport.
TRANSPORT_APPROVED = True
# Set True to allow Cell 2 to cleanly restart a worker started earlier in this Colab session
# when you switch MODEL_VARIANT or LORA_STRENGTH. External unknown processes are never killed.
ALLOW_SESSION_VARIANT_RESTART = True

from google.colab import drive, userdata
from pathlib import Path
from datetime import datetime, timezone
import hashlib, json, math, os, re, shutil, socket, subprocess, sys, time, zipfile
import requests

START = time.monotonic()

if not isinstance(MODEL_VARIANT, str) or MODEL_VARIANT not in ("baseline", "v3"):
    raise ValueError(f"Invalid MODEL_VARIANT={{MODEL_VARIANT!r}}. Expected 'baseline' or 'v3'.")
if isinstance(LORA_STRENGTH, bool) or not isinstance(LORA_STRENGTH, (int, float)) or not math.isfinite(float(LORA_STRENGTH)) or not (0.0 <= float(LORA_STRENGTH) <= 2.0):
    raise ValueError(f"Invalid LORA_STRENGTH={{LORA_STRENGTH!r}}. Expected finite float in [0.0, 2.0].")
LORA_STRENGTH = round(float(LORA_STRENGTH), 4)

ROOT = Path('/content/drive/MyDrive/Recut')
WORK_ROOT = ROOT / 'creative_generation'
BASELINE_CACHE_ROOT = WORK_ROOT / 'cache/flux3_klein_int8'
FLUX_BASE_CACHE_ROOT = WORK_ROOT / 'model_cache/flux_base/617a460237d514f6affc64684ca4e7fb2edecd5c'
LORA_V3_DRIVE_PATH = WORK_ROOT / 'experiments/serum_lora_v3/l4_bf16_v2/artifacts/recut_serum_lora_v3_bf16.safetensors'

RUNTIME = Path('/content/recut_design_runtime')
MODELS, COMFY = RUNTIME / 'models', RUNTIME / 'ComfyUI'
DEPLOYMENT = WORK_ROOT / 'deployment'
BUNDLE = DEPLOYMENT / '{BUNDLE_NAME}'
CHECKSUM = DEPLOYMENT / '{CHECKSUM_NAME}'
BUNDLE_SHA = '{bundle_sha}'
COMFY_REPO = 'https://github.com/Comfy-Org/ComfyUI.git'
COMFY_REV = '{COMFY_REVISION}'
BASELINE_REPO = 'black-forest-labs/flux-3-image-klein-comfy'
BASELINE_REV = '09192d1abae1e57e1a2fcbc5b701cd1d9e2abd51'

SHARED_MODELS = {{
    'text_encoders/qwen3vl_4b_int8_convrot.safetensors': (
        BASELINE_CACHE_ROOT / 'text_encoders/qwen3vl_4b_int8_convrot.safetensors',
        {baseline.models["text_encoder"]["sizeBytes"]},
        '{baseline.models["text_encoder"]["sha256"]}',
    ),
    'vae/flux2-vae.safetensors': (
        BASELINE_CACHE_ROOT / 'vae/flux2-vae.safetensors',
        {baseline.models["vae"]["sizeBytes"]},
        '{baseline.models["vae"]["sha256"]}',
    ),
}}

VARIANT_MODELS = {{
    'baseline': {{
        'diffusion_models/flux3-image-klein-int8-convrot.safetensors': (
            BASELINE_CACHE_ROOT / 'diffusion_models/flux3-image-klein-int8-convrot.safetensors',
            {baseline.models["diffusion"]["sizeBytes"]},
            '{baseline.models["diffusion"]["sha256"]}',
        ),
        **SHARED_MODELS,
    }},
    'v3': {{
        'diffusion_models/flux3-image-klein-base-bf16.safetensors': (
            FLUX_BASE_CACHE_ROOT / 'model.safetensors',
            {V3_MODELS["diffusion"]["sizeBytes"]},
            '{V3_MODELS["diffusion"]["sha256"]}',
        ),
        'loras/recut_serum_lora_v3_bf16.safetensors': (
            LORA_V3_DRIVE_PATH,
            {V3_MODELS["lora"]["sizeBytes"]},
            '{V3_MODELS["lora"]["sha256"]}',
        ),
        **SHARED_MODELS,
    }},
}}

SELECTED_MODELS = VARIANT_MODELS[MODEL_VARIANT]
WORKER_PORT, COMFY_PORT = 8189, 8188
WORKER_URL = f'http://127.0.0.1:{{WORKER_PORT}}'
COMFY_URL = f'http://127.0.0.1:{{COMFY_PORT}}'
STRENGTH_TAG = f's{{int(round(LORA_STRENGTH * 10000)):05d}}'
STATE = RUNTIME / 'worker-state' / (
    'flux3-s4-baseline.sqlite' if MODEL_VARIANT == 'baseline' else f'flux3-s4-v3-{{STRENGTH_TAG}}.sqlite'
)
WORKER_LOG = RUNTIME / 'design-worker-s4.log'
NGROK_DOMAIN = 'larraine-unlocal-mireille.ngrok-free.dev'


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + '.part')
    with tmp.open('w', encoding='utf-8') as f:
        json.dump(value, f, indent=2)
        f.flush()
        os.fsync(f.fileno())
    tmp.chmod(0o600)
    os.replace(tmp, path)


def file_hash(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        while chunk := f.read(16 * 1024 * 1024):
            h.update(chunk)
    return h.hexdigest()


def stat_key(path):
    s = path.stat()
    return [s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns]


def listening(port):
    with socket.socket() as sock:
        sock.settimeout(0.5)
        return sock.connect_ex(('127.0.0.1', port)) == 0


def port_available(port):
    try:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', port))
        return True
    except OSError:
        return False


def runtime_info():
    probe = \"\"\"import sys, torch, json
avail = torch.cuda.is_available()
print(json.dumps({{
    'python': '.'.join(map(str, sys.version_info[:3])),
    'torch': torch.__version__,
    'cuda': torch.version.cuda,
    'gpu': torch.cuda.get_device_name(0) if avail else None,
    'bf16': bool(torch.cuda.is_bf16_supported()) if avail else False,
}}))\"\"\"
    return json.loads(subprocess.check_output([sys.executable, '-c', probe], text=True).strip().splitlines()[-1])


def copy_verified(src, dst, size, sha):
    require(shutil.disk_usage('/content').free >= size + 2 * 2**30, f'Insufficient local disk headroom for {{dst.name}}')
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(dst.name + '.part')
    h, count, last = hashlib.sha256(), 0, -10
    try:
        with src.open('rb') as a, tmp.open('wb') as b:
            while chunk := a.read(16 * 1024 * 1024):
                b.write(chunk); h.update(chunk); count += len(chunk)
                percent = count * 100 // size
                if percent >= last + 10:
                    print(f'  [COPY {{dst.name}}] {{percent}}%', flush=True); last = percent
            b.flush(); os.fsync(b.fileno())
        require(count == size and h.hexdigest() == sha, f'Pinned model integrity mismatch: {{src.name}}')
        os.replace(tmp, dst)
    finally:
        if tmp.exists():
            tmp.unlink()


print(f'RECUT S4 | CELL 1/3 | VARIANT={{MODEL_VARIANT}} | LORA_STRENGTH={{LORA_STRENGTH}}')
if not ROOT.is_dir():
    drive.mount('/content/drive')
require(ROOT.is_dir(), 'ReCut Drive root missing')
RUNTIME.mkdir(parents=True, exist_ok=True)

info = runtime_info()
print('[RUNTIME]', info)
require(bool(info.get('gpu')) and bool(info.get('cuda')), 'CUDA GPU runtime required. Select an L4 (recommended for v3) or T4 GPU runtime.')
if MODEL_VARIANT == 'v3' and not info.get('bf16'):
    print('[WARN] Active GPU does not support native BF16 (e.g. T4). L4 is strongly recommended for v3 BF16 + LoRA.')

manifest = read_json(BASELINE_CACHE_ROOT / 'manifest.json')
require(manifest.get('repo_id', manifest.get('repo')) == BASELINE_REPO and manifest.get('revision') == BASELINE_REV,
        'Baseline Drive model manifest mismatch')

checksum_token = CHECKSUM.read_text(encoding='utf-8').strip().split()[0].lower()
require(checksum_token == BUNDLE_SHA and file_hash(BUNDLE) == BUNDLE_SHA,
        'Pinned S4 deployment bundle checksum mismatch')

integrity_path = RUNTIME / 'model_integrity_s4.json'
try:
    previous = read_json(integrity_path)
except (OSError, ValueError):
    previous = {{}}
old = previous.get('models', {{}})
active = listening(WORKER_PORT) or listening(COMFY_PORT)

records = dict(old)
for relative, (src, size, sha) in SELECTED_MODELS.items():
    dst = MODELS / relative
    prior = old.get(relative, {{}})
    require(src.is_file() and src.stat().st_size == size, f'Drive cache missing or wrong size: {{src}}')
    stamped = (
        dst.is_file()
        and dst.stat().st_size == size
        and prior.get('sha256') == sha
        and prior.get('runtime_stat') == stat_key(dst)
    )
    if stamped:
        print('[REUSE VERIFIED LOCAL]', dst.name)
    elif dst.is_file() and dst.stat().st_size == size and file_hash(dst) == sha:
        print('[REUSE REHASHED LOCAL]', dst.name)
    else:
        if active and dst.exists():
            require(False, f'Model repair blocked for {{dst.name}} while Worker/ComfyUI is listening.')
        print('[RESTORE FROM DRIVE]', dst.name, '<-', src.relative_to(ROOT))
        copy_verified(src, dst, size, sha)
    records[relative] = {{
        'source': str(src),
        'runtime_path': str(dst),
        'size_bytes': size,
        'sha256': sha,
        'status': 'PINNED_HASH_VERIFIED',
        'runtime_stat': stat_key(dst),
    }}

write_json(integrity_path, {{
    'stage': 'S4',
    'selected_variant': MODEL_VARIANT,
    'lora_strength': LORA_STRENGTH if MODEL_VARIANT == 'v3' else None,
    'bundle_sha256': BUNDLE_SHA,
    'runtime': info,
    'active_model_count': len(SELECTED_MODELS),
    'models': records,
    'updated_at': datetime.now(timezone.utc).isoformat(),
}})
total_gib = sum(x[1] for x in SELECTED_MODELS.values()) / 2**30
print(f'[PASS] {{len(SELECTED_MODELS)}}/{{len(SELECTED_MODELS)}} models ready for variant={{MODEL_VARIANT}} | {{total_gib:.3f}} GiB | {{time.monotonic()-START:.2f}}s')
print('[NEXT] Run Cell 2 to verify S4 bundle and start/verify the selected Worker profile.')
"""

    cell_2 = f"""# RECUT | CELL 2/3 | S4 PINNED RUNTIME & SWITCHABLE WORKER BOOTSTRAP
# Extracts & verifies recut-design-worker-s4.zip, resolves the selected variant/strength profile,
# starts ComfyUI + Worker, and verifies /worker/v1/health & /worker/v1/capabilities.
from packaging.requirements import Requirement
from importlib import metadata

START = time.monotonic()
print(f'RECUT S4 | CELL 2/3 | WORKER BOOTSTRAP (variant={{MODEL_VARIANT}}, lora_strength={{LORA_STRENGTH}})')
require('RUNTIME' in globals() and (RUNTIME / 'model_integrity_s4.json').is_file(), 'Run Cell 1 first in this runtime')
integrity_state = read_json(RUNTIME / 'model_integrity_s4.json')
require(integrity_state.get('selected_variant') == MODEL_VARIANT,
        'Cell 1 cache state does not match current MODEL_VARIANT; re-run Cell 1 first')
TOKEN = userdata.get('RECUT_DESIGN_WORKER_TOKEN')
require(isinstance(TOKEN, str) and re.fullmatch(r'[A-Za-z0-9._~-]{{24,512}}', TOKEN), 'Missing or invalid Worker secret')
SESSION = requests.Session()
SESSION.trust_env = False


def read_worker_json(origin, route, token=TOKEN, timeout=15):
    headers = {{'Authorization': f'Bearer {{token}}', 'ngrok-skip-browser-warning': 'true'}}
    try:
        res = SESSION.get(origin + route, headers=headers, timeout=timeout, allow_redirects=False)
    except requests.RequestException:
        raise RuntimeError('Worker transport unavailable') from None
    require(res.status_code == 200, f'Worker {{route}} HTTP {{res.status_code}}')
    require(res.headers.get('Content-Type', '').split(';')[0].strip().lower() == 'application/json', 'Worker response is not JSON')
    require(len(res.content) <= 1024 * 1024, 'Worker JSON response exceeds diagnostic limit')
    try:
        return res.json()
    except ValueError:
        raise RuntimeError('Invalid Worker JSON') from None


def all_objects(value):
    if isinstance(value, dict):
        yield value
        for child in value.values():
            yield from all_objects(child)
    elif isinstance(value, list):
        for child in value:
            yield from all_objects(child)


def verify_worker(origin):
    health = read_worker_json(origin, '/worker/v1/health')
    caps = read_worker_json(origin, '/worker/v1/capabilities')
    require(caps.get('protocol') == 'design-worker.v1' and caps.get('ready') is True, 'Worker not ready or wrong protocol')
    epoch = caps.get('workerEpoch')
    require(isinstance(epoch, str) and bool(epoch) and health.get('workerEpoch') == epoch, 'Worker health/capability epoch mismatch')
    candidates = [p for p in all_objects(caps) if p.get('id') == PROFILE_ID]
    require(len(candidates) == 1, f'Expected profile {{PROFILE_ID}} missing or ambiguous in live capabilities')
    matched = candidates[0]
    for k, v in EXPECTED_PROFILE_CAPS.items():
        require(matched.get(k) == v, f'Worker capability mismatch: {{k}} (expected={{v}}, got={{matched.get(k)}})')
    try:
        response = SESSION.get(origin + '/worker/v1/capabilities', timeout=10, allow_redirects=False,
                               headers={{'ngrok-skip-browser-warning': 'true'}})
    except requests.RequestException:
        raise RuntimeError('Unauthenticated Worker check unavailable') from None
    require(response.status_code in (401, 403), 'Unauthenticated Worker access not rejected')
    return health, caps, matched


def run(args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def git(*args):
    return subprocess.check_output(['git', '-C', str(COMFY), *args], text=True).strip()


def ensure_bundle():
    require(file_hash(BUNDLE) == BUNDLE_SHA, 'S4 deployment bundle changed')
    checkout = RUNTIME / 'operator' / ('s4-' + BUNDLE_SHA[:16])
    with zipfile.ZipFile(BUNDLE) as archive:
        require(archive.testzip() is None, 'Corrupted S4 bundle')
        for item in archive.infolist():
            require((checkout / item.filename).resolve().is_relative_to(checkout.resolve()), 'Unsafe archive entry')
            require((item.external_attr >> 16) & 0o170000 != 0o120000, 'Symlink archive entry rejected')
        if checkout.exists():
            require(
                all((checkout / i.filename).is_file() and file_hash(checkout / i.filename) == hashlib.sha256(archive.read(i)).hexdigest()
                    for i in archive.infolist() if not i.is_dir()),
                'Existing S4 deployment differs from pinned bundle; inspect manually',
            )
            print('[REUSE] S4 Worker deployment')
        else:
            import tempfile
            checkout.parent.mkdir(parents=True, exist_ok=True)
            temp = Path(tempfile.mkdtemp(prefix='worker-s4-', dir=checkout.parent))
            try:
                archive.extractall(temp)
                os.rename(temp, checkout)
            finally:
                if temp.exists():
                    shutil.rmtree(temp)
            print('[RESTORE] S4 Worker deployment')
    return checkout


def ensure_comfy():
    if not COMFY.exists():
        COMFY.mkdir(parents=True)
        run(['git', 'init', str(COMFY)])
        run(['git', '-C', str(COMFY), 'remote', 'add', 'origin', COMFY_REPO])
    require((COMFY / '.git').is_dir(), 'Invalid ComfyUI checkout')
    require(git('remote', 'get-url', 'origin').rstrip('/') in {{COMFY_REPO, COMFY_REPO.removesuffix('.git')}}, 'Unexpected ComfyUI origin')
    require(not git('status', '--porcelain', '--untracked-files=no'), 'ComfyUI tracked source is dirty; do not overwrite it')
    head = subprocess.run(['git', '-C', str(COMFY), 'rev-parse', '--verify', 'HEAD'], capture_output=True, text=True)
    if head.returncode != 0 or head.stdout.strip() != COMFY_REV:
        exists = subprocess.run(['git', '-C', str(COMFY), 'cat-file', '-e', COMFY_REV + '^{{commit}}'], capture_output=True)
        if exists.returncode != 0:
            run(['git', '-C', str(COMFY), 'fetch', '--depth', '1', 'origin', COMFY_REV])
        run(['git', '-C', str(COMFY), 'checkout', '--detach', COMFY_REV])
    else:
        print('[REUSE] Pinned ComfyUI checkout')
    require(git('rev-parse', 'HEAD') == COMFY_REV and not git('status', '--porcelain', '--untracked-files=no'),
            'ComfyUI revision or source mismatch')
    require(not (COMFY / 'extra_model_paths.yaml').exists(), 'Competing model paths config; inspect manually')


def requirements_present(paths):
    try:
        for path in paths:
            for line in path.read_text().splitlines():
                line = line.split(' #', 1)[0].strip()
                if not line or line.startswith('#'):
                    continue
                req = Requirement(line)
                if req.marker and not req.marker.evaluate():
                    continue
                if req.url or not req.specifier.contains(metadata.version(req.name), prereleases=True):
                    return False
        return True
    except Exception:
        return False


def ensure_dependencies(requirements):
    current_info = runtime_info()
    stamp_path = RUNTIME / 'runtime_dependencies_s4.json'
    key = {{'comfy_revision': COMFY_REV, 'bundle_sha256': BUNDLE_SHA, 'python': sys.version, 'torch': current_info['torch'],
            'requirements': [file_hash(p) for p in requirements]}}
    try:
        stamp = read_json(stamp_path)
    except (OSError, ValueError):
        stamp = None
    if stamp == key and requirements_present(requirements):
        print('[REUSE] Installed dependencies')
    elif requirements_present(requirements):
        print('[REUSE] All declared dependencies already satisfied')
    else:
        constraints = RUNTIME / 'runtime_constraints_s4.txt'
        constraints.write_text('torch==' + current_info['torch'] + '\\n')
        for path in requirements:
            run([sys.executable, '-m', 'pip', 'install', '--disable-pip-version-check', '-c', str(constraints), '-r', str(path)])
    require(runtime_info()['torch'] == current_info['torch'], 'Torch version changed unexpectedly during dependency setup')
    write_json(stamp_path, key)


CHECKOUT = ensure_bundle()
WORKER_DIR = CHECKOUT / 'ai/design-worker'
ENTRYPOINT = WORKER_DIR / 'runtime.py'
REQUIREMENTS = WORKER_DIR / 'requirements.in'
require(all(p.is_file() for p in [ENTRYPOINT, REQUIREMENTS, WORKER_DIR / 'profiles.py']), 'S4 deployment files missing')

# Compute exact expected profile identity from the verified S4 bundle (no drift possible).
if str(WORKER_DIR) not in sys.path:
    sys.path.insert(0, str(WORKER_DIR))
from profiles import describe_profile, load_variant_profile
EXPECTED_PROFILE = load_variant_profile(MODEL_VARIANT, lora_strength=LORA_STRENGTH, simulation=False)
EXPECTED_PROFILE_CAPS = dict(EXPECTED_PROFILE.capabilities)
ACTIVE_CONFIG = describe_profile(EXPECTED_PROFILE, variant=MODEL_VARIANT)
PROFILE_ID = EXPECTED_PROFILE_CAPS['id']
MODEL_DIGEST = EXPECTED_PROFILE_CAPS['modelDigest']
WORKFLOW_DIGEST = EXPECTED_PROFILE_CAPS['workflowDigest']
print('[TARGET_CONFIG]', json.dumps(ACTIVE_CONFIG, sort_keys=True))

need_start = True
if listening(WORKER_PORT):
    try:
        health, capabilities, matched = verify_worker(WORKER_URL)
        print('[REUSE] Existing authenticated live Worker matches selected variant & strength; no restart')
        need_start = False
    except RuntimeError as mismatch:
        owned = 'DESIGN_WORKER_PROCESS' in globals() and DESIGN_WORKER_PROCESS is not None and DESIGN_WORKER_PROCESS.poll() is None
        if ALLOW_SESSION_VARIANT_RESTART and owned:
            print(f'[SWITCH] Active session Worker differs ({{mismatch}}); cleanly stopping previous Worker to switch to {{MODEL_VARIANT}}...')
            DESIGN_WORKER_PROCESS.terminate()
            try:
                DESIGN_WORKER_PROCESS.wait(timeout=15)
            except subprocess.TimeoutExpired:
                DESIGN_WORKER_PROCESS.kill()
                DESIGN_WORKER_PROCESS.wait(timeout=10)
            DESIGN_WORKER_PROCESS = None
            time.sleep(2)
        else:
            raise RuntimeError(
                f'Another Worker is already listening on port {{WORKER_PORT}} with a different profile ({{mismatch}}). '
                'Restart the Colab runtime or stop the old process manually before switching variants.'
            ) from None

if need_start:
    require(not listening(COMFY_PORT), f'Port {{COMFY_PORT}} occupied without a ready Worker. Inspect old process/queue; no auto-kill.')
    deadline = time.monotonic() + 30
    while not (port_available(COMFY_PORT) and port_available(WORKER_PORT)) and time.monotonic() < deadline:
        time.sleep(1)
    require(port_available(COMFY_PORT) and port_available(WORKER_PORT), 'Worker/ComfyUI ports unavailable; inspect ownership')
    ensure_comfy()
    ensure_dependencies([COMFY / 'requirements.txt', REQUIREMENTS])
    STATE.parent.mkdir(parents=True, exist_ok=True)
    STATE.parent.chmod(0o700)
    worker_env = os.environ.copy()
    worker_env['RECUT_DESIGN_WORKER_TOKEN'] = TOKEN
    worker_env.pop('NGROK_AUTHTOKEN', None)
    worker_env['PYTHONUNBUFFERED'] = '1'
    command = [
        sys.executable, '-B', str(ENTRYPOINT), 'live',
        '--variant', MODEL_VARIANT,
        '--lora-strength', str(LORA_STRENGTH),
        '--allow-compatible-gpu',
        '--comfy-root', str(COMFY),
        '--model-root', str(MODELS),
        '--state', str(STATE),
        '--port', str(WORKER_PORT),
        '--comfy-port', str(COMFY_PORT),
        '--gpu', '0',
    ]
    with WORKER_LOG.open('a') as log:
        WORKER_LOG.chmod(0o600)
        DESIGN_WORKER_PROCESS = subprocess.Popen(command, cwd=CHECKOUT, env=worker_env, stdout=log, stderr=subprocess.STDOUT)
    worker_env.pop('RECUT_DESIGN_WORKER_TOKEN', None)
    print('[START] S4 Worker PID', DESIGN_WORKER_PROCESS.pid)
    deadline = time.monotonic() + 480
    while time.monotonic() < deadline:
        require(DESIGN_WORKER_PROCESS.poll() is None, f'Worker exited; inspect {{WORKER_LOG}} locally (do not share secrets)')
        if listening(WORKER_PORT):
            try:
                health, capabilities, matched = verify_worker(WORKER_URL)
            except RuntimeError as e:
                if 'HTTP 503' not in str(e) and 'not ready' not in str(e) and 'transport unavailable' not in str(e):
                    raise
            else:
                break
        time.sleep(2)
    else:
        raise RuntimeError(f'Worker readiness timeout; inspect {{WORKER_LOG}}. Do not start another Worker.')

require(SESSION.get(COMFY_URL + '/system_stats', timeout=10, allow_redirects=False).status_code == 200,
        'Managed ComfyUI not responding')
write_json(RUNTIME / 'worker_bootstrap_s4.json', {{
    'status': 'PRIVATE_LIVE_WORKER_READY',
    'stage': 'S4',
    'variant': MODEL_VARIANT,
    'profile_id': PROFILE_ID,
    'model_digest': MODEL_DIGEST,
    'workflow_digest': WORKFLOW_DIGEST,
    'lora_filename': ACTIVE_CONFIG['loraFilename'],
    'lora_sha256': ACTIVE_CONFIG['loraSha256'],
    'lora_strength': ACTIVE_CONFIG['loraStrength'],
    'bundle_sha256': BUNDLE_SHA,
    'worker_url': WORKER_URL,
    'worker_epoch': capabilities['workerEpoch'],
    'health': health,
    'capabilities': capabilities,
    'elapsed_seconds': round(time.monotonic() - START, 2),
    'gpu_inference_verified': False,
}})
print(f'[PASS] S4 Worker ready | variant={{MODEL_VARIANT}} | profile={{PROFILE_ID}} | lora={{ACTIVE_CONFIG["loraFilename"] or "none"}} (strength={{ACTIVE_CONFIG["loraStrength"]}})')
print('[EPOCH]', capabilities['workerEpoch'])
print(f'[TIME] {{time.monotonic()-START:.2f}}s | No inference submitted')
print('[NEXT] Run Cell 3 to expose and verify the static HTTPS ngrok tunnel.')
"""

    cell_3 = """# RECUT | CELL 3/3 | STATIC NGROK TRANSPORT & REMOTE VERIFICATION
# Preserves the existing static ngrok domain and verifies remote capabilities match the active S4 profile.
# No inference is submitted. Keep the runtime alive while using the ReCut web app.
from urllib.parse import urlparse

START = time.monotonic()
print(f'RECUT S4 | CELL 3/3 | TRANSPORT & REMOTE VERIFICATION (variant={MODEL_VARIANT})')
require(TRANSPORT_APPROVED is True, 'Confirm provider/runtime permission, then set TRANSPORT_APPROVED=True in Cell 1')
require('verify_worker' in globals(), 'Run Cells 1 and 2 first in this Python session')
health, capabilities, matched = verify_worker(WORKER_URL)

NGROK_TOKEN = userdata.get('NGROK_AUTHTOKEN')
require(isinstance(NGROK_TOKEN, str) and bool(NGROK_TOKEN.strip()), 'Ngrok secret missing')
try:
    ngrok_version = metadata.version('pyngrok')
except metadata.PackageNotFoundError:
    ngrok_version = None
if ngrok_version != '9.1.5':
    require(ngrok_version is None, 'Unexpected pyngrok version; inspect rather than change a running agent')
    run([sys.executable, '-m', 'pip', 'install', '--disable-pip-version-check', 'pyngrok==9.1.5'])
from pyngrok import ngrok, conf

NGROK_DIR = RUNTIME / 'ngrok'
NGROK_DIR.mkdir(parents=True, exist_ok=True)
NGROK_DIR.chmod(0o700)
NGROK_CONFIG = conf.PyngrokConfig(
    ngrok_path=str(NGROK_DIR / 'ngrok'),
    config_path=str(NGROK_DIR / 'ngrok.yml'),
    auth_token=NGROK_TOKEN,
    ngrok_version='v3',
    config_version='2',
    startup_timeout=60,
)

# Dedicated agent only; never expose ComfyUI port 8188.
existing = ngrok.get_tunnels(pyngrok_config=NGROK_CONFIG)
if existing:
    require(len(existing) == 1, 'Unexpected tunnels in dedicated agent; inspect manually')
    DESIGN_TUNNEL = existing[0]
    require(DESIGN_TUNNEL.config.get('addr', '') in {f'http://127.0.0.1:{WORKER_PORT}', f'127.0.0.1:{WORKER_PORT}'},
            'Existing tunnel points to another service')
    print('[REUSE] Existing tunnel')
else:
    DESIGN_TUNNEL = ngrok.connect(
        addr=f'http://127.0.0.1:{WORKER_PORT}',
        proto='http',
        name='recut-design-worker',
        schemes=['https'],
        inspect=False,
        domain=NGROK_DOMAIN,
        pyngrok_config=NGROK_CONFIG,
    )
    print('[START] Static tunnel')

PUBLIC_URL = DESIGN_TUNNEL.public_url.rstrip('/')
parsed = urlparse(PUBLIC_URL)
require(
    parsed.scheme == 'https'
    and parsed.hostname == NGROK_DOMAIN
    and not parsed.username
    and not parsed.password
    and parsed.port in (None, 443)
    and parsed.path in ('', '/')
    and not parsed.query
    and not parsed.fragment,
    'Unexpected public tunnel origin',
)

for retry in range(5):
    try:
        remote_health, remote_caps, remote_profile = verify_worker(PUBLIC_URL)
    except RuntimeError:
        if retry == 4:
            raise
        time.sleep(2)
    else:
        break

require(remote_caps['workerEpoch'] == capabilities['workerEpoch'], 'Public tunnel leads to a different Worker epoch')
require(remote_profile['id'] == PROFILE_ID and remote_profile['modelDigest'] == MODEL_DIGEST and remote_profile['workflowDigest'] == WORKFLOW_DIGEST,
        'Remote tunnel profile identity does not match local selected S4 profile')

write_json(RUNTIME / 'transport_bootstrap_s4.json', {
    'status': 'TUNNEL_CREATED_AND_COLAB_ROUNDTRIP_VERIFIED',
    'stage': 'S4',
    'variant': MODEL_VARIANT,
    'profile_id': PROFILE_ID,
    'model_digest': MODEL_DIGEST,
    'workflow_digest': WORKFLOW_DIGEST,
    'lora_filename': ACTIVE_CONFIG['loraFilename'],
    'lora_sha256': ACTIVE_CONFIG['loraSha256'],
    'lora_strength': ACTIVE_CONFIG['loraStrength'],
    'public_url': PUBLIC_URL,
    'public_host': NGROK_DOMAIN,
    'worker_epoch': remote_caps['workerEpoch'],
    'external_windows_roundtrip_verified': False,
    'gpu_inference_verified': False,
    'elapsed_seconds': round(time.monotonic() - START, 2),
})
print('RECUT S4 WORKER READY — Colab HTTPS roundtrip PASS')
print(f'VARIANT={MODEL_VARIANT} | PROFILE_ID={PROFILE_ID} | LORA={ACTIVE_CONFIG["loraFilename"] or "none"} (strength={ACTIVE_CONFIG["loraStrength"]})')
print('RECUT_DESIGN_WORKER_URL=' + PUBLIC_URL)
print('RECUT_DESIGN_WORKER_HOST=' + NGROK_DOMAIN)
print('[EPOCH]', remote_caps['workerEpoch'])
print(f'[TIME] {time.monotonic()-START:.2f}s')
print('[NEXT] Windows: python -B ai/design-worker/client.py capabilities')
print('[NEXT] Run GPU smoke validation (baseline + v3 single-ref/dual-ref/strength) or use the ReCut web app.')
print('[INFO] No GPU inference submitted. No secret printed. Do not disconnect tunnel.')
"""

    for idx, src in enumerate((cell_1, cell_2, cell_3), 1):
        ast.parse(src, filename=f"{NOTEBOOK_NAME}#cell{idx}")

    return {
        "cells": [
            {
                "cell_type": "code",
                "execution_count": None,
                "id": "s4cell01",
                "metadata": {"id": "s4cell01"},
                "outputs": [],
                "source": _to_cell_lines(cell_1),
            },
            {
                "cell_type": "code",
                "execution_count": None,
                "id": "s4cell02",
                "metadata": {"id": "s4cell02"},
                "outputs": [],
                "source": _to_cell_lines(cell_2),
            },
            {
                "cell_type": "code",
                "execution_count": None,
                "id": "s4cell03",
                "metadata": {"id": "s4cell03"},
                "outputs": [],
                "source": _to_cell_lines(cell_3),
            },
        ],
        "metadata": {
            "accelerator": "GPU",
            "colab": {
                "gpuType": "L4",
                "provenance": [],
                "machine_shape": "hm",
            },
            "kernelspec": {
                "display_name": "Python 3",
                "name": "python3",
            },
            "language_info": {
                "name": "python",
            },
        },
        "nbformat": 4,
        "nbformat_minor": 5,
    }


def main():
    out_dir = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else DEFAULT_OUT_DIR
    bundle_path, checksum_path, bundle_sha = build_bundle(out_dir)
    notebook = build_colab_notebook(bundle_sha)
    notebook_text = json.dumps(notebook, indent=2, ensure_ascii=False) + "\n"

    nb_export_path = out_dir / NOTEBOOK_NAME
    nb_export_path.write_text(notebook_text, encoding="utf-8")
    nb_repo_path = WORKER_DIR / NOTEBOOK_NAME
    nb_repo_path.write_text(notebook_text, encoding="utf-8")

    handoff_src = WORKER_DIR / HANDOFF_NAME
    handoff_export = out_dir / HANDOFF_NAME
    if handoff_src.is_file():
        handoff_export.write_bytes(handoff_src.read_bytes())

    v3_doc = build_v3_profile_document(1.0)
    summary = {
        "bundlePath": str(bundle_path),
        "bundleBytes": bundle_path.stat().st_size,
        "bundleSha256": bundle_sha,
        "checksumPath": str(checksum_path),
        "checksumSha256": sha256_file(checksum_path),
        "notebookExportPath": str(nb_export_path),
        "notebookRepoPath": str(nb_repo_path),
        "notebookBytes": nb_export_path.stat().st_size,
        "notebookSha256": sha256_file(nb_export_path),
        "v3ProfileId": V3_PROFILE_ID,
        "v3ModelDigest": v3_doc["capabilities"]["modelDigest"],
        "v3WorkflowDigestDefault1_0": v3_doc["capabilities"]["workflowDigest"],
    }
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
