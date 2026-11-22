"""Bounded local video probing, strict decoding and exact frame selection."""

from bisect import bisect_left
from dataclasses import dataclass
from fractions import Fraction
from hashlib import file_digest
import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
from threading import Thread

from .records import Diagnostic, VideoMetadata, validate_video_metadata


@dataclass(frozen=True)
class Limits:
    max_file_bytes: int = 2 * 1024**3
    max_dimension: int = 4096
    max_pixels: int = 4096 * 2160
    max_decoded_frames: int = 30_000
    timeout_seconds: int = 180

    def __post_init__(self) -> None:
        for value in (self.max_file_bytes, self.max_dimension, self.max_pixels,
                      self.max_decoded_frames, self.timeout_seconds):
            if type(value) is not int or value < 1:
                raise ValueError("media limits must be positive integers")


class MediaError(RuntimeError):
    def __init__(self, stage: str, code: str, retryable: bool = False,
                 decode_validation: str = "not_run"):
        super().__init__(f"{stage}: {code}")
        self.diagnostic = Diagnostic(stage, code, retryable)
        self.decode_validation = decode_validation


@dataclass(frozen=True)
class Tools:
    ffprobe: Path
    ffmpeg: Path
    versions: dict[str, dict[str, str]]


@dataclass(frozen=True)
class Probe:
    metadata: VideoMetadata
    timestamps: tuple[int, ...]


@dataclass(frozen=True)
class ExtractedFrame:
    ordinal: int
    pts: int
    path: Path
    width: int
    height: int
    sha256: str


def _run(command: list[str], stage: str, timeout: int, *, cwd: Path | None = None,
         frame_limit: int | None = None, env: dict[str, str] | None = None) -> tuple[bytes, bytes]:
    """Drain both pipes concurrently and stop on timeout or oversized tool output."""
    decode_validation = "failed" if stage == "decode" else "not_run"
    try:
        child = subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE, cwd=cwd, env=env)
    except OSError as error:
        raise MediaError(stage, "TOOL_START_FAILED", True, decode_validation) from error
    errors = []
    stdout, stderr = bytearray(), bytearray()

    def drain(pipe, target: bytearray, capacity: int, count_frames: bool = False) -> None:
        frames = 0
        try:
            with pipe:
                read = pipe.readline if count_frames else pipe.read1
                while block := read(65536):
                    if len(target) + len(block) > capacity:
                        errors.append("TOOL_OUTPUT_LIMIT")
                        child.kill()
                        return
                    if count_frames and block.startswith(b"frame|"):
                        frames += 1
                        if frames > frame_limit:
                            errors.append("FRAME_LIMIT")
                            child.kill()
                            return
                    target.extend(block)
        except OSError:
            errors.append("TOOL_PIPE_FAILED")
            child.kill()

    with child:
        readers = (
            Thread(target=drain, args=(child.stdout, stdout, 16 * 1024**2, frame_limit is not None)),
            Thread(target=drain, args=(child.stderr, stderr, 32 * 1024**2)),
        )
        for reader in readers:
            reader.start()
        try:
            child.wait(timeout=timeout)
        except subprocess.TimeoutExpired as error:
            child.kill()
            raise MediaError(stage, "TOOL_TIMEOUT", True, decode_validation) from error
        except BaseException:
            child.kill()
            raise
        finally:
            child.wait()
            for reader in readers:
                reader.join()
    if errors:
        code = next(code for code in ("FRAME_LIMIT", "TOOL_OUTPUT_LIMIT", "TOOL_PIPE_FAILED") if code in errors)
        raise MediaError(stage, code, code == "TOOL_PIPE_FAILED", decode_validation)
    if child.returncode:
        raise MediaError(stage, f"{stage.upper()}_FAILED", decode_validation=decode_validation)
    return bytes(stdout), bytes(stderr)


