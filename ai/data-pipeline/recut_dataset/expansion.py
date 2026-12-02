"""Hash-bound visual acceptance and temporal preparation for review candidates."""

from bisect import bisect_left
from collections import Counter, defaultdict
from dataclasses import asdict
from fractions import Fraction
from pathlib import Path

from .acquisition import _read_json
from .curation import CATEGORIES
from .ltx import validate_bucket
from .media import Limits, MediaError, Probe, discover_tools, probe_video, temporal_signal
from .quality_review import _frames, _immutable, _picks, _sheet, _write
from .records import VideoMetadata, fingerprint, is_link, resolve_source_path
from .training import (_assign_splits, _certificate, _hashed, _normalized,
                       _publish_certificate, validate_caption, validate_snapshot)
from .workflow import _output_dir, _output_lock

VERSION = "temporal-expansion-1"
BUCKETS = (241, 193, 145, 121, 97, 73, 65, 49, 41, 25)
TARGETS = {"A": .20, "B": .65, "C": .15}
FEATURES = {
    "camera_angle": "EYE_LEVEL LOW_ANGLE HIGH_ANGLE TOP_DOWN DUTCH_ANGLE",
    "shot_scale": "EXTREME_MACRO MACRO CLOSE_UP MEDIUM WIDE",
    "camera_motion": "STATIC PUSH_IN PULL_OUT PAN TILT ORBIT TRACKING COMPLEX",
    "product_motion": "STATIC ROTATION TRANSLATION REVEAL HAND_INTERACTION",
    "liquid_motion": "DRIPPING POURING FLOWING SPLASHING SPREADING NONE",
    "lighting": "SOFT_LIGHT HARD_LIGHT BACKLIGHT RIM_LIGHT SPECULAR_HIGHLIGHTS DIFFUSE_LIGHT",
    "composition": "CENTERED SYMMETRICAL MINIMAL NEGATIVE_SPACE RULE_OF_THIRDS",
    "temporal_structure": "SINGLE_SHOT MULTI_SHOT_SEQUENCE COMPLETE_ACTION PARTIAL_ACTION",
}


def tier_for(frames: int) -> str:
    """Assign 65-frame and other 49–72 frame bridges to Tier A."""
    validate_bucket(448, 800, frames)
    return "C" if frames >= 145 else "B" if frames >= 73 else "A"


def register_visual_acceptance(snapshot_path: Path, review_path: Path, expected_sha256: str,
                               expected_count: int, authority: Path, quote: str,
                               reviewer: str, limits: Limits = Limits()) -> dict:
    """Record a batch decision independently of per-clip caption approval."""
    if not reviewer.strip() or not quote.strip() or quote not in authority.read_text(encoding="utf-8-sig"):
        raise ValueError("attributed acceptance quote must appear in the supplied authority")
    if _hashed(snapshot_path, limits.max_file_bytes) != expected_sha256:
        raise ValueError("accepted snapshot file hash mismatch")
    snapshot = validate_snapshot(snapshot_path, limits, allow_candidates=True)
    review = _read_json(review_path)
    body = {k: v for k, v in review.items() if k != "review_digest"}
    rows = {r["clip_id"]: r for r in review["clips"]}
    if (review["review_digest"] != fingerprint(body)
            or review["candidate_snapshot_digest"] != snapshot["snapshot_digest"]
            or len(rows) != len(review["clips"])
            or len(rows) != expected_count
            or set(rows) != {r["clip_id"] for r in snapshot["samples"]}):
        raise ValueError("review package does not bind the exact accepted shortlist")
    clips = []
    for sample in snapshot["samples"]:
        row = rows[sample["clip_id"]]
        if row["output_sha256"] != sample["normalized_sha256"] or row["caption"] != sample["caption"]:
            raise ValueError("review package media or caption differs from snapshot")
        clips.append({"clip_id": sample["clip_id"], "media_sha256": sample["normalized_sha256"],
                      "visual_quality": "HUMAN_ACCEPTED",
                      "semantic_status": sample["curation"]["semantic_status"],
                      "caption_status": row["caption_status"], "technical_media_validity": "HASH_VALIDATED",
                      "training_ready": False,
                      "watermark_observation": row["observation"].get("watermark_observation", "UNKNOWN")})
    decision = {"schema_version": 1, "decision": "VISUAL_QUALITY_ACCEPTED", "reviewer": reviewer,
                "actor_kind": "human_user", "quote": quote, "authority": str(authority.resolve()),
                "authority_sha256": _hashed(authority, limits.max_file_bytes),
                "snapshot_sha256": expected_sha256, "snapshot_digest": snapshot["snapshot_digest"],
                "review_digest": review["review_digest"], "clips": clips}
    return {**decision, "revision_id": fingerprint(decision)}


