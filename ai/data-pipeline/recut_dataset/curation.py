"""CPU corpus screening, explicit curation selections and evidence-based coverage.

No semantic classifier runs here. Labels require attributed review records; low
level signals only screen technical suitability. Candidate snapshots fail the
ordinary training-export validator until a separate review/training selection.
"""

from dataclasses import asdict
from fractions import Fraction
from pathlib import Path
import csv
import io
import re

from .acquisition import _read_json, _prepare_root
from .media import Limits, MediaError, Probe, _checked_trace, _run, discover_tools
from .records import canonical_json, fingerprint, read_manifest, resolve_source_path, is_link
from .training import (_certificate, _publish_certificate, _source_media, _hashed,
                       prepare_training, validate_caption, validate_snapshot)
from .workflow import _atomic_write, _output_dir, _output_lock, _visual_result_valid

VERSION = "curation-1"
CATEGORIES = ("PRODUCT_HERO", "SERUM_DROPPER", "LIQUID_TEXTURE", "PRODUCT_REVEAL",
              "SKIN_APPLICATION", "PRODUCT_DEMO", "PREMIUM_CINEMATIC_MOTION", "OTHER_BEAUTY",
              "END_CARD_OR_CTA", "IRRELEVANT_OR_REJECTED")


def _fraction(value):
    return Fraction(str(value))


def screen_video(path: Path, source: dict, tools, cache: Path, limits: Limits) -> tuple[dict, bool]:
    """Strict full decode with timestamp checks plus black/freeze interval evidence."""
    policy = {"black_min_seconds": "0.2", "pixel_threshold": "0.1",
              "freeze_min_seconds": "0.5", "freeze_noise": "-50dB"}
    key = fingerprint([VERSION, source["content_sha256"], source["metadata"], tools.versions, asdict(limits), policy])
    checkpoint = cache / "quality" / (key + ".json")
    cached = _certificate(checkpoint, key)
    if cached is not None:
        return cached, True
    metadata = source["metadata"]
    filters = ("showinfo@source=checksum=0,setpts=PTS-STARTPTS,"
               "blackdetect=d=0.2:pix_th=0.1,freezedetect=n=-50dB:d=0.5")
    command = [str(tools.ffmpeg), "-nostdin", "-nostats", "-loglevel", "level+info", "-xerror",
               "-protocol_whitelist", "file", "-copyts", "-noautorotate", "-threads", "1",
               "-f", "mov", "-max_pixels", str(limits.max_pixels), "-err_detect", "explode", "-i", str(path),
               "-filter_threads", "1", "-map", f"0:{metadata['video_stream_index']}", "-an", "-sn", "-dn",
               "-vf", filters, "-fps_mode", "passthrough", "-f", "null", "-"]
    _, log = _run(command, "decode", limits.timeout_seconds)
    from .records import VideoMetadata
    if (re.search(rb"\[(?:error|fatal|panic)\]", log)
            or not _checked_trace(log, b"source", tuple(source["timestamps"]), VideoMetadata(**metadata))):
        raise MediaError("decode", "CURATION_TIMELINE_MISMATCH", decode_validation="failed")
    duration = metadata["duration_ticks"] * Fraction(metadata["time_base"])
    black = [(Fraction(a.decode()), Fraction(b.decode())) for a, b in
             re.findall(rb"black_start:([0-9.]+) black_end:([0-9.]+)", log)]
    freeze, opened = [], None
    for kind, raw in re.findall(rb"lavfi\.freezedetect\.freeze_(start|end):\s*([0-9.]+)", log):
        value = Fraction(raw.decode())
        if kind == b"start":
            opened = value
        elif opened is not None:
            freeze.append((opened, value)); opened = None
    if opened is not None:
        freeze.append((opened, duration))
    body = {"source_sha256": source["content_sha256"], "full_decode": "passed",
            "frame_count_checked": metadata["frame_count"], "policy": policy,
            "black_intervals_seconds": [[str(a), str(b)] for a, b in black],
            "frozen_intervals_seconds": [[str(a), str(b)] for a, b in freeze],
            "watermark_detection": "NOT_AUTOMATED; requires visual evidence",
            "near_duplicate_assessment": "NOT_COMPUTED; exact hash grouping only",
            "interpretation": "Low change may be a valid static product hero; it is not an automatic rejection."}
    _publish_certificate(checkpoint, key, body)
    return body, False


