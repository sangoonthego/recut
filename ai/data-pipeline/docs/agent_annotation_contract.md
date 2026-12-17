# Offline agent-assisted annotation

Run these commands from `ai/data-pipeline` with the existing IDEP Python environment.

## Versioned profiles

### Legacy pilot profile (`legacy_pilot_v1`, default)

Preserves the frozen seed-42 pilot (`pilot_v001`, Prompt V1, legacy compiler defaults, and historical receipts):

```powershell
python -m recut_dataset agent-annotation status
python -m recut_dataset agent-annotation export --pilot-count 30
python -m recut_dataset agent-annotation import --path <observation-json-or-directory>
python -m recut_dataset agent-annotation resume
python -m recut_dataset agent-annotation review-sheets
```

### Production profile (`production_v2`)

Agent-agnostic workflow for frozen Phase 04D batches (`phase_04c_production_annotation_plan.json`, Prompt V2 `2.0.0`, Taxonomy V1 `1.0.0`, `TrainingInstructionCompiler` `3.0.0`, canonical UTF-8 LF prompt fingerprinting `canonical_utf8_lf_v1`):

```powershell
python -m recut_dataset agent-annotation --profile production_v2 --batch 04d-batch-01 readiness
python -m recut_dataset agent-annotation --profile production_v2 --batch 04d-batch-01 export
python -m recut_dataset agent-annotation --profile production_v2 --batch 04d-batch-01 status
python -m recut_dataset agent-annotation --profile production_v2 --batch 04d-batch-01 resume
python -m recut_dataset agent-annotation --profile production_v2 --batch 04d-batch-01 `
  --agent <execution_agent_id> --provider <provider|unknown> --model <model_id|unknown> --model-revision <revision|unknown> `
  import --path <observation-json-or-directory>
```

## Task identity, provenance, and cross-agent continuation

- **Task identity (`task_fingerprint`)** in `production_v2` is strictly agent-independent and compiler-independent. It binds snapshot, plan, batch rank, ordered image hashes, metadata digest, canonical prompt fingerprint (`canonical_utf8_lf_v1`), taxonomy version, and schema version.
- **Execution provenance** is configurable via CLI (`--agent`, `--provider`, `--model`, `--model-revision`) or the optional `execution_provenance` block inside the submission JSON. Disagreements between runtime and submission provenance are rejected. Production imports require an explicit non-`unknown` `execution_agent_id` so observations are never accidentally attributed to historical agents. Unavailable provider, model, or revision metadata remains `unknown` and is never inferred from the agent identifier.
- **Cross-agent continuation**: Because completion state is keyed by immutable `task_fingerprint`, Agent B can resume an unfinished batch after Agent A stops and process only pending tasks. Agent A's completed receipts retain Agent A provenance; Agent B's new receipts record Agent B provenance.
- **Conflicts and revisions**: Concurrent observations for the same pair without explicit precedence (`supersedes_observation_fingerprint`) are both preserved, flagged in `conflicting_pair_ids`, held as `REVIEW` (`CONFLICTING_AGENT_OBSERVATIONS`), and excluded from instruction compilation. Identical replays return `cache_hit` without writing duplicate records.
- **Compiler-only refresh**: Changing `--compiler-version` and running `resume` recompiles instructions without invalidating visual observations.

## Release gates and storage

- Independent Human Gold evaluation (`gold_labels > 0`) is enforced before production `import`. While Gold remains incomplete, `readiness`, `status`, and `export` remain available for preparation, and `import` fails with `PENDING_RELEASE_GATE` unless explicitly authorized with `--allow-provisional-execution` (which still enforces `verification_status: "provisional"` and `training_approved: false`).
- All agent-assisted runs incur `0` additional metered API calls (`USD 0`).
- Workspaces remain isolated under `dataset_store/silver/annotations/agent_assisted/`:
  - Legacy pilot: `pilot_v001/` (cache stage `1.0.0`).
  - Production batches: `production/<batch_id>/` (`tasks/`, `inbox/`, `results/`, `checkpoints/`, `reviews/`, `instructions/`; cache stage `2.0.0`).