def source_interval(source: dict, start: int, end: int) -> tuple[Fraction, Fraction]:
    pts, metadata = source["timestamps"], source["metadata"]
    if type(start) is not int or type(end) is not int or not 0 <= start < end <= len(pts):
        raise ValueError("invalid source ordinal interval")
    first = metadata["first_pts"]
    time_base = Fraction(metadata["time_base"])
    stop = pts[end] if end < len(pts) else first + metadata["duration_ticks"]
    return (pts[start] - first) * time_base, (stop - first) * time_base


def fit_bucket(source: dict, start: int, end: int, frames: int) -> int | None:
    """Fit a half-open interval with an actual source frame at every output tick.

    The existing FFmpeg fps filter rounds near. For nonnegative relative PTS,
    half-up rounding reproduces that mapping, allowing drop-only CFR conversion.
    """
    lower, upper = source_interval(source, start, end)
    if upper - lower < Fraction(frames, 24):
        return None
    pts = source["timestamps"]
    time_base = Fraction(source["metadata"]["time_base"])
    stop = bisect_left(pts, pts[start] + Fraction(frames, 24) / time_base, start + 1, end)
    ticks = {int((pts[n] - pts[start]) * time_base * 24 + Fraction(1, 2))
             for n in range(start, stop)}
    return stop if all(n in ticks for n in range(frames)) else None


def features_for(values: dict, refs: list[dict], *, reviewer: str) -> dict:
    if set(values) - set(FEATURES):
        raise ValueError("unknown feature dimension")
    result = {}
    for name, labels in FEATURES.items():
        observed = values.get(name, ["UNKNOWN"])
        if (not isinstance(observed, list) or not observed
                or set(observed) - (set(labels.split()) | {"UNKNOWN"})
                or len(set(observed)) != len(observed)
                or ("UNKNOWN" in observed and len(observed) != 1)):
            raise ValueError(f"invalid labels for {name}")
        if observed != ["UNKNOWN"] and (not refs or not reviewer.strip()):
            raise ValueError("feature observations require attributed evidence")
        result[name] = {"labels": observed, "status": "UNKNOWN" if observed == ["UNKNOWN"] else "AGENT_PROPOSED",
                        "evidence": refs if observed != ["UNKNOWN"] else [], "reviewer": reviewer}
    return result


def _review_root(root: Path, corpus: Path, snapshot_path: Path) -> tuple[Path, dict]:
    groups = {g["source_sha256"]: g for g in _read_json(corpus / "corpus-inventory.json")["videos"]
              if g["role"] == "priority"}
    absolute = root.absolute()
    if any(is_link(p) for p in (absolute, *absolute.parents)) or ".recut-data" in {p.casefold() for p in absolute.parts}:
        raise ValueError("unsafe temporal output")
    root = absolute.resolve()
    protected = [corpus.resolve(), snapshot_path.resolve().parent.parent,
                 *(Path(a["original_path"]).resolve().parent for g in groups.values() for a in g["aliases"])]
    if any(root.is_relative_to(p) or p.is_relative_to(root) for p in protected):
        raise ValueError("temporal output overlaps source or previous evidence")
    root.mkdir(parents=True, exist_ok=True)
    return root, groups