def _overlap(start, end, intervals):
    return sum((max(Fraction(0), min(end, _fraction(b)) - max(start, _fraction(a)))
                for a, b in intervals), Fraction(0))


def build_candidates(source: dict, quality: dict, evidence: list[dict], *, minimum=Fraction(25, 24),
                     maximum=Fraction(6), min_short_edge=448) -> list[dict]:
    """Use actual frame boundaries; split long proposals into bounded windows."""
    if not 0 < minimum <= maximum <= 60:
        raise ValueError("invalid clip duration bounds")
    metadata, pts = source["metadata"], source["timestamps"]
    duration_end = metadata["first_pts"] + metadata["duration_ticks"]
    time_base = Fraction(metadata["time_base"])
    end_tick = lambda n: pts[n] if n < len(pts) else duration_end
    result = []
    for shot in source["shot_candidates"]:
        start, stop = shot["start_frame"], shot["end_frame_exclusive"]
        while start < stop:
            end = start + 1
            while end < stop and (end_tick(end + 1) - pts[start]) * time_base <= maximum:
                end += 1
            start_seconds = (pts[start] - metadata["first_pts"]) * time_base
            end_seconds = (end_tick(end) - metadata["first_pts"]) * time_base
            seconds = end_seconds - start_seconds
            flags = []
            if seconds < minimum:
                flags.append("TOO_SHORT_WITHOUT_FREEZE_PADDING")
            if min(metadata["width"], metadata["height"]) < min_short_edge:
                flags.append("BELOW_CONFIGURED_SOURCE_RESOLUTION")
            if _overlap(start_seconds, end_seconds, quality["black_intervals_seconds"]) > seconds / 4:
                flags.append("EXCESSIVE_DETECTED_BLACK_INTERVAL")
            frozen = _overlap(start_seconds, end_seconds, quality["frozen_intervals_seconds"])
            identity = {"source_sha256": source["content_sha256"], "start_frame": start, "end_frame_exclusive": end}
            refs = [ref for ref in evidence if start <= ref["frame_ordinal"] < end]
            result.append({"clip_id": "clip-" + fingerprint(identity), **identity,
                "source_video_id": "sha256:" + source["content_sha256"],
                "start_tick": pts[start] - metadata["first_pts"],
                "end_tick_exclusive": end_tick(end) - metadata["first_pts"], "time_base": metadata["time_base"],
                "start_seconds": str(start_seconds), "end_seconds_exclusive": str(end_seconds),
                "duration_seconds": str(seconds), "boundary_origin": source["shot_origin"],
                "technical_rejections": flags, "frozen_seconds": str(frozen),
                "evidence": refs, "category": None, "semantic_status": "NEEDS_REVIEW",
                "selection_status": "REJECTED" if flags else "CANDIDATE", "training_ready": False})
            start = end
    return result


def apply_selection(candidate: dict, selection: dict) -> dict:
    """Validate review provenance; agent hypotheses never become verified labels."""
    row = dict(candidate)
    category = selection.get("category")
    if category is not None and category not in CATEGORIES:
        raise ValueError("unknown Beauty taxonomy category")
    semantic = selection.get("semantic_status", "NEEDS_REVIEW")
    state = selection.get("selection_status", "CANDIDATE")
    if semantic not in {"NEEDS_REVIEW", "UNVERIFIED", "VERIFIED"} or state not in {"CANDIDATE", "REVIEWED_ACCEPTED", "REJECTED"}:
        raise ValueError("invalid semantic or selection status")
    provenance = selection.get("semantic_evidence", {})
    if category is not None and (not provenance.get("evidence_refs") or not provenance.get("reviewer")):
        raise ValueError("semantic hypotheses require attributed visual evidence")
    if semantic == "VERIFIED" and (not category or provenance.get("kind") != "human_review"
                                    or not provenance.get("reviewed_at")):
        raise ValueError("verified semantics require an attributed human review")
    if not selection.get("selection_reason"):
        raise ValueError("selection reason required")
    caption = selection.get("caption", {"schema_version": 1, "text": None, "attributes": {},
        "review_state": "pending", "human_review_status": "pending",
        "provenance": {"kind": "pending_review", "evidence_refs": []}})
    validate_caption(caption, allow_pending=True)
    if state == "REVIEWED_ACCEPTED" and (semantic != "VERIFIED" or caption["review_state"] != "verified"
                                         or caption["human_review_status"] != "approved"):
        raise ValueError("accepted clips require verified semantics and human-approved caption")
    if state != "REJECTED" and candidate["technical_rejections"]:
        raise ValueError("technically rejected clip cannot be silently accepted")
    if category in {"END_CARD_OR_CTA", "IRRELEVANT_OR_REJECTED"} and selection.get("normalize"):
        raise ValueError("end cards and irrelevant clips must not enter the normalized Beauty set")
    row.update(category=category, semantic_status=semantic, semantic_evidence=provenance,
               selection_status=state, selection_reason=selection["selection_reason"], caption=caption,
               normalize=bool(selection.get("normalize", False)), quality_review=selection.get("quality_review", {}))
    if row["normalize"] and state == "REJECTED":
        raise ValueError("rejected clips cannot be normalized")
    return row


