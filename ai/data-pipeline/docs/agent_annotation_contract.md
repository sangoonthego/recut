# Offline agent-assisted annotation

Run these commands from `ai/data-pipeline` with the existing IDEP Python environment.

```powershell
python -m recut_dataset agent-annotation export --pilot-count 30
python -m recut_dataset agent-annotation import --path <observation-json-or-directory>
python -m recut_dataset agent-annotation status
python -m recut_dataset agent-annotation resume
python -m recut_dataset agent-annotation review-sheets
```

The exporter uses the frozen seed-42 pilot for `m2_extended_560_exact`. The task manifest identifies the ordered inputs, their SHA-256 values, the allowed review representations, and the fingerprint. The result envelope accepts `pair_id`, `task_fingerprint`, `inspected_images` in reference-then-target order, and `observation` using the existing joint-pair annotation payload. Use `manifest_image` or `blind_sheet` only when the corresponding pixels were inspected. The result is rejected if the identifiers, order, evidence, schema, or source fingerprints disagree.

The importer records provisional Sol observations in the existing taxonomy, cache, and SQLite registry. A matching observation is replayed from the verified cache. A failed import leaves the validated receipt and can be retried using the same observation JSON. `resume` refreshes the pending task list and compiled instructions using available validated observations. Direct visual inspection happens in the agent session.

Alternative observations have separate fingerprints. A correction can specify the validated predecessor in `supersedes_observation_fingerprint`. The original receipt, cache entry and registry history remain available. Concurrent alternative observations without explicit precedence hold the pair for review. A compiler template change can be replayed over existing visual annotations.

`PASS` is semantic readiness. Only a semantically passing pair receives an instruction from the existing compiler, and all resulting instructions carry `training_approved: false`. The agent path runs locally around the built-in visual inspection capability and makes zero additional metered provider calls. Agent session usage is measured separately. Gold annotations require independent human evidence.

The working directory is `dataset_store/silver/annotations/agent_assisted/pilot_v001`. Task manifests, accepted receipts, checkpoints, active annotation manifests, compiled instructions, and review JPEGs are stored there. Execution summaries go in the existing dataset store's reports directory.
