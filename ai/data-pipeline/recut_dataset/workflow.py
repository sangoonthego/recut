"""Local inventory audit with verified checkpoints and atomic manifest publication."""

from contextlib import contextmanager
from dataclasses import asdict, dataclass
from fractions import Fraction
from hashlib import file_digest, sha256
import json
import os
from pathlib import Path
import stat
import tempfile
from statistics import median

from .media import Limits, MediaError, Tools, decode_and_extract, discover_tools, png_dimensions, probe_video, select_frames
from .records import (
    PIPELINE_VERSION, SCHEMA_VERSION, Diagnostic, DuplicateGroup, FrameReference,
    InventoryError, ProcessingManifest, SourceInput, SourceRecord, VideoMetadata, VideoRecord,
    artifact_path_for, canonical_json, fingerprint, is_link, load_inventory, manifest_bytes,
    resolve_source_path, validate_frames, validate_video_metadata, video_id_for,
)


@dataclass(frozen=True)
class Config:
    input_root: Path
    inventory: Path
    output_root: Path
    ffprobe: str = "ffprobe"
    ffmpeg: str = "ffmpeg"
    max_frames_per_video: int = 5
    resume: bool = True
    limits: Limits = Limits()
    content_cache: bool = False


@dataclass(frozen=True)
class AuditResult:
    manifest_path: Path
    manifest: ProcessingManifest
    reused_videos: int


@dataclass(frozen=True)
class LocalSource:
    path: Path
    identity: os.stat_result


class SourceError(OSError):
    def __init__(self, code: str, retryable: bool = False):
        super().__init__(code)
        self.diagnostic = Diagnostic("inventory", code, retryable)


def _overlap(first: Path, second: Path) -> bool:
    return first.is_relative_to(second) or second.is_relative_to(first)


def _paths(config: Config) -> tuple[Path, Path, Path]:
    try:
        input_root = config.input_root.resolve(strict=True)
        inventory = config.inventory.resolve(strict=True)
        output = config.output_root.resolve()
    except (OSError, RuntimeError) as error:
        raise InventoryError("cannot resolve input, inventory, or output path") from error
    if not input_root.is_dir() or not inventory.is_file():
        raise InventoryError("input root must be a directory and inventory a file")
    if _overlap(input_root, output) or inventory.is_relative_to(output):
        raise InventoryError("output root overlaps the raw input root or inventory")
    if ".recut-data" in {part.casefold() for part in output.parts}:
        raise InventoryError("output cannot use .recut-data")
    if output.exists() and not output.is_dir():
        raise InventoryError("output root must be a directory")
    if type(config.max_frames_per_video) is not int or not 0 <= config.max_frames_per_video <= 64:
        raise InventoryError("max frames per video must be between 0 and 64")
    return input_root, inventory, output


def _identity(info: os.stat_result) -> tuple[int, ...]:
    return (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns)


def _unchanged(root: Path, source: SourceInput, local: LocalSource) -> None:
    try:
        path = resolve_source_path(root, source.relative_path)
        if path == local.path:
            current = path.stat()
            if (_identity(current) == _identity(local.identity)
                    and current.st_ctime_ns == local.identity.st_ctime_ns):
                return
    except (InventoryError, OSError):
        pass
    raise SourceError("SOURCE_CHANGED", True)


def _hash_source(path: Path, initial: os.stat_result, max_bytes: int) -> str:
    digest = sha256()
    size = 0
    with path.open("rb") as handle:
        # Windows path stat and descriptor stat can expose different ctime semantics.
        opened = os.fstat(handle.fileno())
        if _identity(opened) != _identity(initial):
            raise SourceError("SOURCE_CHANGED", True)
        while chunk := handle.read(1024 * 1024):
            size += len(chunk)
            if size > max_bytes or size > initial.st_size:
                raise SourceError("SOURCE_CHANGED", True)
            digest.update(chunk)
        final = os.fstat(handle.fileno())
        if (size != initial.st_size or _identity(final) != _identity(initial)
                or final.st_ctime_ns != opened.st_ctime_ns):
            raise SourceError("SOURCE_CHANGED", True)
    return digest.hexdigest()