def analyze_sources(corpus: Path, groups: dict, root: Path, font: Path, limits: Limits) -> tuple[dict, list, list, Counter]:
    """Recheck source bytes, measure cut/change signals and sample longer shot intervals."""
    tools = discover_tools()
    sources, candidates, failures = {}, [], []
    counts = Counter()
    for directory in ("evidence", "frames", "sheets", "staging"):
        _output_dir(root / directory)
    for digest, group in sorted(groups.items()):
        source_id = group["aliases"][0]["provenance"]["source_id"]
        try:
            path = Path(group["aliases"][0]["original_path"])
            if _hashed(path, limits.max_file_bytes) != digest:
                raise ValueError("source hash mismatch")
            prior = _read_json(corpus / "media-cache" / "sources" / (digest + ".json"))
            source = prior["body"]
            if (prior["digest"] != fingerprint(source) or source["content_sha256"] != digest
                    or source["metadata"] != group["metadata"]):
                raise ValueError("invalid prior source certificate")
            probe = Probe(VideoMetadata(**source["metadata"]), tuple(source["timestamps"]))
            key = fingerprint([VERSION, digest, prior["digest"], tools.versions, asdict(limits)])
            certificate = root / "evidence" / (key + "-cuts.json")
            signal = _certificate(certificate, key)
            counts["hits" if signal is not None else "misses"] += 1
            if signal is None:
                rows = temporal_signal(path, probe, tools, limits)
                cuts = {r["frame_ordinal"] for r in source["boundaries"]}
                cuts.update(r.frame_ordinal for r in rows if r.scene_score >= 8 and r.frame_ordinal > 0)
                signal = {"cuts": sorted(cuts), "max_scene_score": max(r.scene_score for r in rows),
                          "mean_frame_difference": sum(r.frame_difference for r in rows) / len(rows),
                          "source_sha256": digest, "scope": "Technical scene/change evidence only"}
                _publish_certificate(certificate, key, signal)
            edges = [0, *signal["cuts"], len(probe.timestamps)]
            intervals = []
            for start, end in zip(edges, edges[1:]):
                lo, hi = source_interval(source, start, end)
                # Agent review concentrates on motion and extended tiers. Short material is retained from the shortlist.
                if hi - lo >= Fraction(73, 24):
                    intervals.append((start, end))
            picks = sorted({n for interval in intervals for n in _picks(*interval)})
            evidence = {}
            for offset in range(0, len(picks), 64):
                frames, hit = _frames(path, probe, tuple(picks[offset:offset + 64]), root, tools, limits)
                counts["hits" if hit else "misses"] += 1
                evidence.update({f["ordinal"]: f for f in frames})
            for start, end in intervals:
                label = f"{source_id}-{start}-{end}"
                frames = [evidence[n] for n in _picks(start, end)]
                sheet = _sheet(frames, probe, label, root, tools, font, limits)
                lo, hi = source_interval(source, start, end)
                candidates.append({"candidate_id": label, "source_id": source_id, "source_sha256": digest,
                    "shot_start": start, "shot_end": end, "start_seconds": str(lo), "end_seconds": str(hi),
                    "proposed_frames": next((n for n in BUCKETS if n >= 73 and fit_bucket(source, start, end, n)), None),
                    "source_frames": frames, "sheet": sheet})
            sources[digest] = {**source, "original_path": str(path.resolve()), "source_id": source_id,
                               "analysis": signal, "source_records": [a["provenance"] for a in group["aliases"]]}
        except (OSError, ValueError, KeyError, TypeError, MediaError) as error:
            failures.append({"source_id": source_id, "stage": "source_analysis", "error": str(error)})
    return sources, sorted(candidates, key=lambda r: r["candidate_id"]), failures, counts