def category_coverage(clips: list[dict]) -> dict:
    rows = []
    for category in (*CATEGORIES, "UNVERIFIED"):
        members = [c for c in clips if (c.get("category") or "UNVERIFIED") == category]
        accepted = [c for c in members if c["selection_status"] == "REVIEWED_ACCEPTED"]
        candidates = [c for c in members if c["selection_status"] == "CANDIDATE"]
        rows.append({"category": category, "source_videos": len({c["source_sha256"] for c in members}),
            "proposal_windows": len(members), "candidate_clips": len(candidates),
            "rejected_clips": sum(c["selection_status"] == "REJECTED" for c in members),
            "reviewed_accepted_clips": len(accepted),
            "semantically_verified_clips": sum(c["semantic_status"] == "VERIFIED" for c in members),
            "pending_semantic_review": sum(c["semantic_status"] != "VERIFIED" for c in members),
            "candidate_seconds": str(sum((_fraction(c["duration_seconds"]) for c in candidates), Fraction(0))),
            "accepted_seconds": str(sum((_fraction(c["duration_seconds"]) for c in accepted), Fraction(0))),
            "technical_rejections": sum(bool(c["technical_rejections"]) for c in members),
            "distinct_source_groups": sorted({c["source_sha256"] for c in members})})
    return {"schema_version": 1, "categories": rows,
            "counting_rule": "Each clip has at most one primary category. Pending agent hypotheses are not ground truth.",
            "near_duplicate_warning": "Perceptual near-duplicates and shared campaigns have not been measured."}


def acquisition_targets(coverage: dict) -> dict:
    priorities = [("SERUM_DROPPER", "Glass pipette movement and visible drops with a stable serum bottle", "premium serum pipette droplet product film", 6),
        ("PRODUCT_HERO", "Clean label-preserving product hero in several lighting setups", "cinematic serum product hero studio", 6),
        ("LIQUID_TEXTURE", "Real liquid/serum macros without text or intrusive overlays", "serum liquid macro texture commercial", 5),
        ("SKIN_APPLICATION", "Clear skincare application with natural anatomy and product continuity", "premium skincare application commercial", 5),
        ("PRODUCT_REVEAL", "Intentional camera reveals with controlled reflections and consistent packaging", "cinematic skincare product reveal camera movement", 5)]
    indexed = {r["category"]: r for r in coverage["categories"]}
    return {"schema_version": 1, "status": "PROPOSED_CONDITIONAL_ON_PENDING_REVIEW", "priorities": [
        {"rank": n, "category": category, "verified_existing_clips": indexed[category]["semantically_verified_clips"],
         "pending_hypotheses": indexed[category]["pending_semantic_review"], "desired_content": desired,
         "source_quality": "Modern clean source master; short edge >=720 preferred; original FPS; no intrusive watermark/end card",
         "suggested_additional_source_count": count, "count_basis": "Proposed diversity pilot, not a measured LoRA sufficiency threshold",
         "keywords": keywords, "source_strategy": "Creator-supplied originals or an explicitly cleared commercial collection",
         "can_current_sources_fill_gap": "TODO VERIFY pending semantic/human review",
         "evidence": f"{indexed[category]['semantically_verified_clips']} verified clips; do not interpret unreviewed coverage as confirmed absence"}
        for n, (category, desired, keywords, count) in enumerate(priorities, 1)]}