def discover_tools(ffprobe: str = "ffprobe", ffmpeg: str = "ffmpeg") -> Tools:
    paths = {}
    versions = {}
    for name, executable in (("ffprobe", ffprobe), ("ffmpeg", ffmpeg)):
        found = shutil.which(executable)
        if found is None:
            raise MediaError("toolchain", f"{name.upper()}_MISSING")
        path = Path(found).resolve(strict=True)
        stdout, _ = _run([str(path), "-version"], "toolchain", 10)
        version = stdout.decode("utf-8", errors="replace").partition("\n")[0].strip()
        if not version.startswith(name + " version "):
            raise MediaError("toolchain", f"{name.upper()}_INVALID")
        with path.open("rb") as handle:
            digest = file_digest(handle, "sha256").hexdigest()
        paths[name] = path
        versions[name] = {"version": version, "sha256": digest}
    return Tools(paths["ffprobe"], paths["ffmpeg"], versions)


def _ratio(value: str | None) -> str | None:
    if value in (None, "", "N/A", "0/0", "0:1", "0/1"):
        return None
    ratio = Fraction(value.replace(":", "/"))
    if ratio <= 0:
        raise ValueError("nonpositive ratio")
    return f"{ratio.numerator}/{ratio.denominator}"


def _dimension_ok(width: int, height: int, limits: Limits) -> bool:
    return (0 < width <= limits.max_dimension and 0 < height <= limits.max_dimension
            and width * height <= limits.max_pixels)


def probe_video(path: Path, tools: Tools, limits: Limits = Limits()) -> Probe:
    try:
        path = path.resolve(strict=True)
        size = path.stat().st_size
    except OSError as error:
        raise MediaError("probe", "SOURCE_UNREADABLE", True) from error
    if not 0 < size <= limits.max_file_bytes:
        raise MediaError("probe", "FILE_SIZE_LIMIT")
    base = [str(tools.ffprobe), "-v", "error", "-protocol_whitelist", "file", "-f", "mov",
            "-max_pixels", str(limits.max_pixels)]
    stdout, stderr = _run(
        [*base, "-show_entries",
         "format=format_name:stream=index,codec_name,codec_type,width,height,r_frame_rate,"
         "avg_frame_rate,time_base,start_pts,duration_ts,sample_aspect_ratio:"
         "stream_disposition=attached_pic:stream_tags=rotate:stream_side_data=rotation",
         "-of", "json", "-i", str(path)],
        "probe", limits.timeout_seconds,
    )
    if stderr.strip():
        raise MediaError("probe", "PROBE_FAILED")
    try:
        document = json.loads(stdout)
        container = document["format"]["format_name"]
        streams = document["streams"]
        videos = [stream for stream in streams if stream["codec_type"] == "video"
                  and not stream.get("disposition", {}).get("attached_pic", 0)]
        if "mp4" not in container.split(",") or len(videos) != 1:
            raise MediaError("probe", "UNSUPPORTED_VIDEO_LAYOUT")
        stream = videos[0]
        index, width, height = (int(stream[key]) for key in ("index", "width", "height"))
        if not _dimension_ok(width, height, limits):
            raise MediaError("probe", "RESOLUTION_LIMIT")
        rotations = [row["rotation"] for row in stream.get("side_data_list", []) if "rotation" in row]
        rotation = rotations[0] if rotations else stream.get("tags", {}).get("rotate")
        rates = (_ratio(stream.get("r_frame_rate")), _ratio(stream.get("avg_frame_rate")),
                 _ratio(stream.get("time_base")), _ratio(stream.get("sample_aspect_ratio")))
        if rates[2] is None:
            raise ValueError("missing time base")
    except (KeyError, TypeError, ValueError, ZeroDivisionError) as error:
        raise MediaError("probe", "INVALID_STREAM_METADATA") from error

    observations, stderr = _run(
        [*base, "-select_streams", str(index), "-show_frames",
         "-show_entries", "frame=pts,duration,width,height", "-of", "compact", "-i", str(path)],
        "probe", limits.timeout_seconds, frame_limit=limits.max_decoded_frames,
    )
    if stderr.strip():
        # This probe enumerates decoded frames, so decoder errors can surface before the strict pass.
        raise MediaError("probe", "FRAME_PROBE_FAILED", decode_validation="failed")
    timestamps = []
    final_duration = None
    try:
        for line in observations.decode("ascii", errors="replace").splitlines():
            if not line.startswith("frame|"):
                continue
            fields = dict(field.split("=", 1) for field in line.split("|")[1:] if "=" in field)
            if (int(fields["width"]), int(fields["height"])) != (width, height):
                raise MediaError("probe", "VARIABLE_FRAME_DIMENSIONS")
            pts = int(fields["pts"])
            if timestamps and pts < timestamps[-1]:
                raise ValueError("nonmonotonic PTS")
            timestamps.append(pts)
            final_duration = int(fields["duration"]) if fields.get("duration") not in (None, "N/A") else None
        if not timestamps or len(timestamps) > limits.max_decoded_frames:
            raise ValueError("invalid decoded frame count")
        first, last = timestamps[0], timestamps[-1]
        if final_duration is not None and final_duration > 0:
            end = last + final_duration
        else:
            end = int(stream["start_pts"]) + int(stream["duration_ts"])
            if end <= last:
                raise ValueError("unresolved end time")
        metadata = VideoMetadata(
            container, end - first, stream["codec_name"], width, height,
            rates[0], rates[1], rates[2], index, len(timestamps), first,
            int(rotation) if rotation is not None else None, rates[3],
            any(row["codec_type"] == "audio" for row in streams),
        )
        validate_video_metadata(metadata)
    except (KeyError, TypeError, ValueError) as error:
        raise MediaError("probe", "INVALID_FRAME_TIMELINE") from error
    return Probe(metadata, tuple(timestamps))


