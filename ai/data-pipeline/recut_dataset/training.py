"""Incremental CPU media preparation and immutable, source-grouped datasets.

Training authority is a separate user-attestation document. Acquisition permissions
and reviewed/proposed shot records are consumed without rewriting their history.
"""

from dataclasses import asdict
from fractions import Fraction
import json
import os
from pathlib import Path
import re
import shutil
import tempfile

from .acquisition import _read_json
from .media import (Limits, MediaError, Probe, candidate_boundaries, decode_and_extract,
                    discover_tools, normalize_clip, probe_video, temporal_signal)
from .records import (VideoMetadata, canonical_json, fingerprint, is_digest, is_link,
                      read_manifest, resolve_source_path, safe_relative_path, validate_video_metadata)
from .workflow import _atomic_write, _hash_source, _output_dir, _output_file, _output_lock

VERSION = "recut-training-1"
ATTRIBUTES = {"product_category", "shot_type", "product_visibility", "product_interaction",
              "liquid_texture_behavior", "camera_movement", "composition", "lighting",
              "background", "color_characteristics", "motion_description"}


def validate_caption(caption: dict, *, allow_pending: bool = False) -> None:
    if not isinstance(caption, dict) or caption.get("schema_version") != 1:
        raise ValueError("caption schema_version 1 required")
    text = caption.get("text")
    pending = (allow_pending and text is None and caption.get("review_state") == "pending"
               and caption.get("human_review_status") == "pending"
               and caption.get("provenance", {}).get("kind") == "pending_review")
    if not pending and (not isinstance(text, str) or not text.strip() or len(text) > 6000):
        raise ValueError("nonempty clip-specific caption required")
    if caption.get("review_state") not in {"pending", "verified", "rejected"}:
        raise ValueError("invalid caption review state")
    if caption.get("human_review_status") not in {"pending", "approved", "rejected"}:
        raise ValueError("explicit human-review state required")
    provenance = caption.get("provenance", {})
    if not pending and (provenance.get("kind") not in {"manual_visual_review", "model"} or not provenance.get("evidence_refs")):
        raise ValueError("caption origin and visual evidence references required")
    if caption["review_state"] == "verified" and not provenance.get("reviewer"):
        raise ValueError("verified caption requires an attributed reviewer")
    if provenance["kind"] == "model" and (not provenance.get("model") or not provenance.get("revision")):
        raise ValueError("model captions require model and revision provenance")
    attributes = caption.get("attributes", {})
    if not isinstance(attributes, dict) or set(attributes) - ATTRIBUTES:
        raise ValueError("unsupported caption attributes")
    if any(v is not None and (not isinstance(v, str) or not v.strip()) for v in attributes.values()):
        raise ValueError("caption attributes must be observed text or null")


def validate_normalization(config: dict, limits: Limits) -> dict:
    if config.get("fit") != "contain_pad" or config.get("audio") != "drop":
        raise ValueError("only product-safe contain/pad and explicit audio removal are supported")
    if config.get("temporal_policy") != "head_window_no_retime" or config.get("short_policy") != "exclude":
        raise ValueError("explicit no-retime/head-window and short-clip exclusion required")
    width, height, frames = (config[k] for k in ("width", "height", "frames"))
    try:
        fps = Fraction(config["fps"])
    except (ValueError, TypeError, ZeroDivisionError) as error:
        raise ValueError("invalid normalization FPS") from error
    if (any(type(n) is not int or n < 2 for n in (width, height, frames))
            or width % 2 or height % 2 or max(width, height) > limits.max_dimension
            or width * height > limits.max_pixels or frames > limits.max_decoded_frames
            or not 0 < fps <= 120):
        raise ValueError("invalid bounded normalization contract")
    return config


def _hashed(path: Path, maximum: int) -> str:
    if is_link(path) or not path.is_file():
        raise ValueError("expected a regular unlinked artifact")
    size = path.stat().st_size
    if not 0 < size <= maximum:
        raise ValueError("artifact size exceeds bound")
    return _hash_source(path, path.stat(), maximum)


def _certificate(path: Path, key: str) -> dict | None:
    _output_file(path)
    if not path.exists():
        return None
    try:
        row = _read_json(path)
        if row["key"] == key and row["digest"] == fingerprint(row["body"]):
            return row["body"]
    except (OSError, KeyError, TypeError, ValueError):
        pass
    return None