def gap_analysis(inventory: dict, quality: list[dict], clips: list[dict], coverage: dict) -> dict:
    priority = [g for g in inventory["videos"] if g["role"] == "priority"]
    dimensions, rates, orientations = {}, {}, {"portrait": 0, "landscape": 0, "square": 0}
    durations = []
    for g in priority:
        m = g["metadata"]; w, h = m["width"], m["height"]
        orientation = "portrait" if h > w else "landscape" if w > h else "square"
        orientations[orientation] += 1
        key = f"{w}x{h}"; dimensions[key] = dimensions.get(key, 0) + 1
        rates[m["average_frame_rate"]] = rates.get(m["average_frame_rate"], 0) + 1
        durations.append(m["duration_ticks"] * Fraction(m["time_base"]))
    flags = [c.get("quality_review", {}) for c in clips]
    return {"schema_version": 1, "orientation_counts": orientations, "resolution_counts": dimensions,
        "average_fps_counts": rates, "source_duration_seconds": {"minimum": str(min(durations)) if durations else None,
            "maximum": str(max(durations)) if durations else None, "total": str(sum(durations, Fraction(0)))},
        "videos_with_detected_black_intervals": sum(bool(q["black_intervals_seconds"]) for q in quality),
        "videos_with_detected_frozen_intervals": sum(bool(q["frozen_intervals_seconds"]) for q in quality),
        "clips_with_reported_intrusive_overlay": sum(q.get("intrusive_overlay") is True for q in flags),
        "clips_with_reported_watermark": sum(q.get("watermark") is True for q in flags),
        "sources_with_reported_intrusive_overlay": len({c["source_sha256"] for c in clips if c.get("quality_review", {}).get("intrusive_overlay") is True}),
        "sources_with_reported_watermark": len({c["source_sha256"] for c in clips if c.get("quality_review", {}).get("watermark") is True}),
        "overlay_count_scope": "Only explicit visual-selection observations; unreviewed clips are unknown, not clean",
        "categories": coverage["categories"], "distinct_priority_groups": len(priority),
        "near_duplicate_status": "NOT_COMPUTED beyond exact SHA-256; campaign/style correlations require review",
        "camera_motion_diversity": "UNVERIFIED; technical change magnitude does not establish camera motion",
        "training_sufficiency": "NOT_ESTABLISHED; no inference from raw clip count",
        "acquisition_priorities": acquisition_targets(coverage)["priorities"]}