def select_frames(probe: Probe, maximum: int) -> tuple[int, ...]:
    """Sample timeline-bin centers, choosing the nearest PTS and deduplicating ordinals."""
    if type(maximum) is not int or not 0 <= maximum <= 64:
        raise ValueError("maximum reference frames must be between 0 and 64")
    count = min(maximum, len(probe.timestamps))
    if count == len(probe.timestamps):
        return tuple(range(count))
    indices = set()
    for index in range(count):
        target = probe.metadata.first_pts + Fraction((2 * index + 1) * probe.metadata.duration_ticks, 2 * count)
        insertion = bisect_left(probe.timestamps, target)
        candidates = [ordinal for ordinal in (insertion - 1, insertion) if 0 <= ordinal < len(probe.timestamps)]
        nearest = min(candidates, key=lambda ordinal: (abs(probe.timestamps[ordinal] - target), ordinal))
        indices.add(bisect_left(probe.timestamps, probe.timestamps[nearest]))
    return tuple(sorted(indices))


def png_dimensions(path: Path) -> tuple[int, int]:
    with path.open("rb") as handle:
        header = handle.read(24)
    if len(header) != 24 or header[:16] != b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR":
        raise ValueError("invalid PNG header")
    return struct.unpack(">II", header[16:24])


def _checked_trace(log: bytes, tag: bytes, expected: tuple[int, ...], metadata: VideoMetadata) -> bool:
    prefix = rb"\[showinfo@" + tag + rb" @ [^\]]+\][^\r\n]*?"
    clocks = re.findall(prefix + rb"config in time_base:\s*(\d+/\d+)", log)
    if clocks != [metadata.time_base.encode("ascii")]:
        return False
    events = re.findall(prefix + rb"\bn:\s*(\d+)\s+pts:\s*(-?\d+)\s+pts_time:[^\r\n]+?\bs:(\d+)x(\d+)", log)
    return len(events) == len(expected) and all(
        tuple(map(int, row)) == (ordinal, pts, metadata.width, metadata.height)
        for ordinal, (row, pts) in enumerate(zip(events, expected))
    )