def _publish_certificate(path: Path, key: str, body: dict) -> None:
    _atomic_write(path, canonical_json({"key": key, "body": body, "digest": fingerprint(body)}))


def _source_media(path: Path, video, manifest, root: Path, tools, limits: Limits,
                  visual: dict | None, timeline: dict | None) -> tuple[dict, bool]:
    digest = video.content_sha256
    evidence = {"visual": {k: visual.get(k) for k in ("key", "analysis_digest", "candidates")} if visual else None,
                "timeline": timeline}
    key = fingerprint([VERSION, digest, tools.versions, asdict(limits), "scdet10/min0.25", evidence])
    checkpoint = root / "sources" / (digest + ".json")
    cached = _certificate(checkpoint, key)
    if cached is not None:
        metadata = VideoMetadata(**cached["metadata"])
        validate_video_metadata(metadata)
        if len(cached["timestamps"]) == metadata.frame_count:
            return cached, True
    metadata = video.metadata
    if metadata is None or video.status != "validated" or video.decode_validation != "passed":
        raise ValueError("only validated canonical acquisition videos can enter training preparation")
    if (timeline and timeline.get("source_content_sha256") == digest
            and timeline.get("stream_index") == metadata.video_stream_index
            and timeline.get("time_base") == metadata.time_base):
        pts = tuple(row["pts"] for row in timeline["frames"])
        if len(pts) != metadata.frame_count or pts != tuple(sorted(set(pts))):
            raise ValueError("existing decoded timeline is inconsistent")
        probe = Probe(metadata, pts)
        timeline_origin = "existing verified review timeline"
    else:
        probe = probe_video(path, tools, limits)
        if asdict(probe.metadata) != asdict(metadata):
            raise ValueError("acquisition metadata no longer agrees with the source")
        timeline_origin = "ffprobe"
    if manifest.tool_versions != tools.versions:
        with tempfile.TemporaryDirectory(dir=root / "staging") as temporary:
            decode_and_extract(path, probe, (), Path(temporary), tools, limits)
    # Existing certified acquisition decode is reused only with matching bytes and tool versions.
    if visual and visual.get("metadata") == asdict(metadata):
        boundaries = [row for row in visual["candidates"] if row["disposition"] == "proposed"]
        cuts = [row["frame_ordinal"] for row in boundaries]
        if any(not 0 < n < metadata.frame_count for n in cuts):
            raise ValueError("invalid existing shot proposal")
        quality = {"origin": "existing visual manifest", "semantic_quality": "NOT_ASSESSED"}
        shot_origin = "existing technical proposals; not human ground truth"
    else:
        signals = temporal_signal(path, probe, tools, limits)
        boundaries = [asdict(row) for row in candidate_boundaries(signals, probe, 10, Fraction(1, 4))
                      if row.disposition == "proposed"]
        cuts = [row["frame_ordinal"] for row in boundaries]
        quality = {"origin": "numeric FFmpeg scdet evidence", "scene_score_max": max(s.scene_score for s in signals),
                   "frame_difference_max": max(s.frame_difference for s in signals), "semantic_quality": "NOT_ASSESSED"}
        shot_origin = "new technical proposals; not human ground truth"
    edges = [0, *sorted(set(cuts)), metadata.frame_count]
    body = {"schema_version": 1, "processing_version": VERSION, "content_sha256": digest,
            "metadata": asdict(metadata), "timestamps": list(probe.timestamps), "timeline_origin": timeline_origin,
            "full_decode": "reused acquisition certificate" if manifest.tool_versions == tools.versions else "passed",
            "shot_candidates": [{"start_frame": a, "end_frame_exclusive": b, "review_state": "pending"}
                                for a, b in zip(edges, edges[1:])], "shot_origin": shot_origin,
            "boundaries": boundaries, "quality": quality,
            "existing_frame_references": [asdict(frame) for frame in manifest.frame_references if frame.video_id == video.video_id],
            "near_duplicate_assessment": "NOT_COMPUTED; exact hashes and reviewed grouping only"}
    _publish_certificate(checkpoint, key, body)
    return body, False