def curate_corpus(config_file: Path, output_root: Path, *, selection_file: Path | None = None,
                  limits: Limits = Limits()) -> dict:
    config_file = config_file.resolve(strict=True)
    config = _read_json(config_file)
    if config.get("schema_version") != 1 or not config.get("inputs"):
        raise ValueError("versioned corpus inputs required")
    def path(value):
        p = Path(value)
        return (config_file.parent / p).resolve(strict=True) if not p.is_absolute() else p.resolve(strict=True)
    # The existing managed-root guard rejects links, banned storage and reserved inputs.
    inputs, groups, failures = [], {}, []
    tools = discover_tools(config.get("ffprobe", "ffprobe"), config.get("ffmpeg", "ffmpeg"))
    root = output_root.absolute()
    for origin in config["inputs"]:
        raw = path(origin["input_root"])
        if root.resolve().is_relative_to(raw) or raw.is_relative_to(root.resolve()):
            raise ValueError("curation output overlaps source media")
        manifest = read_manifest(path(origin["manifest"]))
        visual = _read_json(path(origin["visual_manifest"])) if origin.get("visual_manifest") else None
        timeline = _read_json(path(origin["timeline_manifest"])) if origin.get("timeline_manifest") else None
        if origin.get("role", "priority") not in {"priority", "supporting_historical"}:
            raise ValueError("unknown corpus role")
        inputs.append((origin, raw, manifest, visual, timeline))
        videos = {v.content_sha256: v for v in manifest.video_records}
        for source in manifest.source_records:
            try:
                media = resolve_source_path(raw, source.source.relative_path)
                digest = _hashed(media, limits.max_file_bytes)
                if digest != source.content_sha256:
                    raise ValueError("source SHA-256 differs from canonical manifest")
                group = groups.setdefault(digest, {"source_sha256": digest, "source_video_id": "sha256:" + digest,
                    "role": origin.get("role", "priority"), "aliases": [], "metadata": asdict(videos[digest].metadata),
                    "decode_status": videos[digest].decode_validation, "artifacts": [], "cache_status": "NOT_RUN"})
                if group["role"] != origin.get("role", "priority"):
                    raise ValueError("conflicting priority/historical source identity")
                group["aliases"].append({"original_path": str(media), "original_filename": media.name,
                    "provenance": asdict(source.source), "canonical_manifest": str(path(origin["manifest"]))})
            except (OSError, ValueError, KeyError, TypeError) as error:
                failures.append({"source_id": source.source.source_id, "stage": "inventory", "code": str(error)})
    root = _prepare_root(root, [config_file] + ([selection_file.resolve()] if selection_file else []))
    cache = root / "media-cache"
    cache.mkdir(exist_ok=True)
    clips, quality_rows, source_hits, quality_hits, source_misses = [], [], 0, 0, 0
    analyzed = {}
    with _output_lock(cache):
        for name in ("sources", "normalized", "staging", "quality"):
            _output_dir(cache / name)
        visited = set()
        for origin, raw, manifest, visual, timeline in inputs:
            for video in manifest.video_records:
                digest = video.content_sha256
                if digest not in groups or digest in visited:
                    continue
                visited.add(digest)
                group = groups[digest]
                if group["role"] != "priority":
                    group["cache_status"] = "SUPPORTING_ONLY_NOT_SELECTED"
                    continue
                try:
                    media = Path(group["aliases"][0]["original_path"])
                    v = next((v for v in (visual or {}).get("videos", []) if v.get("source_content_sha256") == digest), None)
                    if v and not _visual_result_valid(v, path(origin["visual_manifest"]).parent, v["key"]):
                        raise ValueError("existing visual evidence failed artifact validation")
                    t = next((v for v in (timeline or {}).get("videos", []) if v.get("source_content_sha256") == digest), None)
                    source, hit = _source_media(media, video, manifest, cache, tools, limits, v, t)
                    source_hits += int(hit); source_misses += int(not hit)
                    quality, qhit = screen_video(media, source, tools, cache, limits)
                    quality_hits += int(qhit)
                    quality_rows.append(quality)
                    analyzed[digest] = (source, quality)
                    refs = []
                    for ref in (v or {}).get("overview_frames", []):
                        refs.append({**ref, "absolute_path": str(path(origin["visual_manifest"]).parent / ref["artifact_path"])})
                    group.update(cache_status="REUSED" if hit and qhit else "PROCESSED", decode_status="passed",
                                 artifacts=refs, shot_candidates=len(source["shot_candidates"]))
                    clips.extend(build_candidates(source, quality, refs,
                        minimum=_fraction(config.get("minimum_clip_seconds", "25/24")),
                        maximum=_fraction(config.get("maximum_clip_seconds", 6)),
                        min_short_edge=config.get("minimum_short_edge", 448)))
                except (OSError, ValueError, MediaError, KeyError, TypeError) as error:
                    failures.append({"source_sha256": digest, "stage": "screen", "code": str(error)})
                    group["cache_status"] = "FAILED"
    clips.sort(key=lambda c: c["clip_id"])
    preparation = None
    if selection_file:
        selected = _read_json(selection_file.resolve(strict=True))
        indexed = {c["clip_id"]: c for c in clips}
        export = []
        for selection in selected.get("clips", []):
            identity = {k: selection[k] for k in ("source_sha256", "start_frame", "end_frame_exclusive")}
            clip_id = "clip-" + fingerprint(identity)
            if clip_id not in indexed:
                source, quality = analyzed[identity["source_sha256"]]
                start, end = identity["start_frame"], identity["end_frame_exclusive"]
                evidence = selection.get("semantic_evidence", {})
                if (selection.get("review_state") != "reviewed" or not selection.get("manual_interval")
                        or not evidence.get("evidence_refs") or not evidence.get("reviewer")
                        or type(start) is not int or type(end) is not int
                        or not 0 <= start < end <= len(source["timestamps"])):
                    raise ValueError("manual clip requires an attributed selection and real source frame boundaries")
                manual = {**source, "shot_candidates": [{"start_frame": start, "end_frame_exclusive": end}],
                          "shot_origin": "explicit source-frame selection; boundary review remains separate"}
                candidates = build_candidates(manual, quality, groups[identity["source_sha256"]]["artifacts"],
                    minimum=_fraction(config.get("minimum_clip_seconds", "25/24")),
                    maximum=_fraction(config.get("maximum_clip_seconds", 6)),
                    min_short_edge=config.get("minimum_short_edge", 448))
                if len(candidates) != 1 or candidates[0]["clip_id"] != clip_id:
                    raise ValueError("manual clip exceeds the configured duration window")
                indexed[clip_id] = candidates[0]
            row = apply_selection(indexed[clip_id], selection)
            indexed[clip_id] = row
            if row["normalize"]:
                from .ltx import validate_bucket
                normalization = selection.get("normalization", selected["normalization"])
                validate_bucket(normalization["width"], normalization["height"], normalization["frames"])
                export.append({**selection, "caption": row["caption"], "review_state": "candidate",
                    "curation": {k: row[k] for k in ("category", "semantic_status", "semantic_evidence", "selection_status", "evidence")}})
        clips = sorted(indexed.values(), key=lambda c: c["clip_id"])
        generated = {**selected, "inputs": [{k: str(path(origin[k])) for k in ("manifest", "input_root", "visual_manifest", "timeline_manifest") if origin.get(k)}
                    for origin in config["inputs"] if origin.get("role", "priority") == "priority"], "clips": export}
        generated["attestation_file"] = str((selection_file.parent / selected["attestation_file"]).resolve())
        generated_path = root / "training-selection.json"
        _atomic_write(generated_path, canonical_json(generated))
        if export:
            preparation = prepare_training(generated_path, cache, root / selected["dataset_version"], limits=limits,
                ffprobe=config.get("ffprobe", "ffprobe"), ffmpeg=config.get("ffmpeg", "ffmpeg"), candidate_only=True,
                read_caches=tuple(path(value) for value in config.get("read_media_caches", [])))
    coverage = category_coverage(clips)
    inventory = {"schema_version": 1, "videos": sorted(groups.values(), key=lambda g: g["source_sha256"]),
        "unique_priority_sources": sum(g["role"] == "priority" for g in groups.values()),
        "priority_source_aliases": sum(len(g["aliases"]) for g in groups.values() if g["role"] == "priority"),
        "supporting_historical_sources": sum(g["role"] == "supporting_historical" for g in groups.values()),
        "exact_duplicate_groups": sum(len(g["aliases"]) > 1 for g in groups.values()), "failures": failures}
    gaps = gap_analysis(inventory, quality_rows, clips, coverage)
    snapshot = validate_snapshot(Path(preparation["snapshot"]), limits, allow_candidates=True) if preparation and preparation["snapshot"] else None
    report = {"schema_version": 1, "processing_version": VERSION, "sources_audited": len(groups),
        "priority_sources_screened": len(quality_rows), "source_cache_hits": source_hits, "source_cache_misses": source_misses,
        "quality_cache_hits": quality_hits, "shot_candidates": sum(g.get("shot_candidates", 0) for g in groups.values()),
        "clip_candidates": len(clips), "technical_rejections": sum(bool(c["technical_rejections"]) for c in clips),
        "curated_candidates": sum(c.get("normalize", False) for c in clips),
        "semantically_verified_clips": sum(c["semantic_status"] == "VERIFIED" for c in clips),
        "needs_review_clips": sum(c["semantic_status"] != "VERIFIED" for c in clips),
        "reviewed_accepted_clips": sum(c["selection_status"] == "REVIEWED_ACCEPTED" for c in clips),
        "training_ready_clips": 0, "preparation": preparation, "failures": failures,
        "normalized_clips": len(snapshot["samples"]) if snapshot else 0,
        "normalized_source_groups": len({r["source_group"] for r in snapshot["samples"]}) if snapshot else 0,
        "split_counts": {split: sum(r["split"] == split for r in snapshot["samples"]) for split in ("train", "validation")} if snapshot else {},
        "split_validity": "Source/hash groups isolated; split proportions are not evidence of statistical representativeness",
        "status": "partial" if failures or (preparation and preparation["status"] != "passed") else "passed"}
    with _output_lock(root):
        for name, document in (("corpus-inventory.json", inventory), ("video-quality.json", {"schema_version": 1, "videos": quality_rows}),
            ("clip-candidates.json", {"schema_version": 1, "clips": clips}), ("category-coverage.json", coverage),
            ("dataset-gap-analysis.json", gaps), ("acquisition-targets.json", acquisition_targets(coverage)), ("processing-results.json", report)):
            data = canonical_json(document); destination = root / name
            if not destination.exists() or destination.read_bytes() != data:
                _atomic_write(destination, data)
        stream = io.StringIO(newline="")
        writer = csv.writer(stream)
        writer.writerow(["clip_id", "source_sha256", "start_seconds", "end_seconds", "category", "semantic_status", "selection_status", "technical_rejections"])
        for c in clips:
            writer.writerow([c["clip_id"], c["source_sha256"], c["start_seconds"], c["end_seconds_exclusive"], c["category"], c["semantic_status"], c["selection_status"], "|".join(c["technical_rejections"])])
        _atomic_write(root / "semantic-review.csv", stream.getvalue().encode("utf-8"))
    return report
