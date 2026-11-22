"""Versioned inventory and canonical dataset records."""

from dataclasses import asdict, dataclass
from fractions import Fraction
from hashlib import sha256
import json
from pathlib import Path
import re

SCHEMA_VERSION = 1
PIPELINE_VERSION = "0.1.0"


class InventoryError(ValueError):
    """Invalid inventory or unsafe source path."""


@dataclass(frozen=True)
class SourceInput:
    source_id: str
    relative_path: str
    source_type: str
    source_ref: str
    rights_status: str
    reference_analysis_allowed: bool
    training_allowed: bool
    rights_evidence_ref: str | None = None


@dataclass(frozen=True)
class Diagnostic:
    stage: str
    code: str
    retryable: bool = False


@dataclass(frozen=True)
class SourceRecord:
    source: SourceInput
    content_sha256: str | None
    byte_length: int | None
    video_id: str | None
    status: str
    diagnostics: tuple[Diagnostic, ...] = ()


@dataclass(frozen=True)
class VideoMetadata:
    container_format: str
    duration_ticks: int
    codec: str
    width: int
    height: int
    fps: str | None
    average_frame_rate: str | None
    time_base: str
    video_stream_index: int
    frame_count: int
    first_pts: int
    rotation_degrees: int | None
    sample_aspect_ratio: str | None
    has_audio: bool


@dataclass(frozen=True)
class VideoRecord:
    video_id: str
    content_sha256: str
    source_ids: tuple[str, ...]
    processed_from_source_id: str | None
    metadata: VideoMetadata | None
    decode_validation: str
    status: str
    diagnostics: tuple[Diagnostic, ...] = ()


@dataclass(frozen=True)
class FrameReference:
    video_id: str
    frame_ordinal: int
    pts: int
    time_base: str
    artifact_path: str
    width: int
    height: int
    sha256: str


@dataclass(frozen=True)
class DuplicateGroup:
    content_sha256: str
    source_ids: tuple[str, ...]


@dataclass(frozen=True)
class ProcessingManifest:
    tool_versions: dict[str, dict[str, str]]
    configuration_fingerprint: str
    source_records: tuple[SourceRecord, ...]
    video_records: tuple[VideoRecord, ...]
    frame_references: tuple[FrameReference, ...]
    duplicate_groups: tuple[DuplicateGroup, ...]
    validation_status: str
    schema_version: int = SCHEMA_VERSION
    pipeline_version: str = PIPELINE_VERSION


def canonical_json(document: object) -> bytes:
    return (json.dumps(document, sort_keys=True, ensure_ascii=True, allow_nan=False,
                       separators=(",", ":")) + "\n").encode("utf-8")


def fingerprint(document: object) -> str:
    return sha256(canonical_json(document)).hexdigest()


def safe_relative_path(value: str) -> bool:
    return isinstance(value, str) and all(
        part not in {"", ".", ".."}
        and not re.search(r'[<>:"\\|?*\x00-\x1f\ud800-\udfff]', part)
        and not part.endswith((".", " "))
        and not re.fullmatch(r"(?i:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])", part.split(".")[0].rstrip())
        for part in value.split("/")
    )


def is_link(path: Path) -> bool:
    return path.is_symlink() or path.is_junction()


def resolve_source_path(root: Path, relative_path: str) -> Path:
    """Reject linked path components, including Windows directory junctions."""
    if not safe_relative_path(relative_path):
        raise InventoryError("invalid source relative_path")
    path = root
    for part in relative_path.split("/"):
        path = path / part
        if is_link(path):
            raise InventoryError("source path contains a symbolic link or junction")
    resolved = path.resolve()
    if not resolved.is_relative_to(root):
        raise InventoryError("source path escapes input root")
    return resolved


def _unique_object(pairs: list[tuple[str, object]]) -> dict:
    result = dict(pairs)
    if len(result) != len(pairs):
        raise InventoryError("duplicate JSON property")
    return result