def _normalized(path: Path, source: dict, clip: dict, normalization: dict, root: Path,
                tools, limits: Limits, read_caches: tuple[Path, ...] = ()) -> tuple[dict, bool]:
    identity = {"source_sha256": source["content_sha256"], "start_frame": clip["start_frame"],
                "end_frame_exclusive": clip["end_frame_exclusive"]}
    clip_id = "clip-" + fingerprint(identity)
    key = fingerprint([VERSION, identity, normalization, tools.versions, asdict(limits)])
    certificate = root / "normalized" / (key + ".json")
    for read_root in (root, *read_caches):
        cached = _certificate(read_root / "normalized" / (key + ".json"), key)
        if not cached:
            continue
        try:
            artifact = read_root / "normalized" / (cached["normalized_sha256"] + ".mp4")
            if _hashed(artifact, limits.max_file_bytes) == cached["normalized_sha256"]:
                if read_root != root:
                    destination = root / "normalized" / artifact.name
                    _output_file(destination)
                    if not destination.exists() or _hashed(destination, limits.max_file_bytes) != cached["normalized_sha256"]:
                        shutil.copyfile(artifact, destination)
                    _publish_certificate(certificate, key, cached)
                return cached, True
        except (OSError, ValueError, KeyError):
            pass
    probe = Probe(VideoMetadata(**source["metadata"]), tuple(source["timestamps"]))
    with tempfile.TemporaryDirectory(dir=root / "staging") as temporary:
        output = Path(temporary) / "normalized.mp4"
        normalized, transform = normalize_clip(path, probe, clip["start_frame"], clip["end_frame_exclusive"], output,
            width=normalization["width"], height=normalization["height"], frames=normalization["frames"],
            fps=Fraction(normalization["fps"]), tools=tools, limits=limits)
        digest = _hashed(output, limits.max_file_bytes)
        destination = root / "normalized" / (digest + ".mp4")
        _output_file(destination)
        if destination.exists() and _hashed(destination, limits.max_file_bytes) == digest:
            pass
        else:
            os.replace(output, destination)
    body = {"clip_id": clip_id, **identity, "normalized_sha256": digest,
            "media_metadata": asdict(normalized.metadata), "transform": transform,
            "normalization_configuration": normalization, "processing_key": key}
    _publish_certificate(certificate, key, body)
    return body, False


def _assign_splits(samples: list[dict], overrides: dict) -> None:
    # Connected source groups include exact normalized duplicates and explicitly reviewed near-duplicate groups.
    parents = {row["source_sha256"]: row["source_sha256"] for row in samples}
    def find(value):
        while parents[value] != value:
            value = parents[value]
        return value
    seen = {}
    for row in samples:
        for kind, value in (("normalized", row["normalized_sha256"]), ("reviewed_group", row.get("reviewed_source_group"))):
            if not value:
                continue
            key = (kind, value)
            if key in seen:
                first, second = find(row["source_sha256"]), find(seen[key])
                parents[max(first, second)] = min(first, second)
            seen[key] = row["source_sha256"]
    groups = {}
    for source in parents:
        groups.setdefault(find(source), []).append(source)
    for row in samples:
        members = sorted(groups[find(row["source_sha256"])])
        assigned = {overrides[m] for m in members if m in overrides}
        if not assigned <= {"train", "validation"} or len(assigned) > 1:
            raise ValueError("conflicting train/validation assignments within a source/duplicate group")
        row["source_group"] = "group-" + fingerprint(members)
        row["split"] = next(iter(assigned)) if assigned else ("validation" if int(fingerprint(members)[:8], 16) % 5 == 0 else "train")