def _inventory_source(root: Path, source: SourceInput, limits: Limits) -> tuple[SourceRecord, LocalSource | None]:
    try:
        path = resolve_source_path(root, source.relative_path)
        info = path.stat()
        if not stat.S_ISREG(info.st_mode):
            raise SourceError("SOURCE_NOT_REGULAR")
        if not 0 < info.st_size <= limits.max_file_bytes:
            raise SourceError("SOURCE_SIZE_LIMIT")
        local = LocalSource(path, info)
        digest = _hash_source(path, info, limits.max_file_bytes)
        _unchanged(root, source, local)
        return SourceRecord(source, digest, info.st_size, video_id_for(digest), "inventoried"), local
    except InventoryError:
        error = Diagnostic("inventory", "UNSAFE_SOURCE_PATH")
    except FileNotFoundError:
        error = Diagnostic("inventory", "SOURCE_MISSING", True)
    except SourceError as failure:
        error = failure.diagnostic
    except OSError:
        error = Diagnostic("inventory", "SOURCE_UNREADABLE", True)
    return SourceRecord(source, None, None, None, "failed", (error,)), None


def group_exact_duplicates(records: tuple[SourceRecord, ...]) -> dict[str, list[SourceRecord]]:
    """Return all content groups, including singletons, in canonical order."""
    groups: dict[str, list[SourceRecord]] = {}
    for record in sorted(records, key=lambda row: row.source.source_id):
        if record.content_sha256 is not None:
            groups.setdefault(record.content_sha256, []).append(record)
    return dict(sorted(groups.items()))


def _output_file(path: Path) -> None:
    if is_link(path) or (path.exists() and not path.is_file()):
        raise OSError(f"unsafe output file: {path.name}")


def _output_dir(path: Path) -> None:
    if is_link(path):
        raise OSError(f"linked output directory: {path.name}")
    path.mkdir(exist_ok=True)


@contextmanager
def _output_lock(root: Path):
    lock = root / ".audit.lock"
    _output_file(lock)
    with lock.open("a+b") as handle:
        if os.name == "nt":
            import msvcrt

            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        # Closing the handle releases the platform lock, including after process exit.
        yield


def _atomic_write(path: Path, data: bytes) -> None:
    _output_file(path)
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".publish-", delete=False) as handle:
        temporary = Path(handle.name)
        try:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
            handle.close()
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)


def _artifact_valid(path: Path, frame: FrameReference) -> bool:
    _output_file(path)
    try:
        # RGB PNGs emitted by this adapter fit within this bound, including container overhead.
        if (path.stat().st_size > frame.width * frame.height * 4 + 1024**2
                or png_dimensions(path) != (frame.width, frame.height)):
            return False
        with path.open("rb") as handle:
            return file_digest(handle, "sha256").hexdigest() == frame.sha256
    except (OSError, ValueError):
        return False


def _load_checkpoint(path: Path, output: Path, key: str, video_id: str, maximum: int,
                     limits: Limits) -> tuple[VideoMetadata, tuple[FrameReference, ...]] | None:
    _output_file(path)
    try:
        with path.open("rb") as handle:
            raw = handle.read(256 * 1024 + 1)
        if len(raw) > 256 * 1024:
            return None
        envelope = json.loads(raw)
        body = envelope["result"]
        if (envelope.keys() != {"result", "sha256"} or envelope["sha256"] != fingerprint(body)
                or body.keys() != {"key", "metadata", "frames"} or body["key"] != key
                or not isinstance(body["frames"], list)):
            return None
        metadata = VideoMetadata(**body["metadata"])
        frames = tuple(FrameReference(**row) for row in body["frames"])
        validate_video_metadata(metadata)
        validate_frames(frames, video_id, metadata)
        if (metadata.frame_count > limits.max_decoded_frames
                or max(metadata.width, metadata.height) > limits.max_dimension
                or metadata.width * metadata.height > limits.max_pixels
                or len(frames) > min(maximum, metadata.frame_count)
                or bool(frames) != bool(maximum)
                or not all(_artifact_valid(output / frame.artifact_path, frame) for frame in frames)):
            return None
    except (OSError, KeyError, TypeError, ValueError, RecursionError, AttributeError):
        return None
    return metadata, frames


