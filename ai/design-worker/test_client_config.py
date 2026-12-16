"""Focused unit, CLI, and launcher tests for standalone Design Worker client configuration and DX."""

import contextlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from threading import Event, Thread
from urllib.error import URLError

from client import (
    DEFAULT_URL,
    DOTENV_PATH,
    ENV_HOST,
    ENV_TOKEN,
    ENV_URL,
    ClientConfig,
    ClientConfigError,
    load_dotenv_approved,
    main as client_main,
    resolve_config,
)
from http_api import Listener
from jobs import Worker
from protocol import REPOSITORY, Fault, HttpTransport, parse_json, sha
from runtime import MockEngine
from workflow import FluxProfile

SYNTHETIC_TOKEN = "synth-design-worker-token-0123456789"
ALT_TOKEN = "synth-override-worker-token-9876543210"
REMOTE_HOST = "static-demo.example.invalid"
REMOTE_URL = f"https://{REMOTE_HOST}"
CLIENT_SCRIPT = Path(__file__).resolve().with_name("client.py")
SMOKE_LAUNCHER = Path(__file__).resolve().parent / "scripts" / "smoke-hero.ps1"


def mock_profile_doc():
    document = parse_json(Path(__file__).with_name("mock-profile.json").read_bytes())
    document["capabilities"]["sizes"] = [{"width": 32, "height": 32}]
    return document


def run_cli(argv, *, env=None, dotenv_path=None, transport_factory=HttpTransport):
    stdout, stderr = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
        code = client_main(argv, env={} if env is None else env, dotenv_path=dotenv_path,
                           transport_factory=transport_factory)
    return code, stdout.getvalue(), stderr.getvalue()


class FakeRemoteTransport:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def send(self, method, path, *, data=None, headers=None, limit=65536):
        self.calls.append((method, path, headers or {}))
        item = self.responses.pop(0)
        if isinstance(item, BaseException):
            raise item
        return item