def decode_and_extract(path: Path, probe: Probe, picks: tuple[int, ...], staging: Path,
                       tools: Tools, limits: Limits = Limits()) -> tuple[ExtractedFrame, ...]:
    if (len(picks) > 64 or tuple(sorted(set(picks))) != picks
            or any(type(index) is not int or not 0 <= index < len(probe.timestamps) for index in picks)):
        raise ValueError("invalid selected frame ordinals")
    metadata = probe.metadata
    try:
        source = str(path.resolve(strict=True))
    except OSError as error:
        raise MediaError("decode", "SOURCE_UNREADABLE", True, "failed") from error
    filters = "showinfo@source=checksum=0"
    if picks:
        filters += r",select=" + "+".join(rf"eq(n\,{index})" for index in picks)
        filters += ",showinfo@picked=checksum=0"
    command = [
        str(tools.ffmpeg), "-nostdin", "-nostats", "-loglevel", "level+info", "-xerror",
        "-protocol_whitelist", "file", "-copyts", "-noautorotate", "-threads", "1",
        "-f", "mov", "-max_pixels", str(limits.max_pixels), "-err_detect", "explode", "-i", source,
        "-filter_threads", "1",
        "-map", f"0:{metadata.video_stream_index}", "-an", "-sn", "-dn", "-vf", filters,
        "-fps_mode", "passthrough",
    ]
    if picks:
        command += ["-n", "-c:v", "png", "-pix_fmt", "rgb24", "-threads", "1",
                    "-f", "image2", "-start_number", "1", "frame-%05d.png"]
    else:
        command += ["-f", "null", "-"]
    _, log = _run(command, "decode", limits.timeout_seconds, cwd=staging)
    if (re.search(rb"\[(?:error|fatal|panic)\]", log)
            or not _checked_trace(log, b"source", probe.timestamps, metadata)):
        raise MediaError("decode", "DECODE_TIMELINE_MISMATCH", decode_validation="failed")
    if not picks:
        return ()
    expected = tuple(probe.timestamps[index] for index in picks)
    staged_names = [f"frame-{index:05d}.png" for index in range(1, len(picks) + 1)]
    if (not _checked_trace(log, b"picked", expected, metadata)
            or sorted(entry.name for entry in staging.iterdir()) != staged_names):
        raise MediaError("extract", "FRAME_CORRESPONDENCE_FAILED", decode_validation="passed")
    extracted = []
    try:
        for name, ordinal, pts in zip(staged_names, picks, expected, strict=True):
            frame = staging / name
            width, height = png_dimensions(frame)
            if (width, height) != (metadata.width, metadata.height):
                raise ValueError("PNG dimensions do not match source")
            with frame.open("rb") as handle:
                digest = file_digest(handle, "sha256").hexdigest()
            extracted.append(ExtractedFrame(ordinal, pts, frame, width, height, digest))
    except (OSError, ValueError) as error:
        raise MediaError("extract", "INVALID_FRAME_ARTIFACT", True, "passed") from error
    return tuple(extracted)


@dataclass(frozen=True)
class TemporalSignal:
    frame_ordinal: int
    pts: int
    scene_score: float
    frame_difference: float