def _process_video(local: LocalSource, source: SourceRecord, input_root: Path, output: Path,
                   tools: Tools, config: Config, digest: str, video_id: str, key: str,
                   checkpoint: Path) -> tuple[VideoMetadata, tuple[FrameReference, ...]]:
    probe = probe_video(local.path, tools, config.limits)
    picks = select_frames(probe, config.max_frames_per_video)
    with tempfile.TemporaryDirectory(dir=output, prefix=".stage-") as directory:
        frames = decode_and_extract(local.path, probe, picks, Path(directory), tools, config.limits)
        _unchanged(input_root, source.source, local)
        try:
            if _hash_source(local.path, local.identity, config.limits.max_file_bytes) != digest:
                raise SourceError("SOURCE_CHANGED", True)
        except OSError as error:
            raise SourceError("SOURCE_CHANGED", True) from error
        _unchanged(input_root, source.source, local)
        references = tuple(
            FrameReference(video_id, frame.ordinal, frame.pts, probe.metadata.time_base,
                           artifact_path_for(frame.sha256), frame.width, frame.height, frame.sha256)
            for frame in frames
        )
        validate_frames(references, video_id, probe.metadata)
        for frame, ref in zip(frames, references, strict=True):
            target = output / ref.artifact_path
            if not _artifact_valid(target, ref):
                os.replace(frame.path, target)
            if not _artifact_valid(target, ref):
                raise OSError("published PNG failed verification")
        body = {"key": key, "metadata": asdict(probe.metadata), "frames": [asdict(ref) for ref in references]}
        _atomic_write(checkpoint, canonical_json({"result": body, "sha256": fingerprint(body)}))
    return probe.metadata, references


def run_audit(config: Config) -> AuditResult:
    input_root, inventory, output = _paths(config)
    entries = load_inventory(inventory)
    tools = discover_tools(config.ffprobe, config.ffmpeg)
    configuration = {
        "schema_version": SCHEMA_VERSION, "pipeline_version": PIPELINE_VERSION, "tool_versions": tools.versions,
        "max_frames_per_video": config.max_frames_per_video, "limits": asdict(config.limits),
    }
    if config.content_cache:
        configuration["cache_identity"] = "content-1"
    config_digest = fingerprint(configuration)
    output.mkdir(parents=True, exist_ok=True)
    with _output_lock(output):
        _output_dir(output / "frames")
        _output_dir(output / "checkpoints")
        source_records = []
        local_sources = {}
        for entry in entries:
            record, local = _inventory_source(input_root, entry, config.limits)
            source_records.append(record)
            if local is not None:
                local_sources[entry.source_id] = local

        videos, references, duplicates = [], [], []
        reused = 0
        for digest, group in group_exact_duplicates(tuple(source_records)).items():
            source_ids = tuple(row.source.source_id for row in group)
            video_id = video_id_for(digest)
            if len(group) > 1:
                duplicates.append(DuplicateGroup(digest, source_ids))
            source = next((row for row in group if row.source.reference_analysis_allowed), None)
            if source is None:
                videos.append(VideoRecord(video_id, digest, source_ids, None, None, "not_run", "excluded",
                                          (Diagnostic("rights", "REFERENCE_ANALYSIS_NOT_ALLOWED"),)))
                continue
            source_id = source.source.source_id
            local = local_sources[source_id]
            key = fingerprint({"content_sha256": digest, "configuration_fingerprint": config_digest,
                               "source_id": None if config.content_cache else source_id})
            checkpoint = output / "checkpoints" / f"{key}.json"
            try:
                _unchanged(input_root, source.source, local)
                cached = (_load_checkpoint(checkpoint, output, key, video_id, config.max_frames_per_video,
                                           config.limits) if config.resume else None)
                if cached is not None:
                    _unchanged(input_root, source.source, local)
                    metadata, frames = cached
                    reused += 1
                else:
                    metadata, frames = _process_video(local, source, input_root, output, tools, config,
                                                      digest, video_id, key, checkpoint)
            except (MediaError, SourceError) as error:
                decode = error.decode_validation if isinstance(error, MediaError) else "not_run"
                videos.append(VideoRecord(video_id, digest, source_ids, source_id, None, decode,
                                          "failed", (error.diagnostic,)))
                continue
            videos.append(VideoRecord(video_id, digest, source_ids, source_id, metadata, "passed", "validated"))
            references.extend(frames)

        failed = any(row.status == "failed" for row in (*source_records, *videos))
        manifest = ProcessingManifest(tools.versions, config_digest, tuple(source_records), tuple(videos),
                                      tuple(references), tuple(duplicates), "partial" if failed else "passed")
        target = output / ("manifest.partial.json" if failed else "manifest.json")
        payload = manifest_bytes(manifest)
        _output_file(target)
        if not target.is_file() or target.stat().st_size != len(payload) or target.read_bytes() != payload:
            _atomic_write(target, payload)
    return AuditResult(target, manifest, reused)