def add_overlaps(samples: list[dict]) -> list[dict]:
    by_source = defaultdict(list)
    for row in samples:
        row["overlap_group"] = None
        by_source[row["source_sha256"]].append(row)
    groups = []
    for digest, rows in sorted(by_source.items()):
        rows.sort(key=lambda r: (Fraction(r["retained_start_seconds"]), r["clip_id"]))
        components, connected, end = [], [], Fraction(0)
        for row in rows:
            start = Fraction(row["retained_start_seconds"])
            if connected and start >= end:
                components.append(connected)
                connected = []
            end = max(end, Fraction(row["retained_end_seconds"])) if connected else Fraction(row["retained_end_seconds"])
            connected.append(row)
        components.append(connected)
        for component in components:
            if len(component) < 2:
                continue
            ids = sorted(r["clip_id"] for r in component)
            group = "overlap-" + fingerprint([digest, ids])
            pairs = []
            for i, left in enumerate(component):
                left["overlap_group"] = group
                for right in component[i + 1:]:
                    start = max(Fraction(r["retained_start_seconds"]) for r in (left, right))
                    stop = min(Fraction(r["retained_end_seconds"]) for r in (left, right))
                    if start < stop:
                        pairs.append({"clips": [left["clip_id"], right["clip_id"]],
                                      "shared_seconds": str(stop - start), "start": str(start), "end": str(stop)})
            groups.append({"group_id": group, "source_sha256": digest, "clips": ids, "pairs": pairs})
    return groups


def expansion_clip_id(normalized: dict, previous: dict | None) -> str:
    """Keep the original interval ID unless this is a materially longer export of it."""
    if previous is None:
        return normalized["clip_id"]
    added_frames = normalized["media_metadata"]["frame_count"] - previous["media_metadata"]["frame_count"]
    if added_frames < 24:
        raise ValueError("same source interval adds less than one second of footage")
    return "clip-" + fingerprint([normalized["clip_id"], normalized["processing_key"]])


def balance_report(samples: list[dict], candidates: list[dict], targets: dict) -> dict:
    if (set(targets) != set(TARGETS) or any(type(v) not in (int, float) or not 0 <= v <= 1 for v in targets.values())
            or abs(sum(targets.values()) - 1) > 1e-9):
        raise ValueError("tier targets must be nonnegative and sum to one")
    tiers = {}
    for tier in TARGETS:
        rows = [r for r in samples if r["temporal_tier"] == tier]
        share = len(rows) / len(samples) if samples else 0
        tiers[tier] = {"candidate": sum(c.get("proposed_frames") is not None and
                                       tier_for(c["proposed_frames"]) == tier for c in candidates)
                                       + sum(r["visual_quality"] == "HUMAN_ACCEPTED" for r in rows),
                       "normalized": len(rows), "accepted": sum(r["visual_quality"] == "HUMAN_ACCEPTED" for r in rows),
                       "training_ready": 0, "duration": str(sum((Fraction(r["actual_duration"]) for r in rows), Fraction(0))),
                       "distinct_sources": len({r["source_sha256"] for r in rows}),
                       "actual_share": share, "target_share": targets[tier], "shortage_share": max(0, targets[tier] - share)}
    coverage = {name: dict(Counter(label for r in samples for label in r["features"][name]["labels"]))
                for name in FEATURES}
    coverage["semantic_role"] = dict(Counter(r["semantic_role"] for r in samples))
    return {"tiers": tiers, "feature_observations": coverage, "human_verified_feature_labels": 0,
            "training_selection_count": 0, "verified_semantic_labels": 0}