def validate_snapshot(path: Path, limits: Limits = Limits(), *, allow_candidates: bool = False) -> dict:
    if any(is_link(p) for p in (path, *path.parents)):
        raise ValueError("linked snapshot paths are not allowed")
    path = path.resolve(strict=True)
    document = _read_json(path)
    if document.get("schema_version") != 1 or document.get("processing_version") != VERSION:
        raise ValueError("unsupported training snapshot")
    candidate_only = document.get("publication_mode") == "curation_candidates"
    if candidate_only and not allow_candidates:
        raise ValueError("review-only candidate snapshot is not a training dataset")
    if document.get("publication_mode") not in (None, "curation_candidates"):
        raise ValueError("unsupported snapshot publication mode")
    body = {k: v for k, v in document.items() if k != "snapshot_digest"}
    if document.get("snapshot_digest") != fingerprint(body):
        raise ValueError("snapshot digest mismatch")
    attestation = document.get("training_attestation", {})
    if (attestation.get("kind") != "user_attestation" or attestation.get("training_allowed") is not True
            or not attestation.get("attestation_id") or not attestation.get("source_sha256")):
        raise ValueError("snapshot training attestation is invalid")
    groups, normalized, sources, ids = {}, {}, {}, set()
    for row in document["samples"]:
        if row["clip_id"] in ids or row["split"] not in {"train", "validation"}:
            raise ValueError("invalid duplicate sample or split")
        ids.add(row["clip_id"])
        if (row["source_sha256"] not in attestation["source_sha256"]
                or row.get("rights_attestation_ref") != attestation["attestation_id"]
                or row.get("dataset_version") != document["dataset_version"]
                or row.get("source_video_id") != "sha256:" + row["source_sha256"]):
            raise ValueError("sample version, source lineage or training attestation mismatch")
        for mapping, key in ((groups, row["source_group"]), (normalized, row["normalized_sha256"]),
                             (sources, row["source_sha256"])):
            if key in mapping and mapping[key] != row["split"]:
                raise ValueError("training/validation leakage")
            mapping[key] = row["split"]
        relative = row["normalized_video_path"]
        if not safe_relative_path(relative) or not relative.endswith(".mp4"):
            raise ValueError("unsafe normalized media path")
        media = resolve_source_path(path.parent, relative)
        if _hashed(media, limits.max_file_bytes) != row["normalized_sha256"]:
            raise ValueError("snapshot media hash mismatch")
        validate_caption(row["caption"], allow_pending=candidate_only)
        validate_video_metadata(VideoMetadata(**row["media_metadata"]))
        if candidate_only and (row.get("training_ready") is not False or not row.get("curation")):
            raise ValueError("candidate snapshot must preserve curation and disallow training readiness")
        if (not candidate_only and row["caption"]["review_state"] != "verified") or not row.get("rights_attestation_ref"):
            raise ValueError("unreviewed caption or unattested sample")
    if not ids:
        raise ValueError("training snapshot cannot be empty")
    return document