def load_inventory(path: Path) -> tuple[SourceInput, ...]:
    try:
        with path.open("rb") as handle:
            raw = handle.read(4 * 1024 * 1024 + 1)
        if len(raw) > 4 * 1024 * 1024:
            raise InventoryError("inventory exceeds 4 MiB")
        document = json.loads(raw, object_pairs_hook=_unique_object)
    except (OSError, UnicodeError, ValueError, RecursionError) as error:
        raise InventoryError("cannot read a valid JSON inventory") from error
    if (not isinstance(document, dict) or document.keys() != {"schema_version", "sources"}
            or type(document["schema_version"]) is not int
            or document["schema_version"] != SCHEMA_VERSION
            or not isinstance(document["sources"], list) or not document["sources"]):
        raise InventoryError("expected schema_version 1 and a nonempty sources array")

    seen = set()
    sources = []
    for item in document["sources"]:
        try:
            if not isinstance(item, dict):
                raise TypeError("source must be an object")
            source = SourceInput(**item)
            validate_source(source)
        except (TypeError, ValueError) as error:
            raise InventoryError(f"invalid source entry at index {len(sources)}: {error}") from error
        if source.source_id in seen:
            raise InventoryError(f"duplicate source_id: {source.source_id}")
        seen.add(source.source_id)
        sources.append(source)
    return tuple(sorted(sources, key=lambda source: source.source_id))


def validate_source(source: SourceInput) -> None:
    if not isinstance(source.source_id, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}", source.source_id):
        raise ValueError("invalid source_id")
    if not safe_relative_path(source.relative_path) or not source.relative_path.lower().endswith(".mp4"):
        raise ValueError("relative_path must be a safe relative MP4 path")
    if source.source_type not in ("local_file", "tiktok_download", "tiktok_recording", "other"):
        raise ValueError("invalid source_type")
    if source.rights_status not in ("unknown", "confirmed", "restricted", "denied"):
        raise ValueError("invalid rights_status")
    references = (source.source_ref,)
    if source.rights_evidence_ref is not None:
        references += (source.rights_evidence_ref,)
    for value in references:
        if not isinstance(value, str) or not value.strip() or len(value) > 2048 or any(ord(char) < 32 for char in value):
            raise ValueError("invalid provenance or evidence reference")
    if type(source.reference_analysis_allowed) is not bool or type(source.training_allowed) is not bool:
        raise ValueError("permission fields must be boolean")
    if source.rights_status == "denied" and (source.reference_analysis_allowed or source.training_allowed):
        raise ValueError("denied rights conflict with explicit permissions")
    if source.training_allowed and (source.rights_status != "confirmed" or not source.rights_evidence_ref):
        raise ValueError("training permission requires confirmed rights and an evidence reference")


def is_digest(value: object) -> bool:
    return isinstance(value, str) and re.fullmatch(r"[a-f0-9]{64}", value) is not None


def video_id_for(content_sha256: str) -> str:
    return "sha256:" + content_sha256


def artifact_path_for(digest: str) -> str:
    return f"frames/{digest}.png"


def validate_video_metadata(metadata: VideoMetadata) -> None:
    for number in (metadata.width, metadata.height, metadata.duration_ticks, metadata.frame_count):
        if type(number) is not int or number < 1:
            raise ValueError("invalid positive metadata integer")
    if type(metadata.video_stream_index) is not int or metadata.video_stream_index < 0:
        raise ValueError("invalid stream index")
    if (type(metadata.first_pts) is not int or type(metadata.has_audio) is not bool
            or metadata.rotation_degrees is not None and type(metadata.rotation_degrees) is not int):
        raise ValueError("invalid timestamp, rotation or audio flag")
    for value in (metadata.container_format, metadata.codec):
        if not isinstance(value, str) or not value:
            raise ValueError("invalid format or codec")
    for rate in (metadata.fps, metadata.average_frame_rate, metadata.sample_aspect_ratio, metadata.time_base):
        if rate is not None and (
            not isinstance(rate, str) or not re.fullmatch(r"[0-9]+/[1-9][0-9]*", rate) or Fraction(rate) <= 0
        ):
            raise ValueError("invalid rational")
    if metadata.time_base is None:
        raise ValueError("missing time base")