def validate_expansion(document: dict, acceptance: dict, limits: Limits = Limits()) -> None:
    """Validate a reference-only publication without invoking the trainer gate."""
    body = {k: v for k, v in document.items() if k != "snapshot_digest"}
    if (document["snapshot_digest"] != fingerprint(body)
            or document["visual_acceptance_revision"] != acceptance["revision_id"]
            or document["parent_snapshot_sha256"] != acceptance["snapshot_sha256"]
            or document["publication_mode"] != "temporal_review_candidates"):
        raise ValueError("expansion snapshot or acceptance binding mismatch")
    accepted = {r["clip_id"]: r["media_sha256"] for r in acceptance["clips"]}
    observed = {}
    ids, media_hashes = set(), set()
    groups = {}
    for row in document["samples"]:
        clip_id, digest = row["clip_id"], row["normalized_sha256"]
        if clip_id in ids or digest in media_hashes:
            raise ValueError("duplicate clip or normalized media in expansion")
        ids.add(clip_id)
        media_hashes.add(digest)
        if row["training_ready"] is not False or row["split"] not in {"train", "validation"}:
            raise ValueError("review candidates require isolated preview splits and training lock")
        for key in (row["source_group"], row["source_sha256"]):
            if groups.setdefault(key, row["split"]) != row["split"]:
                raise ValueError("source split leakage")
        metadata = row["media_metadata"]
        frames = metadata["frame_count"]
        if (tier_for(frames) != row["temporal_tier"] or Fraction(row["actual_duration"]) != Fraction(frames, 24)
                or Fraction(metadata["average_frame_rate"]) != 24
                or _hashed(Path(row["normalized_video_path"]), limits.max_file_bytes) != digest):
            raise ValueError("published tier, duration or media digest mismatch")
        if row["visual_quality"] == "HUMAN_ACCEPTED":
            observed[clip_id] = digest
    if accepted != observed:
        raise ValueError("published visual acceptance scope differs from the decision")


def _sample(row: dict, source: dict, path: Path, *, category: str, caption: dict, features: dict,
            visual: str, quality: dict) -> dict:
    start, end = source_interval(source, row["start_frame"], row["end_frame_exclusive"])
    metadata = row["media_metadata"]
    frames = metadata["frame_count"]
    if Fraction(metadata["average_frame_rate"]) != 24:
        raise ValueError("temporal publication expects 24 FPS")
    validate_bucket(metadata["width"], metadata["height"], frames)
    duration = Fraction(frames, 24)
    validate_caption(caption, allow_pending=True)
    caption_status = ("MISSING" if caption["text"] is None else
                      "HUMAN_APPROVED" if caption["human_review_status"] == "approved" else
                      "HUMAN_REVIEWED" if caption["review_state"] == "verified" else "AGENT_PROPOSED")
    return {**row, "normalized_video_path": str(path), "source_video_id": "sha256:" + row["source_sha256"],
            "source_id": source["source_id"], "original_media_path": source["original_path"],
            "source_records": source["source_records"], "start_seconds": str(start), "end_seconds": str(end),
            "retained_start_seconds": str(start), "retained_end_seconds": str(start + duration),
            "actual_duration": str(duration), "temporal_tier": tier_for(frames),
            "short_motion_bridge": frames == 65, "semantic_role": category, "features": features,
            "caption": caption, "caption_status": caption_status, "visual_quality": visual, "quality_observations": quality,
            "semantic_status": "NEEDS_REVIEW", "technical_media_validity": "PASSED", "training_ready": False}