def prepare_training(selection_file: Path, cache_root: Path, output_root: Path,
                     *, limits: Limits = Limits(), ffprobe: str = "ffprobe", ffmpeg: str = "ffmpeg",
                     candidate_only: bool = False, read_caches: tuple[Path, ...] = ()) -> dict:
    selection_file = selection_file.resolve(strict=True)
    selection = _read_json(selection_file)
    if selection.get("schema_version") != 1 or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,100}", selection.get("dataset_version", "")):
        raise ValueError("versioned training selection required")
    def input_path(value):
        path = Path(value)
        return (selection_file.parent / path).resolve(strict=True) if not path.is_absolute() else path.resolve(strict=True)
    attestation_path = input_path(selection["attestation_file"])
    attestation = _read_json(attestation_path)
    if (attestation.get("schema_version") != 1 or attestation.get("kind") != "user_attestation"
            or attestation.get("training_allowed") is not True or not attestation.get("statement")
            or not attestation.get("authority_ref") or not attestation.get("attestation_id")
            or not attestation.get("source_sha256") or not all(is_digest(h) for h in attestation["source_sha256"])):
        raise ValueError("explicit scoped user training attestation required")
    normalization = validate_normalization(selection["normalization"], limits)
    root = cache_root.absolute()
    if (any(is_link(p) for p in (root, *root.parents)) or ".recut-data" in {p.casefold() for p in root.parts}
            or selection_file.is_relative_to(root) or attestation_path.is_relative_to(root)):
        raise ValueError("unsafe training cache or input/output overlap")
    root = root.resolve()
    for read_root in read_caches:
        if any(is_link(p) for p in (read_root, *read_root.parents)) or ".recut-data" in {p.casefold() for p in read_root.parts}:
            raise ValueError("unsafe read-only media cache")
    target = output_root.absolute()
    if (target == root or target.is_relative_to(root) or root.is_relative_to(target)
            or any(is_link(p) for p in (target, *target.parents))
            or ".recut-data" in {p.casefold() for p in target.parts}):
        raise ValueError("unsafe or overlapping snapshot output")
    target = target.resolve()
    if target == root or target.is_relative_to(root) or root.is_relative_to(target):
        raise ValueError("snapshot and media cache roots must be separate")
    sources, provenance, failures = {}, {}, []
    for origin in selection["inputs"]:
        manifest = read_manifest(input_path(origin["manifest"]))
        input_root = input_path(origin["input_root"])
        if root.is_relative_to(input_root) or input_root.is_relative_to(root) or target.is_relative_to(input_root) or input_root.is_relative_to(target):
            raise ValueError("training outputs overlap raw inputs")
        visual = _read_json(input_path(origin["visual_manifest"])) if origin.get("visual_manifest") else None
        timeline = _read_json(input_path(origin["timeline_manifest"])) if origin.get("timeline_manifest") else None
        by_hash = {v.content_sha256: v for v in manifest.video_records}
        for source in manifest.source_records:
            if source.content_sha256 not in attestation["source_sha256"]:
                continue
            digest = source.content_sha256
            provenance.setdefault(digest, []).append(asdict(source.source))
            try:
                path = resolve_source_path(input_root, source.source.relative_path)
                if _hashed(path, limits.max_file_bytes) != digest:
                    raise ValueError("source bytes no longer match acquisition SHA-256")
                if digest not in sources:
                    sources[digest] = (path, by_hash[digest], manifest,
                        next((v for v in (visual or {}).get("videos", []) if v.get("video_id") == source.video_id), None),
                        next((v for v in (timeline or {}).get("videos", []) if v.get("source_content_sha256") == digest), None))
            except (OSError, ValueError, KeyError) as error:
                failures.append({"source_id": source.source.source_id, "stage": "source", "code": str(error)})
    tools = discover_tools(ffprobe, ffmpeg)
    samples, processed, reused_sources, reused_clips = [], {}, 0, 0
    root.mkdir(parents=True, exist_ok=True)
    with _output_lock(root):
        for name in ("sources", "normalized", "staging"):
            _output_dir(root / name)
        for digest, (path, video, manifest, visual, timeline) in sorted(sources.items()):
            try:
                data, reused = _source_media(path, video, manifest, root, tools, limits, visual, timeline)
                processed[digest] = data
                reused_sources += int(reused)
            except (OSError, ValueError, MediaError) as error:
                failures.append({"source_sha256": digest, "stage": "media", "code": str(error)})
        for clip in selection.get("clips", []):
            try:
                digest = clip["source_sha256"]
                source = processed[digest]
                allowed_states = {"candidate", "reviewed"} if candidate_only else {"reviewed"}
                if clip.get("review_state") not in allowed_states or not clip.get("selection_reason"):
                    raise ValueError("explicit reviewed clip selection and reason required")
                validate_caption(clip["caption"], allow_pending=candidate_only)
                if not candidate_only and clip["caption"]["review_state"] != "verified":
                    raise ValueError("caption review pending")
                start, end = clip["start_frame"], clip["end_frame_exclusive"]
                clip_normalization = validate_normalization(clip.get("normalization", normalization), limits) if candidate_only else normalization
                pts = source["timestamps"]; metadata = source["metadata"]
                if type(start) is not int or type(end) is not int or not 0 <= start < end <= len(pts):
                    raise ValueError("invalid source clip frame boundaries")
                end_pts = pts[end] if end < len(pts) else metadata["first_pts"] + metadata["duration_ticks"]
                seconds = (end_pts - pts[start]) * Fraction(metadata["time_base"])
                policy = selection.get("clip_policy", {"minimum_seconds": str(Fraction(normalization["frames"], 1) / Fraction(normalization["fps"])), "maximum_seconds": 6})
                minimum, maximum = Fraction(str(policy["minimum_seconds"])), Fraction(str(policy["maximum_seconds"]))
                if not 0 < minimum <= maximum <= 60 or not minimum <= seconds <= maximum:
                    raise ValueError("selected clip violates explicit duration policy")
                if selection.get("shot_policy", "single_proposal_interval") == "single_proposal_interval":
                    if any(clip["start_frame"] < b["frame_ordinal"] < clip["end_frame_exclusive"] for b in source["boundaries"]):
                        raise ValueError("clip crosses a technical shot proposal; select a reviewed multi-shot policy explicitly")
                elif selection["shot_policy"] != "reviewed_multi_shot":
                    raise ValueError("unsupported shot policy")
                n, reused = _normalized(sources[digest][0], source, clip, clip_normalization, root, tools, limits, read_caches)
                reused_clips += int(reused)
                if any(row["clip_id"] == n["clip_id"] for row in samples):
                    raise ValueError("duplicate clip selection")
                samples.append({**n, "source_video_id": "sha256:" + digest,
                    "source_timing": {"first_pts": metadata["first_pts"], "time_base": metadata["time_base"],
                        "start_tick": pts[start] - metadata["first_pts"], "end_tick_exclusive": end_pts - metadata["first_pts"],
                        "start_seconds": str((pts[start] - metadata["first_pts"]) * Fraction(metadata["time_base"])),
                        "end_seconds_exclusive": str((end_pts - metadata["first_pts"]) * Fraction(metadata["time_base"]))},
                    "source_records": sorted(provenance[digest], key=lambda r: r["source_id"]),
                    "normalized_video_path": "media/" + n["normalized_sha256"] + ".mp4",
                    "caption": clip["caption"], "selection_reason": clip["selection_reason"],
                    "selection_review_state": clip["review_state"],
                    "quality_review": clip.get("quality_review", {"state": "pending", "exclude_from_training": False}),
                    "rights_attestation_ref": attestation["attestation_id"],
                    "reviewed_source_group": clip.get("reviewed_source_group"),
                    "quality": source["quality"], "dataset_version": selection["dataset_version"]})
                if candidate_only:
                    if not isinstance(clip.get("curation"), dict) or not clip["curation"]:
                        samples.pop()
                        raise ValueError("candidate publication requires explicit curation metadata")
                    samples[-1].update(curation=clip["curation"], training_ready=False)
            except (OSError, ValueError, MediaError, KeyError, TypeError) as error:
                failures.append({"clip": clip.get("source_sha256"), "stage": "clip", "code": str(error)})
        _assign_splits(samples, selection.get("split_by_source", {}))
        samples.sort(key=lambda r: r["clip_id"])
        excluded_duplicates, seen = [], set()
        unique_samples = []
        for sample in samples:
            if not candidate_only and sample["split"] == "train" and sample["quality_review"].get("exclude_from_training") is True:
                excluded_duplicates.append({"clip_id": sample["clip_id"], "reason": "reviewed quality exclusion from training"})
                continue
            if sample["normalized_sha256"] in seen:
                excluded_duplicates.append({"clip_id": sample["clip_id"], "reason": "exact normalized media duplicate"})
            else:
                unique_samples.append(sample); seen.add(sample["normalized_sha256"])
        samples = unique_samples
        body = {"schema_version": 1, "processing_version": VERSION, "dataset_version": selection["dataset_version"],
                "selection_fingerprint": fingerprint(selection), "training_attestation": attestation,
                "normalization": normalization, "samples": samples,
                "excluded_exact_clip_duplicates": excluded_duplicates,
                "near_duplicate_risk": "Exact source and normalized duplicates are grouped. Unreviewed perceptual near-duplicates remain a dataset-review risk.",
                "human_caption_review_pending": sum(r["caption"]["human_review_status"] != "approved" for r in samples)}
        if candidate_only:
            body["publication_mode"] = "curation_candidates"
        document = {**body, "snapshot_digest": fingerprint(body)}
        published = False
        if samples:
            target.parent.mkdir(parents=True, exist_ok=True)
            if target.exists():
                existing = validate_snapshot(target / "snapshot.json", limits, allow_candidates=candidate_only)
                if existing != document:
                    raise ValueError("immutable snapshot exists with different contents; choose a new dataset version/output")
            else:
                with tempfile.TemporaryDirectory(dir=target.parent, prefix=".dataset-") as temporary:
                    stage = Path(temporary) / "publish"
                    stage.mkdir(); (stage / "media").mkdir()
                    for row in samples:
                        shutil.copyfile(root / "normalized" / (row["normalized_sha256"] + ".mp4"), stage / row["normalized_video_path"])
                    _atomic_write(stage / "snapshot.json", canonical_json(document))
                    validate_snapshot(stage / "snapshot.json", limits, allow_candidates=candidate_only)
                    os.rename(stage, target)
            published = True
        report = {"schema_version": 1, "processing_version": VERSION, "source_groups": len(processed),
                  "source_records": sum(len(v) for v in provenance.values()), "reused_sources": reused_sources,
                  "reused_clips": reused_clips, "samples": len(samples), "failures": failures,
                  "snapshot": str(target / "snapshot.json") if published else None,
                  "snapshot_digest": document["snapshot_digest"] if published else None,
                  "status": "partial" if failures or not samples else "passed"}
        _atomic_write(root / "last-run.json", canonical_json(report))
    return report