@dataclass(frozen=True)
class VisualConfig:
    audit: Config
    sample_interval: Fraction = Fraction(2)
    max_overview_frames: int = 32
    scene_threshold: float = 10.0
    minimum_shot_seconds: Fraction = Fraction(1, 4)
    reviews: Path | None = None
    font_file: Path | None = None


def _motion(signals, probe, start: int, end: int):
    from .records import MotionEvidence

    within = [row.frame_difference for row in signals
              if start <= row.pts - probe.metadata.first_pts < end]
    # Exclude the incoming transition at the first frame of each interval.
    values = within[1:]
    if len(values) > 128:
        values = [values[n * (len(values) - 1) // 127] for n in range(128)]
    return MotionEvidence(len(values), median(values) if values else None, max(values) if values else None,
                          median(values) < 1.0 if values else None)


def _visual_reviews(path: Path | None) -> dict[str, dict]:
    from .records import VISUAL_SCHEMA_VERSION, BOUNDARY_REVIEW_VERSION, _unique_object

    if path is None:
        return {}
    with path.open("rb") as handle:
        payload = handle.read(4 * 1024**2 + 1)
    if len(payload) > 4 * 1024**2:
        raise InventoryError("review document exceeds 4 MiB")
    document = json.loads(payload, object_pairs_hook=_unique_object)
    if (not isinstance(document, dict) or document.keys() != {"schema_version", "videos"}
            or type(document["schema_version"]) is not int
            or document["schema_version"] not in (VISUAL_SCHEMA_VERSION, BOUNDARY_REVIEW_VERSION)
            or not isinstance(document["videos"], list)):
        raise InventoryError("invalid visual review document")
    reviews = {}
    for row in document["videos"]:
        if (not isinstance(row, dict) or not isinstance(row.get("video_id"), str)
                or row["video_id"] in reviews or "review_schema_version" in row):
            raise InventoryError("invalid or duplicate video review")
        reviews[row["video_id"]] = (
            {**row, "review_schema_version": BOUNDARY_REVIEW_VERSION}
            if document["schema_version"] == BOUNDARY_REVIEW_VERSION else row
        )
    return reviews


def _visual_result_valid(body: dict, output: Path, key: str) -> bool:
    from .records import ShotRecord, MotionEvidence, validate_shots

    try:
        if body["key"] != key:
            return False
        metadata = VideoMetadata(**body["metadata"])
        validate_video_metadata(metadata)
        content = body["source_content_sha256"]
        video_id = video_id_for(content)
        if body["video_id"] != video_id or not body["overview_frames"]:
            return False
        previous_ordinal, previous_pts = 0, metadata.first_pts
        for candidate in body["candidates"]:
            if (type(candidate["frame_ordinal"]) is not int
                    or not previous_ordinal < candidate["frame_ordinal"] < metadata.frame_count
                    or type(candidate["pts"]) is not int
                    or not previous_pts <= candidate["pts"] < metadata.first_pts + metadata.duration_ticks
                    or not 0 <= candidate["score"] <= 100
                    or candidate["disposition"] not in {"proposed", "suppressed_min_duration"}):
                return False
            previous_ordinal, previous_pts = candidate["frame_ordinal"], candidate["pts"]
        frames = tuple(FrameReference(**frame) for frame in body["overview_frames"])
        validate_frames(frames, video_id, metadata)
        shots = tuple(ShotRecord(**{
            **row, "reference_frame": FrameReference(**row["reference_frame"]) if row["reference_frame"] else None,
            "visual_evidence": MotionEvidence(**row["visual_evidence"]),
            "diagnostics": tuple(Diagnostic(**d) for d in row["diagnostics"]),
        }) for row in body["shots"])
        validate_shots(shots, content, metadata)
        for ref in (*frames, *(shot.reference_frame for shot in shots if shot.reference_frame)):
            if not _artifact_valid(output / ref.artifact_path, ref):
                return False
        sheet = body["contact_sheet"]
        if sheet["artifact_path"] != f"sheets/{sheet['sha256']}.png":
            return False
        path = output / sheet["artifact_path"]
        _output_file(path)
        with path.open("rb") as handle:
            if file_digest(handle, "sha256").hexdigest() != sheet["sha256"]:
                return False
        if png_dimensions(path) != tuple(sheet["dimensions"]):
            return False
        return True
    except (OSError, KeyError, TypeError, ValueError, AttributeError):
        return False


def _build_visual(local: LocalSource, source: SourceRecord, source_ids: tuple[str, ...], root: Path,
                  output: Path, tools: Tools, config: VisualConfig, font: Path, configuration: str,
                  key: str, review: dict | None) -> dict:
    from dataclasses import replace
    from .media import (temporal_signal, candidate_boundaries, reference_for_interval, overview_frames,
                        create_contact_sheet)
    from .records import (ShotRecord, shot_id_for, apply_shot_review, validate_shots)

    content = source.content_sha256
    probe = probe_video(local.path, tools, config.audit.limits)
    signals = temporal_signal(local.path, probe, tools, config.audit.limits)
    candidates = candidate_boundaries(signals, probe, config.scene_threshold, config.minimum_shot_seconds)
    cuts = [0, *(row.pts - probe.metadata.first_pts for row in candidates if row.disposition == "proposed"),
            probe.metadata.duration_ticks]
    proposals = tuple(ShotRecord(
        shot_id_for(content, probe.metadata.video_stream_index, start, end), source.video_id, content,
        start, end, probe.metadata.time_base, "automatic_proposal", "pending_review", None,
        _motion(signals, probe, start, end), (Diagnostic("review", "HUMAN_REVIEW_REQUIRED"),),
    ) for start, end in zip(cuts, cuts[1:]))
    analysis = fingerprint({"content": content, "stream": probe.metadata.video_stream_index,
                            "configuration": configuration, "candidates": [asdict(row) for row in candidates]})
    shots, targets = apply_shot_review(proposals, review, analysis, probe.metadata, probe.timestamps)
    overview = overview_frames(probe, config.sample_interval, config.max_overview_frames)
    approved_picks = {shot.shot_id: reference_for_interval(
        probe, shot.start_tick, shot.end_tick, targets[shot.shot_id])
        for shot in shots if shot.review_status == "approved"}
    picks = sorted(set(overview) | set(approved_picks.values()))
    extracted = {}
    with tempfile.TemporaryDirectory(dir=output, prefix=".visual-stage-") as directory:
        stage = Path(directory)
        for offset in range(0, len(picks), 64):
            batch = stage / str(offset)
            batch.mkdir()
            for frame in decode_and_extract(local.path, probe, tuple(picks[offset:offset + 64]),
                                            batch, tools, config.audit.limits):
                extracted[frame.ordinal] = frame
        overview_images = tuple(extracted[n] for n in overview)
        sheet_path = stage / "overview.png"
        label = "sha256-" + content if config.audit.content_cache else source.source.source_id
        labels = create_contact_sheet(overview_images, probe, label, content,
                                      sheet_path, tools, font, config.audit.limits)
        _unchanged(root, source.source, local)
        if _hash_source(local.path, local.identity, config.audit.limits.max_file_bytes) != content:
            raise SourceError("SOURCE_CHANGED", True)
        _unchanged(root, source.source, local)
        refs = {}
        for ordinal, frame in sorted(extracted.items()):
            ref = FrameReference(source.video_id, ordinal, frame.pts, probe.metadata.time_base,
                                 artifact_path_for(frame.sha256), frame.width, frame.height, frame.sha256)
            target = output / ref.artifact_path
            if not _artifact_valid(target, ref):
                _output_file(target)
                os.replace(frame.path, target)
            refs[ordinal] = ref
        with sheet_path.open("rb") as handle:
            sheet_hash = file_digest(handle, "sha256").hexdigest()
        sheet = {"artifact_path": f"sheets/{sheet_hash}.png", "sha256": sheet_hash,
                 "dimensions": png_dimensions(sheet_path), "labels": labels,
                 "geometry": "display sample aspect ratio and orthogonal rotation applied; contained without cropping"}
        _atomic_write(output / sheet["artifact_path"], sheet_path.read_bytes())
        shots = tuple(replace(
            shot, reference_frame=refs[approved_picks[shot.shot_id]] if shot.shot_id in approved_picks else None,
            visual_evidence=_motion(signals, probe, shot.start_tick, shot.end_tick),
            diagnostics=() if shot.review_status != "pending_review" else shot.diagnostics,
        ) for shot in shots)
        validate_shots(shots, content, probe.metadata)
    template = {
        "video_id": source.video_id, "source_content_sha256": content,
        "stream_index": probe.metadata.video_stream_index, "analysis_digest": analysis,
        "reviewer_id": None, "reviewed_at": None, "evidence_ref": None,
        "decisions": [{"proposal_id": shot.shot_id, "decision": "pending_review",
                       "start_tick": shot.start_tick, "end_tick": shot.end_tick, "target_tick": None}
                      for shot in proposals],
    }
    body = {
        "key": key, "video_id": source.video_id, "source_content_sha256": content, "source_ids": source_ids,
        "metadata": asdict(probe.metadata), "analysis_digest": analysis,
        "candidates": [asdict(row) for row in candidates], "shots": [asdict(row) for row in shots],
        "overview_frames": [asdict(refs[n]) for n in overview], "contact_sheet": sheet,
        "review_template": template, "applied_review": review,
        "warnings": [
            "Automatic boundaries require human review; gradual transitions and low-contrast cuts can be missed.",
            "Overview sampling can miss short shots. Inspect suppressed candidates and the original video.",
            "Frame-change evidence cannot distinguish camera/object motion, lighting or compression.",
        ],
        "sampling_capped": probe.metadata.duration_ticks * Fraction(probe.metadata.time_base) >
                           config.sample_interval * config.max_overview_frames,
    }
    return body


def run_visual_review(config: VisualConfig) -> dict:
    """Publish an additive visual v1 manifest, preserving every Phase 1 artifact."""
    from .records import (VISUAL_SCHEMA_VERSION, VISUAL_PIPELINE_VERSION, BOUNDARY_REVIEW_VERSION,
                          boundary_review_template)

    input_root, inventory, output = _paths(config.audit)
    if (not 0 < config.scene_threshold <= 100 or config.minimum_shot_seconds <= 0
            or config.sample_interval <= 0 or not 1 <= config.max_overview_frames <= 64):
        raise InventoryError("invalid visual sampling, threshold or duration")
    entries = load_inventory(inventory)
    reviews = _visual_reviews(config.reviews)
    tools = discover_tools(config.audit.ffprobe, config.audit.ffmpeg)
    if config.font_file is None:
        raise InventoryError("contact sheets require an explicit --font-file")
    font = config.font_file.resolve(strict=True)
    with font.open("rb") as handle:
        font_hash = file_digest(handle, "sha256").hexdigest()
    configuration_values = {
        "schema_version": VISUAL_SCHEMA_VERSION, "pipeline_version": VISUAL_PIPELINE_VERSION,
        "tools": tools.versions, "font_sha256": font_hash, "limits": asdict(config.audit.limits),
        "sample_interval": str(config.sample_interval), "max_overview_frames": config.max_overview_frames,
        "scene_threshold": config.scene_threshold, "minimum_shot_seconds": str(config.minimum_shot_seconds),
    }
    if config.audit.content_cache:
        configuration_values["cache_identity"] = "content-1"
    configuration = fingerprint(configuration_values)
    output.mkdir(parents=True, exist_ok=True)
    with _output_lock(output):
        if (output / "manifest.json").exists() or (output / "checkpoints").exists():
            raise InventoryError("visual output must be distinct from Phase 1 output")
        if config.reviews and config.reviews.resolve().is_relative_to(output):
            raise InventoryError("keep edited review input outside generated output")
        for name in ("frames", "sheets", "visual-checkpoints"):
            _output_dir(output / name)
        sources, locals_by_id = [], {}
        for entry in entries:
            source, local = _inventory_source(input_root, entry, config.audit.limits)
            sources.append(source)
            if local:
                locals_by_id[entry.source_id] = local
        groups = group_exact_duplicates(tuple(sources))
        if set(reviews) - {video_id_for(content) for content in groups}:
            raise InventoryError("review refers to an unknown or changed source hash")
        results, failures, reused = [], [], 0
        for content, group in groups.items():
            source_ids = tuple(row.source.source_id for row in group)
            source = next((row for row in group if row.source.reference_analysis_allowed), None)
            video_id = video_id_for(content)
            if source is None:
                failures.append({"video_id": video_id, "status": "excluded",
                                 "diagnostics": [asdict(Diagnostic("rights", "REFERENCE_ANALYSIS_NOT_ALLOWED"))]})
                continue
            review = reviews.get(video_id)
            key = fingerprint({"content": content,
                               "sources": None if config.audit.content_cache else [asdict(row.source) for row in group],
                               "configuration": configuration, "review": review})
            checkpoint = output / "visual-checkpoints" / f"{key}.json"
            local = locals_by_id[source.source.source_id]
            try:
                _unchanged(input_root, source.source, local)
                body = None
                if config.audit.resume and checkpoint.exists():
                    _output_file(checkpoint)
                    try:
                        with checkpoint.open("rb") as handle:
                            payload = handle.read(8 * 1024**2 + 1)
                        envelope = json.loads(payload) if len(payload) <= 8 * 1024**2 else {}
                        cached = envelope["result"]
                        if envelope["sha256"] == fingerprint(cached) and _visual_result_valid(cached, output, key):
                            body = cached
                    except (OSError, ValueError, KeyError, TypeError, RecursionError):
                        pass
                if body is None:
                    body = _build_visual(local, source, source_ids, input_root, output, tools, config, font,
                                         configuration, key, review)
                    if not _visual_result_valid(body, output, key):
                        raise ValueError("visual artifact validation failed")
                    _atomic_write(checkpoint, canonical_json({"result": body, "sha256": fingerprint(body)}))
                else:
                    reused += 1
                    if config.audit.content_cache:
                        body = {**body, "source_ids": source_ids}
                _unchanged(input_root, source.source, local)
                results.append(body)
            except (MediaError, SourceError, ValueError) as error:
                diagnostic = (error.diagnostic if isinstance(error, (MediaError, SourceError))
                              else Diagnostic("review", "INVALID_REVIEW_OR_VISUAL_RECORD"))
                failures.append({"video_id": video_id, "status": "failed",
                                 "diagnostics": [asdict(diagnostic)]})
        failed_sources = [row for row in sources if row.status == "failed"]
        shots = [shot for result in results for shot in result["shots"]]
        durations = [float((shot["end_tick"] - shot["start_tick"]) * Fraction(shot["time_base"])) for shot in shots]
        counts = {status: sum(shot["review_status"] == status for shot in shots)
                  for status in ("pending_review", "approved", "rejected")}
        report = {
            "unique_videos": len(groups), "processed": len(results), "unavailable_videos": failures,
            "source_failures": [asdict(row) for row in failed_sources], "shots": counts,
            "shot_seconds": {"minimum": min(durations) if durations else None,
                             "median": median(durations) if durations else None,
                             "maximum": max(durations) if durations else None,
                             "distribution": {"under_0.5": sum(d < 0.5 for d in durations),
                                              "0.5_to_1": sum(0.5 <= d < 1 for d in durations),
                                              "1_to_3": sum(1 <= d < 3 for d in durations),
                                              "3_to_10": sum(3 <= d < 10 for d in durations),
                                              "10_and_over": sum(d >= 10 for d in durations)}},
            "approved_references": sum(shot["reference_frame"] is not None for shot in shots),
            "motion": {"low_change_intervals": sum(shot["visual_evidence"]["low_change"] is True for shot in shots),
                       "insufficient_samples": sum(shot["visual_evidence"]["sample_count"] == 0 for shot in shots),
                       "limitation": "Change magnitude is measured; camera/object motion labels require further evidence."},
            "videos_requiring_review": [row["video_id"] for row in results
                                        if any(s["review_status"] == "pending_review" for s in row["shots"])],
            "per_video": [{"video_id": row["video_id"], "source_ids": row["source_ids"],
                           "proposed_shots": len(row["review_template"]["decisions"]),
                           "boundary_signals": len(row["candidates"]),
                           "suppressed": sum(c["disposition"] != "proposed" for c in row["candidates"]),
                           "overview_frames": len(row["overview_frames"]),
                           "sampling_capped": row["sampling_capped"]} for row in results],
        }
        manifest = {"schema_version": VISUAL_SCHEMA_VERSION, "pipeline_version": VISUAL_PIPELINE_VERSION,
                    "configuration_fingerprint": configuration, "configuration": configuration_values,
                    "tool_versions": tools.versions,
                    "source_records": [asdict(row) for row in sources], "videos": results,
                    "failures": failures, "validation_status": "partial" if failed_sources or failures else "passed"}
        # Keep a prior complete visual manifest when the current batch has failed items.
        name = "visual-manifest.partial.json" if manifest["validation_status"] == "partial" else "visual-manifest.json"
        for target, document in (
            ("visual-report.json", report),
            ("review-template.json", {"schema_version": VISUAL_SCHEMA_VERSION,
                                      "videos": [row["review_template"] for row in results]}),
            ("boundary-review-template.json", {
                "schema_version": BOUNDARY_REVIEW_VERSION,
                "videos": [boundary_review_template(row["review_template"], VideoMetadata(**row["metadata"]))
                           for row in results],
            }),
            (name, manifest),
        ):
            destination = output / target
            data = canonical_json(document)
            _output_file(destination)
            if not destination.exists() or destination.read_bytes() != data:
                _atomic_write(destination, data)
    return {"manifest": str(output / name), "reused": reused, "report": report,
            "validation_status": manifest["validation_status"]}