def run_expansion(config_path: Path, output: Path, *, limits: Limits = Limits()) -> dict:
    config = _read_json(config_path)
    if config.get("schema_version") != 1:
        raise ValueError("versioned expansion configuration required")
    corpus, snapshot_path, review_path, authority, font = (Path(config[k]).resolve(strict=True)
        for k in ("corpus_root", "snapshot", "review_package", "authority", "font"))
    acceptance = register_visual_acceptance(snapshot_path, review_path, config["snapshot_sha256"],
        config["accepted_count"], authority, config["acceptance_quote"], config["reviewer"], limits)
    snapshot = validate_snapshot(snapshot_path, limits, allow_candidates=True)
    output, groups = _review_root(output, corpus, snapshot_path)
    with _output_lock(output):
        _immutable(output / "visual-acceptance.json", acceptance)
        sources, candidates, failures, cache = analyze_sources(corpus, groups, output, font, limits)
        _write(output / "source-analysis.json", {"sources": [
            {k: s[k] for k in ("content_sha256", "source_id", "original_path", "analysis", "metadata")}
            for s in sources.values()], "candidates": candidates, "failures": failures})
        if not config.get("observations"):
            return {"status": "analysis", "sources": len(sources), "candidates": len(candidates),
                    "accepted": len(acceptance["clips"]), "cache": dict(cache), "failures": failures}
        observations = _read_json(Path(config["observations"]))
        if (observations.get("schema_version") != 1
                or observations.get("source_analysis_digest") != fingerprint(candidates)):
            raise ValueError("observations must bind the current technical candidates")
        accepted_review = {r["clip_id"]: r for r in _read_json(review_path)["clips"]}
        samples, exact_duplicates = [], []
        for row in snapshot["samples"]:
            review = accepted_review[row["clip_id"]]
            source = sources[row["source_sha256"]]
            features = features_for(observations.get("accepted_features", {}).get(row["clip_id"], {}),
                review["output_frames"], reviewer="Codex visual inspection")
            path = resolve_source_path(snapshot_path.parent, row["normalized_video_path"])
            samples.append(_sample(row, source, path, category=review["category"], caption=row["caption"],
                features=features, visual="HUMAN_ACCEPTED", quality=review["observation"]))
        cache_root = output / "media-cache"
        _output_dir(cache_root)
        for name in ("normalized", "staging"):
            _output_dir(cache_root / name)
        tools = discover_tools()
        indexed = {c["candidate_id"]: c for c in candidates}
        if set(observations["clips"]) - set(indexed):
            raise ValueError("observation references an unknown interval")
        media_hashes = {r["normalized_sha256"] for r in samples}
        prior_clips = {r["clip_id"]: r for r in samples}
        clip_ids = set(prior_clips)
        additions = Counter()
        for cid, obs in sorted(observations["clips"].items()):
            if obs["decision"] != "SELECT":
                continue
            c = indexed[cid]
            source = sources[c["source_sha256"]]
            try:
                if additions[c["source_sha256"]] >= 2:
                    raise ValueError("new selections exceed two per source; preserve diversity")
                if obs["category"] not in CATEGORIES[:-2] or not obs["notes"].strip() or not obs["caption"].strip():
                    raise ValueError("selected interval requires a Beauty role and attributed visual observations")
                start, frames = obs.get("start_frame", c["shot_start"]), obs["frames"]
                if frames not in BUCKETS or not c["shot_start"] <= start < c["shot_end"]:
                    raise ValueError("requested span must start within the sampled shot")
                stop = fit_bucket(source, start, c["shot_end"], frames)
                if stop is None:
                    raise ValueError("requested length requires artificial frame repetition or crosses a cut")
                structure = obs["features"].get("temporal_structure", [])
                if "SINGLE_SHOT" not in structure or "MULTI_SHOT_SEQUENCE" in structure:
                    raise ValueError("single-shot candidate publication requires corroborating visual continuity")
                features_for(obs["features"], c["source_frames"], reviewer="Codex visual inspection")
                profile = dict(snapshot["normalization"])
                if source["metadata"]["width"] > source["metadata"]["height"]:
                    profile.update(width=800, height=448)
                profile["frames"] = frames
                clip = {"start_frame": start, "end_frame_exclusive": stop}
                normalized, hit = _normalized(Path(source["original_path"]), source, clip, profile, cache_root,
                    tools, limits, (review_path.parent / "media-cache", corpus / "media-cache"))
                cache["hits" if hit else "misses"] += 1
                if normalized["normalized_sha256"] in media_hashes:
                    exact_duplicates.append({"candidate_id": cid, "clip_id": normalized["clip_id"]})
                    continue
                original_id = normalized["clip_id"]
                try:
                    export_id = expansion_clip_id(normalized, prior_clips.get(original_id))
                except ValueError as error:
                    exact_duplicates.append({"candidate_id": cid, "clip_id": original_id, "reason": str(error)})
                    continue
                if export_id in clip_ids:
                    exact_duplicates.append({"candidate_id": cid, "clip_id": export_id})
                    continue
                if export_id != original_id:
                    normalized = {**normalized, "clip_id": export_id, "source_interval_clip_id": original_id}
                media = cache_root / "normalized" / (normalized["normalized_sha256"] + ".mp4")
                probe = probe_video(media, tools, limits)
                evidence, hit = _frames(media, probe, _picks(0, frames), output, tools, limits)
                cache["hits" if hit else "misses"] += 1
                sheet = _sheet(evidence, probe, f"export-{cid}", output, tools, font, limits)
                features = features_for(obs["features"], evidence, reviewer="Codex visual inspection")
                caption = {"schema_version": 1, "text": obs["caption"], "attributes": {}, "review_state": "pending",
                    "human_review_status": "pending", "provenance": {"kind": "manual_visual_review", "actor_kind": "agent",
                    "reviewer": "Codex visual inspection", "evidence_refs": [sheet], "revision": fingerprint([obs, evidence])}}
                samples.append(_sample(normalized, source, media, category=obs["category"], caption=caption,
                    features=features, visual="NEEDS_REVIEW", quality={**obs, "scope": "Sampled source frames",
                    "source_sheet": c["sheet"], "export_sheet": sheet, "export_frames": evidence}))
                additions[c["source_sha256"]] += 1
                media_hashes.add(normalized["normalized_sha256"])
                clip_ids.add(normalized["clip_id"])
            except (OSError, ValueError, TypeError, KeyError, MediaError) as error:
                failures.append({"candidate_id": cid, "stage": "normalization", "error": str(error)})
        _assign_splits(samples, {r["source_sha256"]: r["split"] for r in snapshot["samples"]})
        overlap = add_overlaps(samples)
        samples.sort(key=lambda r: r["clip_id"])
        targets = config.get("targets", TARGETS)
        planned = [{**r, "proposed_frames": obs["frames"]}
                   if (obs := observations["clips"].get(r["candidate_id"], {})).get("decision") == "SELECT" else r
                   for r in candidates]
        balance = balance_report(samples, planned, targets)
        document = {"schema_version": 1, "processing_version": VERSION, "publication_mode": "temporal_review_candidates",
            "parent_snapshot_sha256": config["snapshot_sha256"], "visual_acceptance_revision": acceptance["revision_id"],
            "observations_digest": fingerprint(observations), "samples": samples,
            "overlap_groups": overlap, "excluded_exact_duplicates": exact_duplicates,
            "multishot_samples": [], "training_ready_count": 0}
        digest = fingerprint(document)
        destination = output / ("snapshot-" + digest[:16] + ".json")
        published = {**document, "snapshot_digest": digest}
        validate_expansion(published, acceptance, limits)
        _immutable(destination, published)
        _write(output / "balance-report.json", balance)
        _write(output / "sampling-policy.json", {"policy_status": "PROPOSED_NOT_EXECUTED", "strategy": "stratified_sampling",
            "temporal_tiers": targets, "balance_dimensions": ["semantic_role", "camera_angle", "camera_motion",
            "product_motion", "liquid_motion", "source_group"], "quality_gate_required": True,
            "source_group_isolation": True, "multishot_default_training": False})
        _write(output / "feature-gap-report.json", {
            "coverage": balance, "status": "PROPOSED",
            "targets": [
                {"feature": "3–5 second continuous dropper or skin-application action", "tier": "B",
                 "basis": f'{balance["tiers"]["B"]["normalized"]} normalized motion-tier candidates'},
                {"feature": "6–10 second continuous, clean product motion", "tier": "C",
                 "basis": f'{balance["tiers"]["C"]["normalized"]} normalized extended candidates'},
                {"feature": "Identifiable camera orbit, dolly or tracking around a stable bottle",
                 "basis": "No human-verified camera motion labels; prioritize footage where motion can be distinguished from product rotation"},
            ],
            "perceptual_deduplication": "UNKNOWN beyond exact hashes and reviewed group IDs"})
        report = {"status": "partial" if failures else "passed", "snapshot": str(destination), "snapshot_digest": digest,
            "sources": len(sources), "candidates": len(candidates), "accepted": len(acceptance["clips"]),
            "new_normalized": sum(additions.values()), "cache": dict(cache), "failures": failures}
        _write(output / "processing-results.json", report)
        return report