def temporal_signal(path: Path, probe: Probe, tools: Tools,
                    limits: Limits = Limits()) -> tuple[TemporalSignal, ...]:
    """Decode all frames for cut proposals. Retain numeric evidence, never video pixels."""
    command = [
        str(tools.ffmpeg), "-nostdin", "-v", "error", "-xerror", "-copyts", "-noautorotate",
        "-protocol_whitelist", "file", "-threads", "1", "-f", "mov",
        "-max_pixels", str(limits.max_pixels), "-err_detect", "explode", "-i", str(path),
        "-map", f"0:{probe.metadata.video_stream_index}", "-an", "-sn", "-dn",
        "-filter_threads", "1", "-vf", "scdet,metadata=mode=print:file=-",
        "-fps_mode", "passthrough", "-f", "null", "-",
    ]
    output, errors = _run(command, "scene", limits.timeout_seconds)
    if errors.strip():
        raise MediaError("scene", "SCENE_DECODE_FAILED")
    events = re.findall(
        rb"frame:(\d+)\s+pts:(-?\d+)[^\n]*\n"
        rb"lavfi.scd.mafd=([0-9.]+)\r?\n"
        rb"lavfi.scd.score=([0-9.]+)", output,
    )
    signals = tuple(TemporalSignal(int(n), int(pts), float(score), float(difference))
                    for n, pts, difference, score in events)
    if (len(signals) != len(probe.timestamps)
            or any(row.frame_ordinal != n or row.pts != probe.timestamps[n]
                   or not 0 <= row.scene_score <= 100 or not 0 <= row.frame_difference <= 100
                   for n, row in enumerate(signals))):
        raise MediaError("scene", "SCENE_TIMELINE_MISMATCH")
    return signals


def candidate_boundaries(signals: tuple[TemporalSignal, ...], probe: Probe, threshold: float,
                         minimum_seconds: Fraction):
    from .records import BoundaryCandidate

    if not 0 < threshold <= 100 or minimum_seconds <= 0:
        raise ValueError("scene threshold and minimum duration must be positive")
    minimum_ticks = minimum_seconds / Fraction(probe.metadata.time_base)
    previous = probe.metadata.first_pts
    end = previous + probe.metadata.duration_ticks
    result = []
    for row in signals[1:]:
        if row.scene_score < threshold:
            continue
        accepted = row.pts - previous >= minimum_ticks and end - row.pts >= minimum_ticks
        result.append(BoundaryCandidate(row.frame_ordinal, row.pts, row.scene_score,
                                        "proposed" if accepted else "suppressed_min_duration"))
        if accepted:
            previous = row.pts
    return tuple(result)


def reference_for_interval(probe: Probe, start: int, end: int, target: int | None = None) -> int:
    """Choose a real in-interval frame nearest the central or reviewer-selected time."""
    first = probe.metadata.first_pts
    low = bisect_left(probe.timestamps, first + start)
    high = bisect_left(probe.timestamps, first + end)
    if low == high:
        raise ValueError("shot interval contains no source frame")
    desired = first + (Fraction(start + end, 2) if target is None else target)
    insertion = bisect_left(probe.timestamps, desired, low, high)
    candidates = [n for n in (insertion - 1, insertion) if low <= n < high]
    return min(candidates, key=lambda n: (abs(probe.timestamps[n] - desired), n))


def overview_frames(probe: Probe, interval_seconds: Fraction, maximum: int) -> tuple[int, ...]:
    """Use real PTS sampling with an explicit maximum; long videos report density limits."""
    if interval_seconds <= 0 or not 1 <= maximum <= 64:
        raise ValueError("invalid overview sampling density")
    from math import ceil

    count = min(maximum, max(1, ceil(probe.metadata.duration_ticks *
                                    Fraction(probe.metadata.time_base) / interval_seconds)))
    return select_frames(probe, count)


def contact_labels(probe: Probe, frames: tuple[ExtractedFrame, ...], source_id: str) -> tuple[str, ...]:
    return tuple(f"{source_id} {float((frame.pts - probe.metadata.first_pts) * Fraction(probe.metadata.time_base)):.3f}s"
                 for frame in frames)