def validate_frames(frames: tuple[FrameReference, ...], video_id: str,
                    metadata: VideoMetadata) -> None:
    previous_ordinal, previous_pts = -1, metadata.first_pts
    for frame in frames:
        if (frame.video_id != video_id or not is_digest(frame.sha256)
                or type(frame.frame_ordinal) is not int or not previous_ordinal < frame.frame_ordinal < metadata.frame_count
                or type(frame.pts) is not int
                or not previous_pts <= frame.pts < metadata.first_pts + metadata.duration_ticks
                or frame.time_base != metadata.time_base
                or type(frame.width) is not int or type(frame.height) is not int
                or (frame.width, frame.height) != (metadata.width, metadata.height)
                or frame.artifact_path != artifact_path_for(frame.sha256)):
            raise ValueError("invalid frame identity, timing, dimensions or artifact path")
        previous_ordinal, previous_pts = frame.frame_ordinal, frame.pts


def validate_manifest(manifest: ProcessingManifest) -> None:
    if (manifest.schema_version != SCHEMA_VERSION or manifest.pipeline_version != PIPELINE_VERSION
            or not is_digest(manifest.configuration_fingerprint)
            or manifest.tool_versions.keys() != {"ffprobe", "ffmpeg"}
            or any(info.keys() != {"version", "sha256"} or not isinstance(info["version"], str)
                   or not info["version"] or not is_digest(info["sha256"])
                   for info in manifest.tool_versions.values())):
        raise ValueError("invalid manifest header")
    source_ids = [record.source.source_id for record in manifest.source_records]
    if source_ids != sorted(set(source_ids)):
        raise ValueError("invalid manifest source ordering")
    group_members: dict[str, list[SourceRecord]] = {}
    for record in manifest.source_records:
        validate_source(record.source)
        if record.status == "inventoried":
            if (not is_digest(record.content_sha256) or type(record.byte_length) is not int or record.byte_length < 1
                    or record.video_id != video_id_for(record.content_sha256) or record.diagnostics):
                raise ValueError("invalid inventoried source")
            group_members.setdefault(record.content_sha256, []).append(record)
        elif (record.status != "failed" or record.content_sha256 is not None or record.byte_length is not None
              or record.video_id is not None or not record.diagnostics):
            raise ValueError("invalid failed source")
    expected_duplicates = tuple(
        DuplicateGroup(content, tuple(row.source.source_id for row in group))
        for content, group in sorted(group_members.items()) if len(group) > 1
    )
    if manifest.duplicate_groups != expected_duplicates:
        raise ValueError("invalid duplicate groups")
    if [video.content_sha256 for video in manifest.video_records] != sorted(group_members):
        raise ValueError("invalid video inventory")
    frames_by_video: dict[str, list[FrameReference]] = {}
    for frame in manifest.frame_references:
        frames_by_video.setdefault(frame.video_id, []).append(frame)
    for video in manifest.video_records:
        group = group_members[video.content_sha256]
        eligible = {row.source.source_id for row in group if row.source.reference_analysis_allowed}
        frames = frames_by_video.pop(video.video_id, [])
        if video.video_id != video_id_for(video.content_sha256) or video.source_ids != tuple(
            row.source.source_id for row in group
        ):
            raise ValueError("invalid video lineage")
        if video.status == "validated":
            if (video.decode_validation != "passed" or video.metadata is None
                    or video.processed_from_source_id not in eligible or video.diagnostics):
                raise ValueError("invalid validated video")
            validate_video_metadata(video.metadata)
            validate_frames(tuple(frames), video.video_id, video.metadata)
        elif frames or video.metadata is not None or not video.diagnostics:
            raise ValueError("invalid unvalidated video")
        elif video.status == "excluded":
            if eligible or video.decode_validation != "not_run" or video.processed_from_source_id is not None:
                raise ValueError("invalid excluded video")
        elif (video.status != "failed" or video.decode_validation not in {"not_run", "failed", "passed"}
              or video.processed_from_source_id not in eligible):
            raise ValueError("invalid failed video")
    if frames_by_video or list(manifest.frame_references) != sorted(
            manifest.frame_references, key=lambda frame: (frame.video_id, frame.frame_ordinal)):
        raise ValueError("unlinked or unsorted frame references")
    failed = any(record.status == "failed" for record in (*manifest.source_records, *manifest.video_records))
    if manifest.validation_status != ("partial" if failed else "passed"):
        raise ValueError("invalid validation summary")