class DotenvAndPrecedenceCases(unittest.TestCase):
    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory(prefix="recut-dg-dx-test-")
        self.addCleanup(self.tempdir.cleanup)
        self.root = Path(self.tempdir.name)

    def write_env(self, text, *, newline="\n", bom=False):
        path = self.root / ".env"
        encoded = ("\ufeff" if bom else "") + text.replace("\r\n", "\n").replace("\n", newline)
        path.write_bytes(encoded.encode("utf-8"))
        return path

    def test_dotenv_locator_targets_repository_root(self):
        self.assertEqual(DOTENV_PATH, REPOSITORY / ".env")

    def test_fresh_process_loads_only_approved_keys_from_dotenv_lf_and_crlf(self):
        for newline, bom in (("\n", False), ("\r\n", False), ("\r\n", True)):
            with self.subTest(newline=repr(newline), bom=bom):
                dotenv = self.write_env(
                    "\n"
                    "# Unrelated secrets must never be imported\n"
                    "DATABASE_URL=postgresql://user:super-secret-db@127.0.0.1:5432/recut\n"
                    "OPENAI_API_KEY=sk-unrelated-secret-key-9999\n"
                    "GEMINI_API_KEY=AIzaUnrelatedSecret\n"
                    "CLOUDINARY_API_SECRET=cloud-secret-value\n"
                    "UNRELATED_DUP=one\n"
                    "UNRELATED_DUP=two\n"
                    "\n"
                    f'RECUT_DESIGN_WORKER_TOKEN="{SYNTHETIC_TOKEN}" # inline comment\n'
                    f"RECUT_DESIGN_WORKER_URL='{REMOTE_URL}/'\n"
                    f"RECUT_DESIGN_WORKER_HOST={REMOTE_HOST} # static host\n",
                    newline=newline,
                    bom=bom,
                )
                loaded = load_dotenv_approved(dotenv)
                self.assertEqual(set(loaded.keys()), {ENV_TOKEN, ENV_URL, ENV_HOST})
                self.assertNotIn("DATABASE_URL", loaded)
                self.assertNotIn("OPENAI_API_KEY", loaded)
                self.assertNotIn("GEMINI_API_KEY", loaded)

                before_environ = dict(os.environ)
                cfg = resolve_config(env={}, dotenv_path=dotenv)
                self.assertEqual(os.environ, before_environ)
                self.assertEqual(
                    cfg,
                    ClientConfig(url=REMOTE_URL, token=SYNTHETIC_TOKEN, expected_host=REMOTE_HOST, is_loopback=False),
                )

    def test_process_env_overrides_dotenv_and_cli_url_overrides_all(self):
        dotenv = self.write_env(
            f"{ENV_TOKEN}={SYNTHETIC_TOKEN}\n"
            f"{ENV_URL}={REMOTE_URL}\n"
            f"{ENV_HOST}={REMOTE_HOST}\n"
        )
        env = {
            ENV_TOKEN: ALT_TOKEN,
            ENV_URL: "https://override.example.invalid",
            ENV_HOST: "override.example.invalid",
        }
        cfg = resolve_config(env=env, dotenv_path=dotenv)
        self.assertEqual(cfg.url, "https://override.example.invalid")
        self.assertEqual(cfg.token, ALT_TOKEN)
        self.assertEqual(cfg.expected_host, "override.example.invalid")
        self.assertFalse(cfg.is_loopback)

        cli_cfg = resolve_config(cli_url="http://127.0.0.1:18189", env=env, dotenv_path=dotenv)
        self.assertEqual(cli_cfg.url, "http://127.0.0.1:18189")
        self.assertEqual(cli_cfg.token, ALT_TOKEN)
        self.assertIsNone(cli_cfg.expected_host)
        self.assertTrue(cli_cfg.is_loopback)

    def test_missing_dotenv_preserves_loopback_default_with_env_token(self):
        missing = self.root / "nonexistent.env"
        cfg = resolve_config(env={ENV_TOKEN: SYNTHETIC_TOKEN}, dotenv_path=missing)
        self.assertEqual(cfg.url, DEFAULT_URL)
        self.assertEqual(cfg.token, SYNTHETIC_TOKEN)
        self.assertIsNone(cfg.expected_host)
        self.assertTrue(cfg.is_loopback)

    def test_missing_token_and_empty_configuration_values_fail_clearly(self):
        missing = self.root / "nonexistent.env"
        with self.assertRaises(ClientConfigError) as ctx:
            resolve_config(env={}, dotenv_path=missing)
        self.assertEqual(ctx.exception.code, "WORKER_TOKEN_MISSING")

        dotenv = self.write_env(
            f"{ENV_TOKEN}={SYNTHETIC_TOKEN}\n"
            f"{ENV_URL}={REMOTE_URL}\n"
            f"{ENV_HOST}={REMOTE_HOST}\n"
        )
        # Explicit empty env var must NOT silently fall back to .env or loopback.
        with self.assertRaises(ClientConfigError) as ctx:
            resolve_config(env={ENV_TOKEN: ""}, dotenv_path=dotenv)
        self.assertEqual(ctx.exception.code, "WORKER_TOKEN_MISSING")

        with self.assertRaises(ClientConfigError) as ctx:
            resolve_config(env={ENV_URL: ""}, dotenv_path=dotenv)
        self.assertEqual(ctx.exception.code, "WORKER_ORIGIN_INVALID")

        with self.assertRaises(ClientConfigError) as ctx:
            resolve_config(env={ENV_HOST: ""}, dotenv_path=dotenv)
        self.assertEqual(ctx.exception.code, "WORKER_HOST_MISSING")

        with self.assertRaises(ClientConfigError) as ctx:
            resolve_config(cli_url="", env={ENV_TOKEN: SYNTHETIC_TOKEN}, dotenv_path=dotenv)
        self.assertEqual(ctx.exception.code, "WORKER_ORIGIN_INVALID")

        empty_dotenv = self.write_env(f"{ENV_TOKEN}=\n{ENV_URL}=\n")
        with self.assertRaises(ClientConfigError) as ctx:
            resolve_config(env={}, dotenv_path=empty_dotenv)
        self.assertEqual(ctx.exception.code, "WORKER_ORIGIN_INVALID")

    def test_duplicate_and_malformed_relevant_dotenv_assignments_rejected(self):
        cases = [
            f"{ENV_URL}={REMOTE_URL}\n{ENV_URL}=https://second.example.invalid\n",
            f'{ENV_TOKEN}="unterminated\n',
            f'{ENV_HOST}="{REMOTE_HOST}" trailing\n',
            f"{ENV_HOST}={REMOTE_HOST} extra\n",
            f"export {ENV_TOKEN}={SYNTHETIC_TOKEN}\n",
            f"{ENV_URL}=https://${{OTHER_HOST}}\n",
            f"{ENV_TOKEN}=$(whoami)-12345678901234567890\n",
            f"{ENV_TOKEN}=`id`-123456789012345678901234\n",
            f"{ENV_TOKEN}\n",
        ]
        for content in cases:
            with self.subTest(content=content):
                dotenv = self.write_env(content)
                with self.assertRaises(ClientConfigError) as ctx:
                    resolve_config(env={}, dotenv_path=dotenv)
                self.assertEqual(ctx.exception.code, "WORKER_CONFIGURATION_INVALID")

    def test_remote_url_validation_https_scheme_components_and_host_matching(self):
        missing = self.root / "missing.env"
        bad_urls = [
            "http://remote.example.invalid",
            "ftp://remote.example.invalid",
            "file:///etc/passwd",
            "ws://127.0.0.1:8189",
            f"https://user:pass@{REMOTE_HOST}",
            f"https://{REMOTE_HOST}/worker/v1",
            f"https://{REMOTE_HOST}?a=1",
            f"https://{REMOTE_HOST}#frag",
            f"https://{REMOTE_HOST}:99999",
            "not-a-url",
        ]
        for url in bad_urls:
            with self.subTest(url=url):
                with self.assertRaises(ClientConfigError) as ctx:
                    resolve_config(env={ENV_URL: url, ENV_HOST: REMOTE_HOST, ENV_TOKEN: SYNTHETIC_TOKEN},
                                   dotenv_path=missing)
                self.assertEqual(ctx.exception.code, "WORKER_ORIGIN_INVALID")

        # Missing expected hostname for remote HTTPS URL.
        with self.assertRaises(ClientConfigError) as ctx:
            resolve_config(env={ENV_URL: REMOTE_URL, ENV_TOKEN: SYNTHETIC_TOKEN}, dotenv_path=missing)
        self.assertEqual(ctx.exception.code, "WORKER_HOST_MISSING")

        # Hostname mismatch (including CLI --url trying to override to untrusted host).
        dotenv = self.write_env(
            f"{ENV_TOKEN}={SYNTHETIC_TOKEN}\n"
            f"{ENV_URL}={REMOTE_URL}\n"
            f"{ENV_HOST}={REMOTE_HOST}\n"
        )
        with self.assertRaises(ClientConfigError) as ctx:
            resolve_config(cli_url="https://untrusted.example.invalid", env={}, dotenv_path=dotenv)
        self.assertEqual(ctx.exception.code, "WORKER_HOST_MISMATCH")

        # Host set without URL must NOT silently fall back to local mock loopback.
        with self.assertRaises(ClientConfigError) as ctx:
            resolve_config(env={ENV_HOST: REMOTE_HOST, ENV_TOKEN: SYNTHETIC_TOKEN}, dotenv_path=missing)
        self.assertEqual(ctx.exception.code, "WORKER_CONFIGURATION_INVALID")

        # Invalid token format.
        with self.assertRaises(ClientConfigError) as ctx:
            resolve_config(env={ENV_TOKEN: "too-short"}, dotenv_path=missing)
        self.assertEqual(ctx.exception.code, "WORKER_TOKEN_INVALID")

        with self.assertRaises(ClientConfigError) as ctx:
            resolve_config(env={ENV_TOKEN: SYNTHETIC_TOKEN + " bad"}, dotenv_path=missing)
        self.assertEqual(ctx.exception.code, "WORKER_TOKEN_INVALID")

    def test_explicit_loopback_mock_is_independent_of_remote_dotenv(self):
        dotenv = self.write_env(
            f"{ENV_TOKEN}={SYNTHETIC_TOKEN}\n"
            f"{ENV_URL}={REMOTE_URL}\n"
            f"{ENV_HOST}={REMOTE_HOST}\n"
        )
        cfg = resolve_config(
            env={ENV_URL: "http://127.0.0.1:18189", ENV_TOKEN: ALT_TOKEN},
            dotenv_path=dotenv,
        )
        self.assertTrue(cfg.is_loopback)
        self.assertEqual(cfg.url, "http://127.0.0.1:18189")
        self.assertEqual(cfg.token, ALT_TOKEN)
        self.assertIsNone(cfg.expected_host)