def create_contact_sheet(frames: tuple[ExtractedFrame, ...], probe: Probe, source_id: str,
                         content_hash: str, output: Path, tools: Tools, font: Path,
                         limits: Limits = Limits()) -> tuple[str, ...]:
    if not frames or len(frames) > 64:
        raise ValueError("contact sheet requires 1–64 frames")
    # Inventory IDs are restricted to these characters, keeping filter labels literal.
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}", source_id):
        raise ValueError("invalid source identifier")
    labels = contact_labels(probe, frames, source_id)
    sar = Fraction(probe.metadata.sample_aspect_ratio or "1/1")
    rotation = (probe.metadata.rotation_degrees or 0) % 360
    if rotation not in {0, 90, 180, 270}:
        raise MediaError("sheet", "UNSUPPORTED_DISPLAY_ROTATION")
    orientation = {0: "", 90: "transpose=cclock,", 180: "hflip,vflip,", 270: "transpose=clock,"}[rotation]
    display_ratio = Fraction(probe.metadata.width, probe.metadata.height) * sar
    if rotation in {90, 270}:
        display_ratio = 1 / display_ratio
    # Compute the bounded display size directly, even for unusual sample aspect ratios.
    if display_ratio >= Fraction(240, 300):
        tile_width, tile_height = 240, max(1, round(240 / display_ratio))
    else:
        tile_width, tile_height = max(1, round(300 * display_ratio)), 300
    font_arg = font.resolve(strict=True).as_posix().replace(":", r"\:")
    command = [str(tools.ffmpeg), "-nostdin", "-v", "error", "-threads", "1"]
    for frame in frames:
        command += ["-i", str(frame.path)]
    filters = []
    for index, label in enumerate(labels):
        filters.append(
            f"[{index}:v]{orientation}scale={tile_width}:{tile_height},"
            f"pad=240:340:(ow-iw)/2:0:color=0x181818,setsar=1,"
            f"drawtext=fontfile='{font_arg}':text='{label}':fontsize=13:"
            f"fontcolor=white:x=5:y=305,"
            f"drawtext=fontfile='{font_arg}':text='{content_hash[:16]}':fontsize=12:"
            f"fontcolor=white:x=5:y=323[cell{index}]"
        )
    layout = "|".join(f"{(i % 4) * 240}_{(i // 4) * 340}" for i in range(len(frames)))
    inputs = "".join(f"[cell{i}]" for i in range(len(frames)))
    if len(frames) == 1:
        filters.append("[cell0]null[sheet]")
    else:
        filters.append(f"{inputs}xstack=inputs={len(frames)}:layout={layout}:fill=0x181818[sheet]")
    command += ["-filter_complex_threads", "1", "-filter_complex", ";".join(filters),
                "-map", "[sheet]", "-frames:v", "1", "-c:v", "png", "-threads", "1", "-n", str(output)]
    _, errors = _run(command, "sheet", limits.timeout_seconds)
    if errors.strip():
        raise MediaError("sheet", "CONTACT_SHEET_FAILED")
    png_dimensions(output)
    return labels