def manifest_bytes(manifest: ProcessingManifest) -> bytes:
    validate_manifest(manifest)
    return canonical_json(asdict(manifest))


def read_manifest(path: Path) -> ProcessingManifest:
    """Load canonical acquisition records through their existing invariant validator."""
    if path.stat().st_size > 32 * 1024**2:
        raise InventoryError("manifest exceeds 32 MiB")
    body = json.loads(path.read_bytes(), object_pairs_hook=_unique_object)
    body["source_records"] = tuple(SourceRecord(
        **{**row, "source": SourceInput(**row["source"]),
           "diagnostics": tuple(Diagnostic(**d) for d in row["diagnostics"])}) for row in body["source_records"])
    body["video_records"] = tuple(VideoRecord(
        **{**row, "source_ids": tuple(row["source_ids"]),
           "metadata": VideoMetadata(**row["metadata"]) if row["metadata"] else None,
           "diagnostics": tuple(Diagnostic(**d) for d in row["diagnostics"])}) for row in body["video_records"])
    body["frame_references"] = tuple(FrameReference(**row) for row in body["frame_references"])
    body["duplicate_groups"] = tuple(DuplicateGroup(row["content_sha256"], tuple(row["source_ids"]))
                                     for row in body["duplicate_groups"])
    manifest = ProcessingManifest(**body)
    validate_manifest(manifest)
    return manifest


# Visual manifests are additive. Phase 1 schema/version and checkpoint bytes stay valid.
# A changed visual wire format requires a new visual schema version and explicit migration.
VISUAL_SCHEMA_VERSION = 1
VISUAL_PIPELINE_VERSION = "visual-1.0.0"
BOUNDARY_REVIEW_VERSION = 2


@dataclass(frozen=True)
class BoundaryCandidate:
    frame_ordinal: int
    pts: int
    score: float
    disposition: str


@dataclass(frozen=True)
class MotionEvidence:
    sample_count: int
    median_difference: float | None
    maximum_difference: float | None
    low_change: bool | None
    method: str = "bounded-within-interval-scd-mafd"
    limitation: str = "Pixel change includes lighting, object/camera motion and compression; no motion class inferred."


@dataclass(frozen=True)
class ShotRecord:
    shot_id: str
    video_id: str
    source_content_sha256: str
    start_tick: int
    end_tick: int
    time_base: str
    boundary_origin: str
    review_status: str
    reference_frame: FrameReference | None
    visual_evidence: MotionEvidence
    diagnostics: tuple[Diagnostic, ...] = ()


def shot_id_for(content: str, stream: int, start: int, end: int) -> str:
    return "shot:" + fingerprint([content, stream, start, end])


def validate_shots(shots: tuple[ShotRecord, ...], content: str, metadata: VideoMetadata) -> None:
    import math

    validate_video_metadata(metadata)
    if not is_digest(content) or not shots:
        raise ValueError("shots require content identity and at least one interval")
    ids = set()
    approved_end = 0
    for shot in shots:
        if (shot.source_content_sha256 != content or shot.video_id != video_id_for(content)
                or shot.time_base != metadata.time_base
                or type(shot.start_tick) is not int or type(shot.end_tick) is not int
                or not 0 <= shot.start_tick < shot.end_tick <= metadata.duration_ticks
                or shot.shot_id != shot_id_for(content, metadata.video_stream_index, shot.start_tick, shot.end_tick)
                or shot.shot_id in ids or shot.review_status not in {"pending_review", "approved", "rejected"}
                or shot.boundary_origin not in {"automatic_proposal", "human_approved", "human_adjusted", "human_added"}):
            raise ValueError("invalid shot identity, interval or review state")
        ids.add(shot.shot_id)
        evidence = shot.visual_evidence
        if (type(evidence.sample_count) is not int or not 0 <= evidence.sample_count <= 128
                or any(value is not None and (type(value) not in (int, float) or
                       not math.isfinite(value) or not 0 <= value <= 100)
                       for value in (evidence.median_difference, evidence.maximum_difference))
                or bool(evidence.sample_count) != (evidence.median_difference is not None)
                or bool(evidence.sample_count) != (evidence.maximum_difference is not None)):
            raise ValueError("invalid bounded motion evidence")
        if shot.review_status == "approved":
            if (shot.start_tick < approved_end or shot.reference_frame is None
                    or shot.boundary_origin not in {"human_approved", "human_adjusted", "human_added"}):
                raise ValueError("approved shot overlaps or lacks a reference")
            approved_end = shot.end_tick
        if shot.reference_frame is not None:
            validate_frames((shot.reference_frame,), shot.video_id, metadata)
            relative_pts = shot.reference_frame.pts - metadata.first_pts
            if not shot.start_tick <= relative_pts < shot.end_tick:
                raise ValueError("reference frame falls outside half-open shot interval")


