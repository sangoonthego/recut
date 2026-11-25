"""CPU evidence, explainable shortlisting and explicitly attributed clip review.

Ranking weights are configurable heuristics, never model confidence. Unknown
observations earn no positive score. Agent proposals cannot approve training.
Media work delegates to the existing adapters, certificates and snapshots.
"""

from collections import Counter
from dataclasses import asdict
from datetime import datetime
from fractions import Fraction
import csv
import html
import io
from pathlib import Path
import tempfile

from .acquisition import _prepare_root, _read_json
from .curation import CATEGORIES, screen_video
from .media import (Limits, MediaError, Probe, ExtractedFrame, create_contact_sheet,
                    decode_and_extract, discover_tools, probe_video, temporal_signal)
from .records import (VideoMetadata, canonical_json, fingerprint, resolve_source_path)
from .training import (_certificate, _hashed, _publish_certificate, prepare_training,
                       validate_snapshot)
from .workflow import _atomic_write, _output_dir, _output_lock

VERSION = "clip-quality-review-1"
WEIGHTS = {"beauty_relevance": 3, "technical_quality": 2, "product_framing": 2,
           "temporal_coherence": 2, "useful_motion": 1, "overlay_safety": 2,
           "captionability": 1}
OBSERVED = {"UNKNOWN", "WEAK", "USABLE", "STRONG"}
POINTS = {"UNKNOWN": 0, "WEAK": 0, "USABLE": 1, "STRONG": 2}


def _write(path: Path, value) -> None:
    data = value if isinstance(value, bytes) else canonical_json(value)
    if not path.exists() or path.read_bytes() != data:
        _atomic_write(path, data)


def _immutable(path: Path, value) -> None:
    data = value if isinstance(value, bytes) else canonical_json(value)
    if path.exists() and path.read_bytes() != data:
        raise ValueError("immutable review artifact differs; use a new output/version")
    _write(path, data)