class CliDiagnosticsAndMockRegressionCases(unittest.TestCase):
    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory(prefix="recut-dg-cli-test-")
        self.addCleanup(self.tempdir.cleanup)
        self.root = Path(self.tempdir.name)

    def test_cli_diagnostics_are_safe_json_on_stderr_with_empty_stdout(self):
        secret_token = "super-secret-synthetic-token-123456789"
        dotenv = self.root / ".env"
        dotenv.write_text(
            f"DATABASE_URL=postgresql://dbuser:dbsecret@host/db\n"
            f"{ENV_TOKEN}={secret_token}\n"
            f"{ENV_URL}={REMOTE_URL}\n"
            f"{ENV_HOST}=wrong-host.example.invalid\n",
            encoding="utf-8",
        )
        code, stdout, stderr = run_cli(["capabilities"], env={}, dotenv_path=dotenv)
        self.assertEqual(code, 1)
        self.assertEqual(stdout, "")
        payload = json.loads(stderr)
        self.assertEqual(payload["code"], "WORKER_HOST_MISMATCH")
        self.assertNotIn(secret_token, stderr)
        self.assertNotIn("dbsecret", stderr)
        self.assertNotIn("Authorization", stderr)

        # Connection failure maps to WORKER_CONNECTION_FAILED without leaking secrets.
        dotenv.write_text(
            f"{ENV_TOKEN}={secret_token}\n"
            f"{ENV_URL}={REMOTE_URL}\n"
            f"{ENV_HOST}={REMOTE_HOST}\n",
            encoding="utf-8",
        )
        def failing_factory(url, *, expected_host=None):
            HttpTransport(url, expected_host=expected_host)
            return FakeRemoteTransport([URLError(f"failed with {secret_token}")])

        code, stdout, stderr = run_cli(["capabilities"], env={}, dotenv_path=dotenv, transport_factory=failing_factory)
        self.assertEqual(code, 1)
        self.assertEqual(stdout, "")
        payload = json.loads(stderr)
        self.assertEqual(payload["code"], "WORKER_CONNECTION_FAILED")
        self.assertNotIn(secret_token, stderr)

        # Malformed / non-JSON response maps to WORKER_RESPONSE_INVALID.
        def html_factory(url, *, expected_host=None):
            HttpTransport(url, expected_host=expected_host)
            return FakeRemoteTransport([(502, {"Content-Type": "text/html"}, b"<html>bad gateway</html>")])

        code, stdout, stderr = run_cli(["capabilities"], env={}, dotenv_path=dotenv, transport_factory=html_factory)
        self.assertEqual(code, 1)
        self.assertEqual(stdout, "")
        self.assertEqual(json.loads(stderr)["code"], "WORKER_RESPONSE_INVALID")

        # Structured remote Fault responses are preserved verbatim.
        def fault_factory(url, *, expected_host=None):
            HttpTransport(url, expected_host=expected_host)
            return FakeRemoteTransport([(401, {"Content-Type": "application/json"},
                                         b'{"code":"WORKER_AUTH_REQUIRED","retryable":false}')])

        code, stdout, stderr = run_cli(["capabilities"], env={}, dotenv_path=dotenv, transport_factory=fault_factory)
        self.assertEqual(code, 1)
        self.assertEqual(stdout, "")
        self.assertEqual(json.loads(stderr), {"code": "WORKER_AUTH_REQUIRED", "retryable": False})

    def test_cli_round_trip_against_local_mock_worker_from_different_cwd(self):
        profile = FluxProfile(mock_profile_doc(), simulation=True)
        worker = Worker(self.root / "cli-mock.sqlite", profile, MockEngine())
        listener = Listener(0, worker, SYNTHETIC_TOKEN)
        server = Thread(target=listener.serve_forever)
        server.start()
        stopped = Event()

        def tick():
            while not stopped.wait(0.01):
                worker.work_once()

        executor = Thread(target=tick)
        executor.start()
        try:
            url = f"http://127.0.0.1:{listener.server_port}"
            # Configuration available ONLY through .env (empty process env) reaches live loopback mock Worker.
            dotenv_only = self.root / "dotenv-only.env"
            dotenv_only.write_text(
                f"DATABASE_URL=postgresql://ignored:secret@localhost/db\n"
                f"{ENV_TOKEN}={SYNTHETIC_TOKEN}\n"
                f"{ENV_URL}={url}\n",
                encoding="utf-8",
            )
            code, stdout, stderr = run_cli(["capabilities"], env={}, dotenv_path=dotenv_only)
            self.assertEqual(code, 0, stderr)
            self.assertEqual(stderr, "")
            self.assertEqual(json.loads(stdout)["workerEpoch"], worker.epoch)

            # Subprocess execution from a different working directory with explicit env vars.
            clean_env = {k: v for k, v in os.environ.items() if k not in (ENV_TOKEN, ENV_URL, ENV_HOST)}
            clean_env[ENV_TOKEN] = SYNTHETIC_TOKEN
            clean_env[ENV_URL] = url
            other_cwd = self.root / "elsewhere"
            other_cwd.mkdir()

            proc = subprocess.run(
                [sys.executable, "-B", str(CLIENT_SCRIPT), "capabilities"],
                cwd=str(other_cwd),
                env=clean_env,
                capture_output=True,
                text=True,
                check=False,
                timeout=30,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertEqual(proc.stderr, "")
            caps = json.loads(proc.stdout)
            self.assertTrue(caps["ready"])
            self.assertEqual(caps["workerEpoch"], worker.epoch)
            self.assertEqual(caps["profiles"][0]["id"], profile.capabilities["id"])

            # Verify --url CLI override wins over a broken process env URL.
            bad_env = dict(clean_env)
            bad_env[ENV_URL] = "https://wrong.example.invalid"
            proc_cli = subprocess.run(
                [sys.executable, "-B", str(CLIENT_SCRIPT), "--url", url, "capabilities"],
                cwd=str(other_cwd),
                env=bad_env,
                capture_output=True,
                text=True,
                check=False,
                timeout=30,
            )
            self.assertEqual(proc_cli.returncode, 0, proc_cli.stderr)
            self.assertEqual(json.loads(proc_cli.stdout)["workerEpoch"], worker.epoch)

            # Verify `run` works from another working directory with repo-relative reference path.
            fixture = parse_json((REPOSITORY / "ai/src/design-generation/good-molecules-fixture.json").read_bytes())
            ref = fixture["references"][0]
            prompt = "One clean serum bottle on light stone."
            p = caps["profiles"][0]
            spec = {
                "generationId": "fixture",
                "slotId": "hero",
                "requestedRole": "hero",
                "effectiveRole": "hero",
                "modelProfileId": p["id"],
                "workflowDigest": p["workflowDigest"],
                "modelDigest": p["modelDigest"],
                "bindings": [{
                    "slot": 1,
                    "mediaId": ref["metadata"]["mediaId"],
                    "derivativeAssetId": ref["derivativeAssetId"],
                    "sha256": ref["derivativeSha256"],
                    "role": "FRONT",
                }],
                "inference": {"width": 32, "height": 32, "seed": 41, **profile.settings},
                "prompt": {
                    "text": prompt,
                    "compilerVersion": "local",
                    "templateVersion": "local",
                    "constraintsVersion": "local",
                    "inputDigest": "a" * 64,
                    "textDigest": sha(prompt.encode("utf-8")),
                },
            }
            from protocol import digest
            spec["specDigest"] = digest(spec)
            prepared_path = self.root / "prepared.json"
            prepared_path.write_text(
                json.dumps({"slots": [{"spec": spec, "references": [{"path": ref["path"], "mime": ref["mime"]}]}]}),
                encoding="utf-8",
            )
            output_png = self.root / "out-hero.png"
            proc_run = subprocess.run(
                [
                    sys.executable, "-B", str(CLIENT_SCRIPT), "run",
                    "--prepared", str(prepared_path),
                    "--slot", "hero",
                    "--attempt", "cli_mock_attempt_01",
                    "--output", str(output_png),
                    "--timeout", "15",
                ],
                cwd=str(other_cwd),
                env=clean_env,
                capture_output=True,
                text=True,
                check=False,
                timeout=30,
            )
            self.assertEqual(proc_run.returncode, 0, proc_run.stderr)
            self.assertEqual(proc_run.stderr, "")
            receipt = json.loads(proc_run.stdout)
            self.assertEqual(receipt["mode"], "SIMULATED")
            self.assertEqual(sha(output_png.read_bytes()), receipt["output"]["sha256"])
        finally:
            stopped.set()
            executor.join()
            listener.shutdown()
            server.join()
            listener.server_close()
            worker.close()


class SmokeLauncherCases(unittest.TestCase):
    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory(prefix="recut-dg-launcher-test-")
        self.addCleanup(self.tempdir.cleanup)
        self.root = Path(self.tempdir.name)

    def test_smoke_launcher_prepare_only_from_external_cwd_writes_utf8_no_bom(self):
        shell = shutil.which("powershell") or shutil.which("pwsh")
        if not shell:
            self.skipTest("PowerShell not available")
        other_cwd = self.root / "outside-cwd"
        other_cwd.mkdir()
        output_root = self.root / "outputs"
        output_root.mkdir()
        proc = subprocess.run(
            [
                shell, "-NoProfile", "-ExecutionPolicy", "Bypass",
                "-File", str(SMOKE_LAUNCHER),
                "-PrepareOnly",
                "-OutputRoot", str(output_root),
            ],
            cwd=str(other_cwd),
            capture_output=True,
            text=True,
            check=False,
            timeout=60,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        summary = json.loads(proc.stdout)
        self.assertEqual(summary["mode"], "PREPARE_ONLY")
        self.assertEqual(summary["profileId"], "flux3-klein-int8-convrot-s2-4")
        self.assertEqual(summary["modelDigest"], "00ac8c4abb7621dc8307dbf22f3e088267215967a2f8c7d1725caae40020432c")
        self.assertEqual(summary["workflowDigest"], "b94c8621cab328f51efd3c955c1805b09fd07380ce0d80fb9385f50906001a42")
        self.assertEqual((summary["width"], summary["height"]), (1024, 1024))
        prepared_bytes = Path(summary["preparedPath"]).read_bytes()
        self.assertFalse(prepared_bytes.startswith(b"\xef\xbb\xbf"), "prepared.json must not contain a UTF-8 BOM")
        prepared = parse_json(prepared_bytes)
        self.assertEqual(prepared["slots"][0]["spec"]["slotId"], "hero")
        self.assertTrue(Path(summary["outputDir"]).resolve().is_relative_to(output_root.resolve()))

    def test_smoke_launcher_rejects_output_root_inside_repository(self):
        shell = shutil.which("powershell") or shutil.which("pwsh")
        if not shell:
            self.skipTest("PowerShell not available")
        proc = subprocess.run(
            [
                shell, "-NoProfile", "-ExecutionPolicy", "Bypass",
                "-File", str(SMOKE_LAUNCHER),
                "-PrepareOnly",
                "-OutputRoot", str(REPOSITORY / "ai"),
            ],
            cwd=str(self.root),
            capture_output=True,
            text=True,
            check=False,
            timeout=30,
        )
        self.assertNotEqual(proc.returncode, 0)


if __name__ == "__main__":
    unittest.main()