def apply_shot_review(proposals: tuple[ShotRecord, ...], review: dict | None, analysis_digest: str,
                      metadata: VideoMetadata, timestamps: tuple[int, ...] | None = None
                      ) -> tuple[tuple[ShotRecord, ...], dict[str, int | None]]:
    """Apply explicit decisions. Return reference targets only for approved intervals."""
    from dataclasses import replace
    from datetime import datetime

    if review is None:
        return proposals, {}
    if review.get("review_schema_version") == BOUNDARY_REVIEW_VERSION:
        return _apply_boundary_review(proposals, review, analysis_digest, metadata, timestamps)
    expected = {"video_id", "source_content_sha256", "stream_index", "analysis_digest",
                "reviewer_id", "reviewed_at", "evidence_ref", "decisions"}
    if (not isinstance(review, dict) or review.keys() != expected or not proposals
            or review["video_id"] != proposals[0].video_id
            or review["source_content_sha256"] != proposals[0].source_content_sha256
            or type(review["stream_index"]) is not int or review["stream_index"] != metadata.video_stream_index
            or review["analysis_digest"] != analysis_digest or not isinstance(review["decisions"], list)):
        raise ValueError("stale or malformed video review")
    decisions = {}
    for row in review["decisions"]:
        if (not isinstance(row, dict) or row.keys() != {
                "proposal_id", "decision", "start_tick", "end_tick", "target_tick"}
                or not isinstance(row["proposal_id"], str) or row["proposal_id"] in decisions
                or not isinstance(row["decision"], str)):
            raise ValueError("invalid or duplicate review decision")
        decisions[row["proposal_id"]] = row
    if set(decisions) != {shot.shot_id for shot in proposals}:
        raise ValueError("review must account for every current proposal")
    changed = any(row["decision"] != "pending_review" for row in decisions.values())
    if changed:
        if any(not isinstance(review[key], str) or not review[key].strip() or len(review[key]) > 2048
               for key in ("reviewer_id", "reviewed_at", "evidence_ref")):
            raise ValueError("review decisions require reviewer, date and evidence")
        if datetime.fromisoformat(review["reviewed_at"].replace("Z", "+00:00")).tzinfo is None:
            raise ValueError("review timestamp must include timezone")
    result, targets = [], {}
    approved_end = 0
    for shot in proposals:
        row = decisions[shot.shot_id]
        decision = row["decision"]
        if decision not in {"pending_review", "approve", "reject", "adjust"}:
            raise ValueError("unknown review decision")
        start, end = row["start_tick"], row["end_tick"]
        if (type(start) is not int or type(end) is not int
                or not 0 <= start < end <= metadata.duration_ticks):
            raise ValueError("invalid reviewed interval")
        if decision != "adjust" and (start, end) != (shot.start_tick, shot.end_tick):
            raise ValueError("changed interval requires an adjust decision")
        approved = decision in {"approve", "adjust"}
        target = row["target_tick"]
        if target is not None and (not approved or type(target) is not int or not start <= target < end):
            raise ValueError("invalid reference target")
        if approved:
            if start < approved_end:
                raise ValueError("approved review intervals overlap or are out of order")
            approved_end = end
        updated = replace(
            shot, shot_id=shot_id_for(shot.source_content_sha256, metadata.video_stream_index, start, end),
            start_tick=start, end_tick=end,
            review_status="approved" if approved else ("rejected" if decision == "reject" else "pending_review"),
            boundary_origin="human_adjusted" if decision == "adjust" else (
                "human_approved" if decision == "approve" else "automatic_proposal"),
        )
        result.append(updated)
        if approved:
            targets[updated.shot_id] = target
    return tuple(result), targets