def _picks(start: int, end: int) -> tuple[int, ...]:
    return tuple(sorted({start + (end - start - 1) * n // 3 for n in range(4)}))


def _frames(path, probe, picks, root, tools, limits):
    key = fingerprint([VERSION, _hashed(path, limits.max_file_bytes), picks,
                       asdict(probe.metadata), tools.versions, asdict(limits)])
    checkpoint = root / "evidence" / (key + ".json")
    body = _certificate(checkpoint, key)
    if body:
        try:
            if all(_hashed(Path(f["path"]), limits.max_file_bytes) == f["sha256"] for f in body["frames"]):
                return body["frames"], True
        except (OSError, ValueError, KeyError):
            pass
    with tempfile.TemporaryDirectory(dir=root / "staging") as temporary:
        extracted = decode_and_extract(path, probe, picks, Path(temporary), tools, limits)
        result = []
        for f in extracted:
            target = root / "frames" / (f.sha256 + ".png")
            _write(target, f.path.read_bytes())
            result.append({**asdict(f), "path": str(target)})
    _publish_certificate(checkpoint, key, {"frames": result, "full_decode": "passed"})
    return result, False


def _sheet(frames, probe, label, root, tools, font, limits):
    key = fingerprint([frames, asdict(probe.metadata), label, _hashed(font, 30 * 1024**2), tools.versions])
    path = root / "sheets" / (key + ".png")
    certificate = root / "evidence" / (key + "-sheet.json")
    cached = _certificate(certificate, key)
    if cached and path.exists() and _hashed(path, limits.max_file_bytes) == cached["sha256"]:
        return str(path)
    with tempfile.TemporaryDirectory(dir=root / "staging") as temporary:
        target = Path(temporary) / "sheet.png"
        create_contact_sheet(tuple(ExtractedFrame(**{**f, "path": Path(f["path"])}) for f in frames),
                             probe, label, key, target, tools, font, limits)
        _write(path, target.read_bytes())
    _publish_certificate(certificate, key, {"sha256": _hashed(path, limits.max_file_bytes)})
    return str(path)


def audit_candidates(snapshot_file: Path, corpus_root: Path, root: Path, font: Path,
                     limits: Limits = Limits()) -> dict:
    """Audit every sample and extract source/preview evidence, isolating item failures."""
    snapshot_file, corpus_root = snapshot_file.resolve(strict=True), corpus_root.resolve(strict=True)
    snapshot = validate_snapshot(snapshot_file, limits, allow_candidates=True)
    inventory = _read_json(corpus_root / "corpus-inventory.json")
    groups = {g["source_sha256"]: g for g in inventory["videos"]}
    resolved_output = root.resolve()
    if resolved_output.is_relative_to(corpus_root) or corpus_root.is_relative_to(resolved_output):
        raise ValueError("review outputs must be separate from immutable corpus outputs")
    for group in inventory["videos"]:
        for alias in group["aliases"]:
            raw_directory = Path(alias["original_path"]).resolve(strict=True).parent
            if resolved_output.is_relative_to(raw_directory) or raw_directory.is_relative_to(resolved_output):
                raise ValueError("review outputs overlap original source directory")
    root = _prepare_root(root, [snapshot_file, corpus_root / "corpus-inventory.json", font])
    tools = discover_tools()
    for name in ("evidence", "frames", "sheets", "staging", "quality"):
        _output_dir(root / name)
    source_rows, source_evidence, failures = {}, {}, []
    hits = 0
    with _output_lock(root):
        for digest in sorted({r["source_sha256"] for r in snapshot["samples"]}):
            try:
                group = groups[digest]
                path = Path(group["aliases"][0]["original_path"])
                if group["role"] != "priority" or _hashed(path, limits.max_file_bytes) != digest:
                    raise ValueError("priority source hash mismatch")
                cert = _read_json(corpus_root / "media-cache" / "sources" / (digest + ".json"))
                source = cert["body"]
                if cert["digest"] != fingerprint(source) or source["content_sha256"] != digest:
                    raise ValueError("source certificate integrity mismatch")
                if source["metadata"] != group["metadata"]:
                    raise ValueError("source metadata disagrees with inventory")
                probe = Probe(VideoMetadata(**source["metadata"]), tuple(source["timestamps"]))
                picks = sorted({n for r in snapshot["samples"] if r["source_sha256"] == digest
                                for n in _picks(r["start_frame"], r["end_frame_exclusive"])})
                evidence = []
                for offset in range(0, len(picks), 64):
                    batch, reused = _frames(path, probe, tuple(picks[offset:offset + 64]), root, tools, limits)
                    evidence.extend(batch); hits += reused
                source_rows[digest] = source
                source_evidence[digest] = {f["ordinal"]: f for f in evidence}
            except (OSError, ValueError, KeyError, TypeError, MediaError) as error:
                failures.append({"source_sha256": digest, "stage": "source_evidence", "error": str(error)})
        rows = []
        for index, sample in enumerate(snapshot["samples"], 1):
            row = {"clip_id": sample["clip_id"], "index": index, "source_sha256": sample["source_sha256"],
                   "source_video_id": sample["source_video_id"], "source_timing": sample["source_timing"],
                   "original_interval": [sample["start_frame"], sample["end_frame_exclusive"]],
                   "source_group": sample["source_group"], "split": sample["split"],
                   "aliases": [s["source_id"] for s in sample["source_records"]],
                   "existing_category": sample["curation"]["category"],
                   "existing_semantic_status": sample["curation"]["semantic_status"],
                   "existing_caption": sample["caption"], "existing_quality": sample["quality_review"],
                   "normalized_sha256": sample["normalized_sha256"], "status": "FAILED"}
            try:
                source = source_rows[sample["source_sha256"]]
                media = resolve_source_path(snapshot_file.parent, sample["normalized_video_path"])
                probe = probe_video(media, tools, limits)
                if asdict(probe.metadata) != sample["media_metadata"]:
                    raise ValueError("normalized metadata disagrees with snapshot")
                frames, reused = _frames(media, probe, _picks(0, probe.metadata.frame_count), root, tools, limits)
                hits += reused
                q, reused = screen_video(media, {"content_sha256": sample["normalized_sha256"],
                    "metadata": asdict(probe.metadata), "timestamps": list(probe.timestamps)}, tools, root, limits)
                hits += reused
                signal_key = fingerprint([VERSION, sample["normalized_sha256"], tools.versions, "temporal_signal"])
                signal_file = root / "evidence" / (signal_key + "-motion.json")
                motion = _certificate(signal_file, signal_key)
                if motion:
                    hits += 1
                else:
                    signals = temporal_signal(media, probe, tools, limits)
                    motion = {"frame_difference_mean": sum(s.frame_difference for s in signals) / len(signals),
                              "scene_score_max": max(s.scene_score for s in signals),
                              "interpretation": "Pixel change only; not camera motion or semantic continuity"}
                    _publish_certificate(signal_file, signal_key, motion)
                sp = Probe(VideoMetadata(**source["metadata"]), tuple(source["timestamps"]))
                sf = [source_evidence[sample["source_sha256"]][n] for n in _picks(*row["original_interval"])]
                label = f"c{index:02d}-{sample['clip_id'][5:13]}"
                row.update(status="PASSED", full_decode="passed", normalized_video_path=str(media),
                    source_video_path=groups[sample["source_sha256"]]["aliases"][0]["original_path"],
                    original_metadata=source["metadata"], normalized_metadata=asdict(probe.metadata),
                    normalized_duration_seconds=str(probe.metadata.duration_ticks * Fraction(probe.metadata.time_base)),
                    preview_frames=frames, source_frames=sf, technical_quality=q, motion_evidence=motion,
                    preview_sheet=_sheet(frames, probe, label, root, tools, font, limits),
                    source_sheet=_sheet(sf, sp, label + "-source", root, tools, font, limits),
                    watermark_assessment="UNKNOWN pending visual review; no automatic absence claim",
                    compression_assessment="Decode passed; perceptual compression quality requires visual review",
                    near_duplicate_risk="Exact hashes/source lineage recorded; perceptual independence unverified")
            except (OSError, ValueError, KeyError, TypeError, MediaError) as error:
                row["error"] = str(error)
                failures.append({"clip_id": sample["clip_id"], "stage": "candidate", "error": str(error)})
            rows.append(row)
        result = {"schema_version": 1, "processing_version": VERSION, "source_snapshot": str(snapshot_file),
                  "source_snapshot_digest": snapshot["snapshot_digest"],
                  "source_snapshot_sha256": _hashed(snapshot_file, limits.max_file_bytes), "clips": rows}
        _output_dir(root / "audits")
        _immutable(root / "audits" / (fingerprint(result) + ".json"), result)
        _write(root / "candidate-quality.json", result)
    return {"audit": result, "sources": source_rows, "cache_hits": hits, "failures": failures}


def rank_candidates(rows: list[dict], observations: dict, weights: dict | None = None) -> list[dict]:
    weights = WEIGHTS if weights is None else weights
    if set(weights) != set(WEIGHTS) or any(type(v) not in (int, float) or not 0 <= v <= 100 for v in weights.values()):
        raise ValueError("bounded rubric weights required")
    known = {r["clip_id"] for r in rows}
    if set(observations) - known:
        raise ValueError("unknown observed clip")
    ranked = []
    for row in rows:
        obs = observations.get(row["clip_id"], {})
        rubric = {k: obs.get("rubric", {}).get(k, "UNKNOWN") for k in WEIGHTS}
        if set(rubric.values()) - OBSERVED:
            raise ValueError("unknown rubric evidence value")
        if obs:
            refs = {f["path"] for f in row.get("preview_frames", []) + row.get("source_frames", [])}
            refs.update([row.get("preview_sheet"), row.get("source_sheet")])
            if (obs.get("actor_kind") != "agent" or not obs.get("reviewer") or not obs.get("evidence_refs")
                    or not set(obs["evidence_refs"]) <= refs or not obs.get("notes")):
                raise ValueError("agent observations require attributed, clip-bound evidence")
            if obs.get("category") not in CATEGORIES or obs.get("recommendation") not in {"SHORTLIST", "DEFER", "REJECT"}:
                raise ValueError("invalid category or recommendation")
            if obs.get("caption") is not None and (not isinstance(obs["caption"], str) or not obs["caption"].strip() or len(obs["caption"]) > 6000):
                raise ValueError("invalid caption proposal")
        evidence_score = sum(POINTS[v] * weights[k] for k, v in rubric.items())
        ranked.append({**row, "observation": obs or None, "rubric": rubric,
            "heuristic_score": evidence_score, "score_kind": "PROPOSED_EVIDENCE_RUBRIC_NOT_CONFIDENCE",
            "known_dimensions": sum(v != "UNKNOWN" for v in rubric.values()),
            "semantic_status": "AGENT_REVIEWED" if obs else "NEEDS_REVIEW",
            "recommendation": obs.get("recommendation", "DEFER"),
            "category": obs.get("category", row["existing_category"]),
            "strengths": obs.get("strengths", []), "weaknesses": obs.get("weaknesses", []),
            "uncertainties": obs.get("uncertainties", ["Visual evidence has not been reviewed"]),
            "selected": False})
    ranked.sort(key=lambda r: (-r["heuristic_score"], -r["known_dimensions"], r["clip_id"]))
    for rank, row in enumerate(ranked, 1):
        row["rank"] = rank
    return ranked


def select_shortlist(ranked: list[dict], maximum: int = 30, per_source: int = 3) -> list[dict]:
    if type(maximum) is not int or not 1 <= maximum <= 30 or type(per_source) is not int or not 1 <= per_source <= 5:
        raise ValueError("bounded shortlist/source cap required")
    selected, counts = [], Counter()
    for row in ranked:
        eligible = (row["status"] == "PASSED" and row["recommendation"] == "SHORTLIST"
                    and row["semantic_status"] == "AGENT_REVIEWED"
                    and row["category"] not in {"END_CARD_OR_CTA", "IRRELEVANT_OR_REJECTED"})
        if eligible and len(selected) < maximum and counts[row["source_sha256"]] < per_source:
            row["selected"] = True
            row["selection_rationale"] = "Evidence-supported agent recommendation, descending rubric; source cap limits correlated examples"
            selected.append(row); counts[row["source_sha256"]] += 1
        else:
            row["selection_rationale"] = ("Rejected by agent recommendation" if row["recommendation"] == "REJECT" else
                "Deferred: insufficient evidence, source cap, or shortlist size; no category quota overrides quality")
    return selected


def temporal_plan(sample: dict, source: dict, *, sampled_continuity: bool = False) -> dict:
    """Retain more real PTS coverage inside the existing interval and ONE proposal.

    Conservative cadence checks decline extension when output frames could require
    artificial repeats. Natural static content is not itself a cadence failure.
    """
    from .ltx import validate_bucket
    start, end = sample["start_frame"], sample["end_frame_exclusive"]
    pts, m = source["timestamps"], source["metadata"]
    if type(start) is not int or type(end) is not int or not 0 <= start < end <= len(pts):
        raise ValueError("invalid temporal interval")
    tb = Fraction(m["time_base"])
    stop = pts[end] if end < len(pts) else m["first_pts"] + m["duration_ticks"]
    available = (stop - pts[start]) * tb
    one_shot = any(s["start_frame"] <= start < end <= s["end_frame_exclusive"] for s in source["shot_candidates"])
    gaps = [(pts[n + 1] - pts[n]) * tb for n in range(start, end - 1)]
    cadence = bool(gaps) and max(gaps) <= Fraction(1, 24) + tb
    frames = sample["media_metadata"]["frame_count"]
    for target in (65, 49):
        if sampled_continuity and one_shot and cadence and end - start >= target and available >= Fraction(target, 24):
            frames = target; break
    normalization = {**sample["normalization_configuration"], "frames": frames}
    validate_bucket(normalization["width"], normalization["height"], frames)
    return {"clip_id": sample["clip_id"], "original_interval": [start, end], "selected_interval": [start, end],
        "original_frame_count": sample["media_metadata"]["frame_count"], "new_frame_count": frames,
        "source_frame_count_available": end - start, "source_interval_seconds": str(available),
        "original_retained_seconds": str(Fraction(sample["media_metadata"]["frame_count"], 24)),
        "new_retained_seconds": str(Fraction(frames, 24)), "normalization": normalization,
        "continuity_evidence": {"single_technical_proposal": one_shot, "source_pts_cadence_safe": cadence,
            "agent_sampled_continuity": sampled_continuity,
            "semantic_continuity": "Agent sampled-frame proposal; human motion review pending"},
        "reason": ("Retain more real source frames inside the same proposed shot; no retime/freeze extension" if frames > 25
                   else "Keep actual short preview: insufficient safe single-shot duration/cadence for 49 or 65 frames"),
        "retime": False, "frozen_frame_padding": False}


def _caption(row):
    obs = row["observation"]
    text = obs.get("caption")
    return {"schema_version": 1, "text": text, "attributes": {}, "review_state": "pending",
        "human_review_status": "pending", "provenance": {"kind": "manual_visual_review" if text else "pending_review",
        "reviewer": obs["reviewer"], "actor_kind": "agent", "revision": fingerprint(obs),
        "evidence_refs": obs["evidence_refs"]}}


def review_guide(rows: list[dict], root: Path, package_digest: str) -> bytes:
    def uri(p): return html.escape(Path(p).resolve().as_uri(), quote=True)
    sections = []
    for r in rows:
        timing, temporal = r["source_timing"], r["temporal"]
        sections.append(f'<article><h2>#{r["rank"]} {html.escape(r["clip_id"])} — {html.escape(", ".join(r["aliases"]))}</h2>'
            f'<p>{html.escape(r["category"])} · AGENT_REVIEWED · HUMAN APPROVAL PENDING</p>'
            f'<video controls preload="none" src="{uri(r["output_path"])}"></video>'
            f'<p><a href="{uri(r["source_video_path"])}">Original source</a> · Source SHA-256: {r["source_sha256"]}</p>'
            f'<img loading="lazy" src="{uri(r["output_sheet"])}" alt="Exported clip representative frames">'
            f'<img loading="lazy" src="{uri(r["source_sheet"])}" alt="Original interval representative frames">'
            f'<p>{html.escape(r["observation"]["notes"])}</p>'
            f'<p>Source interval: {html.escape(timing["start_seconds"])} to {html.escape(timing["end_seconds_exclusive"])} seconds; '
            f'frames {temporal["selected_interval"][0]}–{temporal["selected_interval"][1]} (end exclusive). '
            f'Preview: {temporal["original_frame_count"]} → {temporal["new_frame_count"]} frames at 24 FPS '
            f'({html.escape(temporal["new_retained_seconds"])} seconds retained from that interval). '
            'Contain/pad, no crop or retiming. The preview retains the head of the source interval.</p>'
            f'<p>{html.escape(temporal["reason"])}</p>'
            f'<p>Quality concerns: {html.escape("; ".join(r["weaknesses"]) or "None identified in the sampled frames; full playback still needs review.")}</p>'
            f'<p>Watermark observation: {html.escape(r["observation"].get("watermark_observation", "UNKNOWN"))}</p>'
            f'<p>Caption proposal: {html.escape(r["caption"]["text"] or "MISSING — human input required")}</p>'
            f'<p>Caption state: {r["caption_status"]}; media SHA-256: {r["output_sha256"]}</p>'
            f'<p>Uncertainties: {html.escape("; ".join(r["uncertainties"]))}</p>'
            '<p>Decision: ACCEPT / REJECT / NEEDS_ADJUSTMENT. Record category/caption/time edits and quality concerns in the CSV or JSON.</p></article>')
    return ('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src file:; media-src file:; style-src \'unsafe-inline\'">'
        '<title>ReCut Beauty shortlist review</title><style>body{font:16px system-ui;max-width:1100px;margin:24px auto;padding:16px;background:#171a20;color:#eee}'
        'article{border-top:1px solid #666;padding:24px 0;overflow-wrap:anywhere}video{width:224px;height:400px}img{display:block;max-width:100%;margin:16px 0}a{color:#9ecbff}p{line-height:1.5}</style>'
        '<h1>Beauty shortlist — human review required</h1>'
        '<p>This offline guide makes no network calls. It does not save browser edits. Edit semantic-review.csv or decisions JSON, '
        'then run import-clip-decisions with your human reviewer identity. Blank decisions remain pending. '
        'Agent captions and semantic labels are proposals; inspect playback for full motion and continuity.</p>'
        f'<p><a href="{uri(root / "semantic-review.csv")}">Editable review CSV</a> · '
        f'<a href="{uri(root / "review-decisions-schema.json")}">Versioned JSON decision contract</a> · '
        f'<a href="{uri(root / "review-results.json")}">Full evidence and review records</a></p>'
        f'<p>Review package: {package_digest}</p>' + ''.join(sections) + '</html>').encode()


def run_review(snapshot_file: Path, corpus_root: Path, root: Path, font: Path, *,
               observations_file: Path | None = None, maximum: int = 30, per_source: int = 3,
               limits: Limits = Limits()) -> dict:
    result = audit_candidates(snapshot_file, corpus_root, root, font, limits)
    root = root.resolve(strict=True)
    if observations_file is None:
        return {"status": "audit_only", "audited": len(result["audit"]["clips"]),
                "cache_hits": result["cache_hits"], "failures": result["failures"]}
    observations = _read_json(observations_file)
    if observations.get("source_snapshot_digest") != result["audit"]["source_snapshot_digest"]:
        raise ValueError("observations refer to a different source snapshot")
    ranked = rank_candidates(result["audit"]["clips"], observations.get("clips", {}), observations.get("weights"))
    shortlist = select_shortlist(ranked, maximum, per_source)
    if not shortlist:
        raise ValueError("no evidence-supported shortlist; retain audit and provide observations")
    original = validate_snapshot(snapshot_file, limits, allow_candidates=True)
    samples = {r["clip_id"]: r for r in original["samples"]}
    old_selection = _read_json(corpus_root / "training-selection.json")
    plans, clips = [], []
    identity = fingerprint([VERSION, result["audit"]["source_snapshot_digest"], observations, maximum, per_source])
    dataset_version = "beauty-quality-shortlist-" + identity[:16]
    for row in shortlist:
        sample = samples[row["clip_id"]]
        plan = temporal_plan(sample, result["sources"][row["source_sha256"]],
                             sampled_continuity=row["observation"].get("continuity") == "SAMPLED_CONSISTENT")
        plans.append(plan)
        caption = _caption(row)
        clips.append({"source_sha256": row["source_sha256"], "start_frame": sample["start_frame"],
            "end_frame_exclusive": sample["end_frame_exclusive"], "normalization": plan["normalization"],
            "review_state": "candidate", "caption": caption, "selection_reason": row["selection_rationale"],
            "quality_review": {"state": "AGENT_REVIEWED", "exclude_from_training": True},
            "curation": {"category": row["category"], "semantic_status": "AGENT_REVIEWED",
                         "selection_status": "SHORTLISTED", "source_snapshot_digest": original["snapshot_digest"],
                         "evidence": row["observation"]["evidence_refs"]}})
    selection = {**old_selection, "dataset_version": dataset_version, "clips": clips,
                 "split_by_source": {r["source_sha256"]: r["split"] for r in original["samples"]},
                 "shot_policy": "single_proposal_interval"}
    selection_file = root / "shortlist-selection.json"
    _immutable(selection_file, selection)
    preparation = prepare_training(selection_file, root / "media-cache", root / dataset_version,
        candidate_only=True, limits=limits, read_caches=(corpus_root / "media-cache",))
    if preparation["failures"]:
        result["failures"].extend(preparation["failures"])
    exported = validate_snapshot(Path(preparation["snapshot"]), limits, allow_candidates=True) if preparation["snapshot"] else None
    by_id = {r["clip_id"]: r for r in (exported or {}).get("samples", [])}
    final, exported_evidence_hits = [], 0
    tools = discover_tools()
    for row, plan in zip(shortlist, plans):
        sample = by_id.get(row["clip_id"])
        if sample is None:
            continue
        path = str(Path(preparation["snapshot"]).parent / sample["normalized_video_path"])
        probe = probe_video(Path(path), tools, limits)
        if asdict(probe.metadata) != sample["media_metadata"]:
            raise ValueError("exported shortlist metadata mismatch")
        evidence, hit = _frames(Path(path), probe, _picks(0, probe.metadata.frame_count), root, tools, limits)
        exported_evidence_hits += hit
        output_sheet = _sheet(evidence, probe, f"selected-c{row['index']:02d}", root, tools, font, limits)
        plan.update(output_path=path, output_sha256=sample["normalized_sha256"], transform=sample["transform"])
        final.append({**row, "temporal": plan, "caption": sample["caption"], "caption_status":
            "AGENT_PROPOSED" if sample["caption"]["text"] else "MISSING", "output_path": path,
            "output_sha256": sample["normalized_sha256"], "output_frames": evidence, "output_sheet": output_sheet,
            "review_status": "NEEDS_REVIEW", "training_ready": False})
    body = {"schema_version": 1, "processing_version": VERSION, "source_snapshot_digest": original["snapshot_digest"],
            "candidate_snapshot": preparation["snapshot"], "candidate_snapshot_digest": (exported or {}).get("snapshot_digest"),
            "human_approved_clips": 0, "training_ready_clips": 0, "clips": final}
    package = {**body, "review_digest": fingerprint(body)}
    with _output_lock(root):
        for name, data in (("ranking-results.json", {"policy": {"weights": observations.get("weights", WEIGHTS),
            "unknown": "No positive points; explicit UNKNOWN preserved", "source_cap": per_source,
            "maximum": maximum, "diversity": "Source cap; no semantic quotas; deterministic clip-ID ties"}, "clips": ranked}),
            ("shortlist.json", {"clips": final}), ("temporal-adjustments.json", {"clips": plans}),
            ("caption-proposals.json", {"clips": [{"clip_id": r["clip_id"], "status": r["caption_status"], "caption": r["caption"]} for r in final]}),
            ("review-results.json", package), ("review-decisions-schema.json", decision_schema())):
            _immutable(root / name, data)
        guide = review_guide(final, root, package["review_digest"])
        _immutable(root / "review-guide-v2.html", guide)
        if not (root / "review-guide.html").exists():
            _immutable(root / "review-guide.html", guide)
        stream = io.StringIO(newline="")
        fields = list(decision_schema()["properties"]["decisions"]["items"]["properties"])
        writer = csv.DictWriter(stream, fieldnames=fields); writer.writeheader()
        for row in final:
            writer.writerow({"clip_id": row["clip_id"], "source_snapshot_digest": original["snapshot_digest"],
                "review_package_digest": package["review_digest"], "category": row["category"],
                "caption": row["caption"]["text"] or "", "start_seconds": row["source_timing"]["start_seconds"],
                "end_seconds": row["source_timing"]["end_seconds_exclusive"]})
        _immutable(root / "semantic-review.csv", stream.getvalue().encode("utf-8"))
    report = {"status": "partial" if result["failures"] else "passed", "audited": len(ranked), "shortlisted": len(final),
        "longer_clips": sum(p["new_frame_count"] > p["original_frame_count"] for p in plans if p.get("output_path")),
        "caption_proposals": sum(r["caption_status"] == "AGENT_PROPOSED" for r in final),
        "cache_hits": result["cache_hits"] + preparation["reused_sources"] + preparation["reused_clips"] + exported_evidence_hits,
        "cache_hit_components": {"audit": result["cache_hits"], "normalization_sources": preparation["reused_sources"],
                                 "normalizations": preparation["reused_clips"], "exported_evidence": exported_evidence_hits},
        "failures": result["failures"], "snapshot": preparation["snapshot"], "review_digest": package["review_digest"]}
    _write(root / "last-run.json", report)
    return report


def decision_schema():
    # Dataset-local decision contract; does not modify any generation contract.
    properties = {k: {"type": "string"} for k in ("clip_id", "source_snapshot_digest", "review_package_digest",
        "reviewer", "reviewer_kind", "decided_at", "revision_id", "decision", "category", "caption",
        "caption_status", "start_seconds", "end_seconds", "quality_concerns", "notes")}
    properties["decision"]["enum"] = ["ACCEPT", "REJECT", "NEEDS_ADJUSTMENT"]
    properties["category"]["enum"] = list(CATEGORIES)
    properties["reviewer_kind"]["const"] = "human"
    properties["caption_status"]["enum"] = ["MISSING", "AGENT_PROPOSED", "HUMAN_REVIEWED", "HUMAN_APPROVED"]
    item = {
        "type": "object", "additionalProperties": False, "properties": properties,
        "required": ["clip_id", "source_snapshot_digest", "review_package_digest", "reviewer", "reviewer_kind",
                     "decided_at", "revision_id", "decision", "category", "caption_status", "start_seconds", "end_seconds"]}
    return {"$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object", "additionalProperties": False,
            "required": ["schema_version", "decisions"], "properties": {"schema_version": {"const": 1},
            "decisions": {"type": "array", "items": item}}}


def import_decisions(package_file: Path, decisions_file: Path, output_file: Path, *, human_reviewer: str) -> dict:
    """Explicit operator-attributed import; pending rows never become approval.

    This records an operator assertion, not authentication. Agent observations are
    a different contract and cannot be imported as human decisions.
    """
    package = _read_json(package_file)
    body = {k: v for k, v in package.items() if k != "review_digest"}
    if package.get("review_digest") != fingerprint(body):
        raise ValueError("review package integrity mismatch")
    if not isinstance(human_reviewer, str) or not human_reviewer.strip() or human_reviewer.casefold() in {"agent", "codex", "assistant"}:
        raise ValueError("explicit human reviewer attribution required")
    if decisions_file.suffix.lower() == ".csv":
        if decisions_file.stat().st_size > 4 * 1024**2:
            raise ValueError("decision CSV exceeds bound")
        with decisions_file.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream)
            if not reader.fieldnames or len(reader.fieldnames) != len(set(reader.fieldnames)):
                raise ValueError("missing or duplicate CSV fields")
            decisions = list(reader)
    else:
        document = _read_json(decisions_file)
        if document.get("schema_version") != 1 or set(document) != {"schema_version", "decisions"}:
            raise ValueError("versioned decision document required")
        decisions = document["decisions"]
    if not isinstance(decisions, list):
        raise ValueError("decisions must be versioned JSON decisions or CSV rows")
    indexed = {r["clip_id"]: r for r in package["clips"]}
    validated, revisions = {}, set()
    schema = decision_schema()["properties"]["decisions"]["items"]
    for d in decisions:
        if not isinstance(d, dict) or set(d) - set(schema["properties"]):
            raise ValueError("invalid decision fields")
        if any(not isinstance(v, str) for v in d.values()):
            raise ValueError("decision fields must be text")
        if d.get("clip_id") not in indexed:
            raise ValueError("unknown clip ID")
        if (d.get("source_snapshot_digest") != package["source_snapshot_digest"]
                or d.get("review_package_digest") != package["review_digest"]):
            raise ValueError("invalid snapshot or review package reference")
        if not d.get("decision"):
            if any(d.get(k) for k in ("reviewer", "reviewer_kind", "decided_at", "revision_id", "caption_status")):
                raise ValueError("incomplete attributed decision")
            continue
        if any(not isinstance(d.get(k), str) or not d[k].strip() for k in schema["required"]):
            raise ValueError("missing required decision fields")
        clip_id = d["clip_id"]
        if clip_id not in indexed:
            raise ValueError("unknown clip ID")
        if (d["source_snapshot_digest"] != package["source_snapshot_digest"]
                or d["review_package_digest"] != package["review_digest"]):
            raise ValueError("invalid snapshot or review package reference")
        if d["reviewer_kind"] != "human" or d["reviewer"] != human_reviewer:
            raise ValueError("agent recommendations are not human approval")
        try:
            stamp = datetime.fromisoformat(d["decided_at"].replace("Z", "+00:00"))
            if stamp.utcoffset() is None: raise ValueError("timezone required")
            start, end = Fraction(d["start_seconds"]), Fraction(d["end_seconds"])
        except (ValueError, TypeError, ZeroDivisionError) as error:
            raise ValueError("invalid decision timestamp/interval") from error
        row = indexed[clip_id]
        m = row["original_metadata"]
        if not 0 <= start < end <= m["duration_ticks"] * Fraction(m["time_base"]):
            raise ValueError("invalid source interval")
        for field in ("decision", "category", "caption_status"):
            if d[field] not in schema["properties"][field]["enum"]:
                raise ValueError("invalid decision category/status")
        if d["decision"] == "ACCEPT":
            if (d["caption_status"] != "HUMAN_APPROVED" or not d.get("caption", "").strip()
                    or d["category"] in {"END_CARD_OR_CTA", "IRRELEVANT_OR_REJECTED"}):
                raise ValueError("acceptance requires approved caption and valid Beauty category")
            timing = row["source_timing"]
            if start != Fraction(timing["start_seconds"]) or end != Fraction(timing["end_seconds_exclusive"]):
                raise ValueError("edited intervals require NEEDS_ADJUSTMENT and new validated media")
        if clip_id in validated:
            if validated[clip_id] != d: raise ValueError("conflicting duplicate decisions")
            continue
        if d["revision_id"] in revisions:
            raise ValueError("revision identity reused across decisions")
        validated[clip_id] = d; revisions.add(d["revision_id"])
    rows = []
    for clip_id, row in sorted(indexed.items()):
        decision = validated.get(clip_id)
        state = {"ACCEPT": "HUMAN_APPROVED", "REJECT": "REJECTED", "NEEDS_ADJUSTMENT": "NEEDS_REVIEW"}.get(
            (decision or {}).get("decision"), "NEEDS_REVIEW")
        rows.append({"clip_id": clip_id, "review_status": state, "decision": decision,
                     "previous_caption": row["caption"], "training_ready": False})
    result = {"schema_version": 1, "source_review_digest": package["review_digest"],
        "source_snapshot_digest": package["source_snapshot_digest"], "decisions_digest": fingerprint(decisions),
        "human_reviewer_assertion": human_reviewer, "human_approved_clips": sum(r["review_status"] == "HUMAN_APPROVED" for r in rows),
        "training_ready_clips": 0, "publication_note": "Decision evidence only; training publication requires existing media/rights/caption gates",
        "clips": rows}
    result["review_digest"] = fingerprint(result)
    proposed = output_file.resolve()
    if proposed in {package_file.resolve(), decisions_file.resolve()}:
        raise ValueError("decision output overlaps input")
    protected = [Path(r["source_video_path"]).resolve().parent for r in package["clips"] if r.get("source_video_path")]
    if package.get("candidate_snapshot"):
        protected.append(Path(package["candidate_snapshot"]).resolve().parent)
    if any(proposed.parent.is_relative_to(p) or p.is_relative_to(proposed.parent) for p in protected):
        raise ValueError("decision output overlaps source media or immutable snapshot directory")
    target = _prepare_root(output_file.parent, [package_file, decisions_file]) / output_file.name
    with _output_lock(target.parent):
        _immutable(target, result)
    return result