def normalize_clip(path: Path, probe: Probe, start_frame: int, end_frame: int,
                   output: Path, *, width: int, height: int, frames: int,
                   fps: Fraction, tools: Tools, limits: Limits = Limits()) -> tuple[Probe, dict]:
    """Extract decoded ordinals, preserve display geometry, and contain without cropping.

    The temporal policy keeps the head of the selected interval at the target FPS;
    it never stretches motion or freezes a short clip to manufacture enough frames.
    """
    if (type(start_frame) is not int or type(end_frame) is not int
            or not 0 <= start_frame < end_frame <= len(probe.timestamps)):
        raise ValueError("invalid half-open decoded-frame interval")
    if (any(type(n) is not int or n < 2 for n in (width, height, frames))
            or width % 2 or height % 2 or not _dimension_ok(width, height, limits)
            or frames > limits.max_decoded_frames or not 0 < fps <= 120):
        raise ValueError("invalid bounded normalization dimensions, frame count or FPS")
    metadata = probe.metadata
    end_pts = probe.timestamps[end_frame] if end_frame < len(probe.timestamps) else metadata.first_pts + metadata.duration_ticks
    duration = (end_pts - probe.timestamps[start_frame]) * Fraction(metadata.time_base)
    if duration < Fraction(frames, 1) / fps:
        raise ValueError("short clip: no frame duplication or time stretching is authorized")
    rotation = (metadata.rotation_degrees or 0) % 360
    if rotation not in {0, 90, 180, 270}:
        raise ValueError("unsupported display rotation")
    orientation = {0: "", 90: "transpose=cclock,", 180: "hflip,vflip,", 270: "transpose=clock,"}[rotation]
    ratio = Fraction(metadata.width, metadata.height) * Fraction(metadata.sample_aspect_ratio or "1/1")
    if rotation in {90, 270}:
        ratio = 1 / ratio
    # Even pixel dimensions are needed for yuv420p. Rounding is recorded, not a fill/stretch crop.
    if ratio >= Fraction(width, height):
        scaled_width, scaled_height = width, max(2, int(Fraction(width, 1) / ratio) // 2 * 2)
    else:
        scaled_width, scaled_height = max(2, int(height * ratio) // 2 * 2), height
    x, y = (width - scaled_width) // 2, (height - scaled_height) // 2
    filters = (f"trim=start_frame={start_frame}:end_frame={end_frame},setpts=PTS-STARTPTS,"
               f"{orientation}scale={scaled_width}:{scaled_height}:flags=lanczos,setsar=1,"
               f"pad={width}:{height}:{x}:{y}:color=black,"
               f"fps=fps={fps.numerator}/{fps.denominator}:start_time=0:round=near,trim=end_frame={frames}")
    command = [str(tools.ffmpeg), "-nostdin", "-v", "error", "-xerror", "-copyts", "-noautorotate",
               "-protocol_whitelist", "file", "-threads", "1", "-f", "mov", "-max_pixels", str(limits.max_pixels),
               "-err_detect", "explode", "-i", str(path.resolve(strict=True)), "-map", f"0:{metadata.video_stream_index}",
               "-an", "-sn", "-dn", "-filter_threads", "1", "-vf", filters,
               "-frames:v", str(frames), "-fps_mode", "cfr", "-c:v", "libx264", "-preset", "medium",
               "-crf", "18", "-pix_fmt", "yuv420p", "-threads", "1", "-map_metadata", "-1",
               "-fflags", "+bitexact", "-flags:v", "+bitexact", "-movflags", "+faststart", "-n", str(output)]
    _, errors = _run(command, "normalize", limits.timeout_seconds)
    if errors.strip():
        raise MediaError("normalize", "NORMALIZATION_FAILED")
    normalized = probe_video(output, tools, limits)
    result = normalized.metadata
    if ((result.width, result.height, result.frame_count) != (width, height, frames)
            or Fraction(result.average_frame_rate or "0") != fps or result.has_audio):
        raise MediaError("normalize", "NORMALIZED_CONTRACT_MISMATCH")
    decode_and_extract(output, normalized, (), output.parent, tools, limits)
    transform = {"policy": "contain_pad", "crop": None, "audio": "drop", "retime": False,
                 "temporal_policy": "head_window_no_retime", "source_start_frame": start_frame,
                 "source_end_frame_exclusive": end_frame, "source_start_pts": probe.timestamps[start_frame],
                 "source_end_pts_exclusive": end_pts, "source_time_base": metadata.time_base,
                 "source_interval_seconds": str(duration), "retained_seconds": str(Fraction(frames, 1) / fps),
                 "display_rotation_degrees": rotation, "source_display_aspect_ratio": str(ratio),
                 "scaled_dimensions": [scaled_width, scaled_height], "padding_offset": [x, y],
                 "output_dimensions": [width, height], "fps": str(fps), "frames": frames,
                 "filter": filters, "encoder": "libx264/crf18/yuv420p/single-thread"}
    return normalized, transform