def boundary_review_template(legacy: dict, metadata: VideoMetadata) -> dict:
    """Convert an unchanged v1 proposal template into an unapproved v2 boundary template."""
    return {
        **{key: legacy[key] for key in (
            "video_id", "source_content_sha256", "stream_index", "analysis_digest",
            "reviewer_id", "reviewed_at", "evidence_ref",
        )},
        "time_base": metadata.time_base,
        "review_status": "pending_review",
        "boundary_decisions": [
            {"proposal_id": row["proposal_id"], "decision": "pending_review", "tick": row["start_tick"]}
            for row in legacy["decisions"][1:]
        ],
        "manual_boundaries": [], "reference_targets": [],
    }


def _apply_boundary_review(proposals: tuple[ShotRecord, ...], review: dict, analysis_digest: str,
                           metadata: VideoMetadata, timestamps: tuple[int, ...] | None
                           ) -> tuple[tuple[ShotRecord, ...], dict[str, int | None]]:
    """V2 reviews internal starts. Rejection removes a boundary; accepted starts partition the source.

    V1 interval decisions retain their original semantics in apply_shot_review.
    V2 ticks are relative to metadata.first_pts and use the exact source time_base.
    """
    from datetime import datetime
    from collections import Counter

    expected = {"review_schema_version", "video_id", "source_content_sha256", "stream_index",
                "analysis_digest", "time_base", "reviewer_id", "reviewed_at", "evidence_ref",
                "boundary_decisions", "manual_boundaries", "reference_targets", "review_status"}
    if (review.keys() != expected or type(review["review_schema_version"]) is not int or not proposals
            or review["video_id"] != proposals[0].video_id
            or review["source_content_sha256"] != proposals[0].source_content_sha256
            or not is_digest(review["source_content_sha256"])
            or type(review["stream_index"]) is not int or review["stream_index"] != metadata.video_stream_index
            or review["analysis_digest"] != analysis_digest or review["time_base"] != metadata.time_base):
        raise ValueError("stale or malformed boundary review")
    if review["review_status"] not in ("pending_review", "completed"):
        raise ValueError("invalid video review status")
    validate_shots(proposals, review["source_content_sha256"], metadata)
    if (timestamps is None or len(timestamps) != metadata.frame_count or not timestamps
            or timestamps[0] != metadata.first_pts
            or any(type(tick) is not int for tick in timestamps)
            or tuple(sorted(timestamps)) != timestamps
            or timestamps[-1] >= metadata.first_pts + metadata.duration_ticks):
        raise ValueError("boundary review requires the verified source PTS timeline")
    # A duplicated PTS cannot identify the incoming frame uniquely.
    counts = Counter(pts - metadata.first_pts for pts in timestamps)
    frame_ticks = {tick for tick, count in counts.items() if count == 1}
    if (proposals[0].start_tick != 0 or proposals[-1].end_tick != metadata.duration_ticks
            or any(a.end_tick != b.start_tick for a, b in zip(proposals, proposals[1:]))):
        raise ValueError("boundary review requires contiguous source proposals")
    for field in ("boundary_decisions", "manual_boundaries", "reference_targets"):
        if not isinstance(review[field], list):
            raise ValueError("boundary review collections must be arrays")
    original = {shot.shot_id: shot.start_tick for shot in proposals[1:]}
    seen_ids = set()
    effective: dict[int, str] = {}
    complete = True
    changed = False
    for row in review["boundary_decisions"]:
        if (not isinstance(row, dict) or row.keys() != {"proposal_id", "decision", "tick"}
                or not isinstance(row["proposal_id"], str) or row["proposal_id"] not in original
                or row["proposal_id"] in seen_ids or not isinstance(row["decision"], str)
                or row["decision"] not in {"pending_review", "approve", "reject", "adjust"}):
            raise ValueError("invalid or conflicting original boundary decision")
        seen_ids.add(row["proposal_id"])
        tick, decision = row["tick"], row["decision"]
        if type(tick) is not int or (decision != "adjust" and tick != original[row["proposal_id"]]):
            raise ValueError("changed boundary requires an adjust decision")
        if not 0 < tick < metadata.duration_ticks or tick not in frame_ticks:
            raise ValueError("boundary is outside the internal source frame timeline")
        complete &= decision != "pending_review"
        changed |= decision != "pending_review"
        if decision == "reject":
            continue
        if tick in effective:
            raise ValueError("duplicate effective boundary")
        effective[tick] = "human_adjusted" if decision == "adjust" else "human_approved"
    if seen_ids != set(original):
        raise ValueError("every original internal boundary requires a decision")
    manual_ticks = set()
    for row in review["manual_boundaries"]:
        if (not isinstance(row, dict) or row.keys() != {"tick", "decision", "transition_type", "reason"}
                or not isinstance(row["decision"], str)
                or row["decision"] not in {"pending_review", "approve", "reject"}
                or row["transition_type"] != "abrupt_cut"
                or not isinstance(row["reason"], str) or not row["reason"].strip()
                or len(row["reason"]) > 2048):
            raise ValueError("manual boundary requires a decision, abrupt-cut type and reason")
        tick, decision = row["tick"], row["decision"]
        if type(tick) is not int or not 0 < tick < metadata.duration_ticks or tick not in frame_ticks:
            raise ValueError("manual boundary does not match an internal source frame PTS")
        if tick in manual_ticks or tick in original.values():
            raise ValueError("duplicate or conflicting manual boundary; review the existing proposal")
        manual_ticks.add(tick)
        complete &= decision != "pending_review"
        changed |= decision != "pending_review"
        if decision != "approve":
            continue
        if tick in effective:
            raise ValueError("duplicate effective boundary")
        effective[tick] = "human_added"
    if review["review_status"] == "completed" and not complete:
        raise ValueError("completed video review contains pending boundary decisions")
    complete &= review["review_status"] == "completed"
    # Explicit completion also handles a source with no internal boundaries.
    if changed or complete or review["manual_boundaries"]:
        for field in ("reviewer_id", "reviewed_at", "evidence_ref"):
            value = review[field]
            if (not isinstance(value, str) or not value.strip() or len(value) > 2048
                    or any(ord(char) < 32 for char in value)):
                raise ValueError("boundary review requires reviewer identity, timestamp and evidence")
        if datetime.fromisoformat(review["reviewed_at"].replace("Z", "+00:00")).tzinfo is None:
            raise ValueError("review timestamp must include timezone")
    cuts = [0, *sorted(effective), metadata.duration_ticks]
    targets_by_interval = {}
    for row in review["reference_targets"]:
        if (not isinstance(row, dict) or row.keys() != {"start_tick", "end_tick", "target_tick"}
                or any(type(row[key]) is not int for key in row)):
            raise ValueError("invalid reviewed reference target")
        interval = (row["start_tick"], row["end_tick"])
        if (not complete or interval in targets_by_interval
                or interval not in set(zip(cuts, cuts[1:]))
                or not interval[0] <= row["target_tick"] < interval[1]):
            raise ValueError("reference target must identify one approved reviewed interval")
        targets_by_interval[interval] = row["target_tick"]
    shots, targets = [], {}
    content, video_id = proposals[0].source_content_sha256, proposals[0].video_id
    for start, end in zip(cuts, cuts[1:]):
        origins = {effective.get(start), effective.get(end)}
        origin = ("human_added" if "human_added" in origins else
                  "human_adjusted" if "human_adjusted" in origins else
                  "human_approved" if complete else "automatic_proposal")
        shot = ShotRecord(
            shot_id_for(content, metadata.video_stream_index, start, end), video_id, content,
            start, end, metadata.time_base, origin, "approved" if complete else "pending_review", None,
            MotionEvidence(0, None, None, None),
            () if complete else (Diagnostic("review", "HUMAN_REVIEW_REQUIRED"),),
        )
        shots.append(shot)
        if complete:
            targets[shot.shot_id] = targets_by_interval.get((start, end))
    return tuple(shots), targets
