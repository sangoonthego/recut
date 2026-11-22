from fractions import Fraction
from functools import cache
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from recut_dataset.media import (
    Limits, MediaError, _run, decode_and_extract, discover_tools, png_dimensions, probe_video, select_frames,
)

COLORS = (
    (240, 0, 0), (0, 200, 0), (0, 0, 180),
    (160, 150, 0), (0, 140, 130), (120, 0, 110),
)


@cache
def tools():
    return discover_tools()


def make_clip(path: Path, *, width: int = 64, height: int = 48, variable: bool = False,
              audio: bool = False, offset: str | None = None, repeat: int = 1) -> Path:
    command = [
        str(tools().ffmpeg), "-nostdin", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
        "-video_size", f"{width}x{height}", "-framerate", "10", "-i", "pipe:0",
    ]
    if audio:
        command += ["-f", "lavfi", "-i", "sine=frequency=400:duration=3",
                    "-map", "0:v:0", "-map", "1:a:0", "-c:a", "aac"]
    if variable:
        command += ["-vf", "setpts=N*N", "-fps_mode", "vfr"]
    if offset:
        command += ["-output_ts_offset", offset]
    command += ["-c:v", "libx264rgb", "-crf", "0", "-threads", "1", "-bf", "2",
                "-video_track_timescale", "1000", "-movflags", "+faststart", str(path)]
    pixels = b"".join(bytes(color) * (width * height) for color in COLORS * repeat)
    subprocess.run(command, input=pixels, capture_output=True, check=True, timeout=20)
    return path


class MediaTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="recut-media-")))
        self.staging = self.root / "staging"
        self.staging.mkdir()

    def assert_pixels(self, paths, width, height):
        for frame in paths:
            pixels = subprocess.run(
                [str(tools().ffmpeg), "-v", "error", "-i", str(frame.path),
                 "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"],
                check=True, capture_output=True, timeout=10,
            ).stdout
            self.assertEqual(pixels, bytes(COLORS[frame.ordinal % len(COLORS)]) * (width * height))
            self.assertEqual(png_dimensions(frame.path), (width, height))
            self.assertEqual(hashlib.sha256(frame.path.read_bytes()).hexdigest(), frame.sha256)

    def test_cfr_landscape_actual_pts_and_pixels(self):
        clip = make_clip(self.root / "cfr.mp4")
        probe = probe_video(clip, tools())
        self.assertEqual(probe.metadata.time_base, "1/1000")
        self.assertEqual(probe.metadata.average_frame_rate, "10/1")
        self.assertEqual(probe.timestamps, (0, 100, 200, 300, 400, 500))
        self.assertEqual(probe.metadata.duration_ticks, 600)
        picks = select_frames(probe, 3)
        self.assertEqual(picks, (1, 3, 5))
        self.assertEqual(select_frames(probe, 3), picks)
        self.assertEqual(select_frames(probe, 0), ())
        frames = decode_and_extract(clip, probe, picks, self.staging, tools())
        self.assertEqual([(f.ordinal, f.pts) for f in frames], [(1, 100), (3, 300), (5, 500)])
        self.assert_pixels(frames, 64, 48)

    def test_vfr_portrait_audio_nonzero_start_actual_pts_and_pixels(self):
        clip = make_clip(self.root / "vfr.mp4", width=48, height=64, variable=True, audio=True, offset="2.25")
        probe = probe_video(clip, tools())
        self.assertTrue(probe.metadata.has_audio)
        self.assertEqual(probe.metadata.first_pts, 2250)
        self.assertEqual(probe.timestamps, (2250, 2350, 2650, 3150, 3850, 4750))
        self.assertEqual((probe.metadata.width, probe.metadata.height), (48, 64))
        frames = decode_and_extract(clip, probe, select_frames(probe, 4), self.staging, tools())
        self.assertEqual([(f.ordinal, f.pts) for f in frames], [(2, 2650), (3, 3150), (4, 3850), (5, 4750)])
        self.assert_pixels(frames, 48, 64)

    def test_structurally_valid_clip_decodes_through_36_seconds_without_extraction(self):
        clip = make_clip(self.root / "long.mp4", repeat=60)
        probe = probe_video(clip, tools())
        self.assertEqual(probe.metadata.frame_count, 360)
        self.assertEqual(probe.metadata.duration_ticks * Fraction(probe.metadata.time_base), 36)
        self.assertEqual(decode_and_extract(clip, probe, (), self.staging, tools()), ())
        self.assertEqual(list(self.staging.iterdir()), [])

    def test_rotation_metadata_preserves_coded_image_geometry(self):
        original = make_clip(self.root / "original.mp4")
        rotated = self.root / "rotated.mp4"
        subprocess.run([str(tools().ffmpeg), "-nostdin", "-v", "error", "-display_rotation:v:0",
                        "90", "-i", str(original), "-c", "copy", str(rotated)],
                       check=True, capture_output=True, timeout=10)
        probe = probe_video(rotated, tools())
        self.assertEqual(probe.metadata.rotation_degrees, 90)
        frames = decode_and_extract(rotated, probe, (2,), self.staging, tools())
        self.assert_pixels(frames, 64, 48)

    def test_truncation_rejected_by_strict_decoder_and_probe(self):
        valid = make_clip(self.root / "valid.mp4")
        probe = probe_video(valid, tools())
        damaged = self.root / "truncated.mp4"
        raw = valid.read_bytes()
        damaged.write_bytes(raw[:-max(128, len(raw) // 6)])
        with self.assertRaises(MediaError):
            probe_video(damaged, tools())
        with self.assertRaises(MediaError) as ctx:
            decode_and_extract(damaged, probe, (1,), self.staging, tools())
        self.assertEqual(ctx.exception.diagnostic.stage, "decode")
        self.assertEqual(ctx.exception.decode_validation, "failed")

    def test_ambiguous_video_streams_are_rejected(self):
        original = make_clip(self.root / "original.mp4")
        multiple = self.root / "multiple.mp4"
        subprocess.run([str(tools().ffmpeg), "-nostdin", "-v", "error", "-i", str(original),
                        "-map", "0:v:0", "-map", "0:v:0", "-c", "copy", str(multiple)],
                       check=True, capture_output=True, timeout=10)
        with self.assertRaisesRegex(MediaError, "UNSUPPORTED_VIDEO_LAYOUT"):
            probe_video(multiple, tools())

    def test_resource_limits(self):
        clip = make_clip(self.root / "limits.mp4")
        for limits, code in ((Limits(max_decoded_frames=2), "FRAME_LIMIT"),
                             (Limits(max_dimension=32), "RESOLUTION_LIMIT"),
                             (Limits(max_file_bytes=1), "FILE_SIZE_LIMIT")):
            with self.subTest(limits=limits), self.assertRaisesRegex(MediaError, code):
                probe_video(clip, tools(), limits)

    def test_real_subprocess_timeout_and_nonzero_exit(self):
        with self.assertRaisesRegex(MediaError, "TOOL_TIMEOUT") as ctx:
            _run([sys.executable, "-B", "-c", "import time; time.sleep(15)"], "probe", 1)
        self.assertTrue(ctx.exception.diagnostic.retryable)
        with self.assertRaisesRegex(MediaError, "DECODE_FAILED"):
            _run([sys.executable, "-B", "-c", "raise SystemExit(7)"], "decode", 10)


def make_cut_clip(path: Path, *, variable: bool = False, constant: bool = False,
                  width: int = 64, height: int = 48) -> Path:
    colors = [0] * 4 + ([0] * 4 if constant else [255] * 4) + [0] * 4
    command = [str(tools().ffmpeg), "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
               "-s", f"{width}x{height}", "-r", "10", "-i", "pipe:0"]
    if variable:
        command += ["-vf", "setpts=N*N", "-fps_mode", "vfr", "-output_ts_offset", "2.25"]
    command += ["-c:v", "libx264rgb", "-crf", "0", "-threads", "1", "-video_track_timescale",
                "1000", str(path)]
    subprocess.run(command, input=b"".join(bytes([value]) * width * height * 3 for value in colors),
                   check=True, capture_output=True, timeout=20)
    return path


class VisualMediaTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="recut-visual-media-")))

    def test_hard_cuts_and_minimum_duration_suppression(self):
        from recut_dataset.media import temporal_signal, candidate_boundaries

        path = make_cut_clip(self.root / "cuts.mp4")
        probe = probe_video(path, tools())
        signals = temporal_signal(path, probe, tools())
        candidates = candidate_boundaries(signals, probe, 10, Fraction("0.1"))
        self.assertEqual([(row.frame_ordinal, row.pts) for row in candidates], [(4, 400), (8, 800)])
        self.assertTrue(all(row.disposition == "proposed" for row in candidates))
        suppressed = candidate_boundaries(signals, probe, 10, Fraction("0.6"))
        self.assertEqual([row.disposition for row in suppressed],
                         ["suppressed_min_duration", "suppressed_min_duration"])

    def test_vfr_cut_pts_and_no_change_signal(self):
        from recut_dataset.media import temporal_signal, candidate_boundaries

        path = make_cut_clip(self.root / "vfr.mp4", variable=True)
        probe = probe_video(path, tools())
        candidates = candidate_boundaries(temporal_signal(path, probe, tools()), probe, 10, Fraction("0.1"))
        self.assertEqual([(row.frame_ordinal, row.pts) for row in candidates], [(4, 3850), (8, 8650)])
        static = make_cut_clip(self.root / "static.mp4", constant=True)
        probe = probe_video(static, tools())
        self.assertEqual(candidate_boundaries(temporal_signal(static, probe, tools()), probe, 10, Fraction("0.1")), ())

    def test_contact_sheet_determinism_labels_and_geometry(self):
        from recut_dataset.media import create_contact_sheet, contact_labels, reference_for_interval

        font = Path("C:/Windows/Fonts/arial.ttf")
        for width, height in ((64, 48), (48, 64)):
            with self.subTest(size=(width, height)):
                path = make_cut_clip(self.root / f"{width}.mp4", width=width, height=height, variable=True)
                probe = probe_video(path, tools())
                stage = self.root / str(width)
                stage.mkdir()
                picks = (1, 4, 8)
                frames = decode_and_extract(path, probe, picks, stage, tools())
                self.assertEqual(contact_labels(probe, frames, "serum-004"),
                                 ("serum-004 0.100s", "serum-004 1.600s", "serum-004 6.400s"))
                first, second = self.root / f"sheet{width}a.png", self.root / f"sheet{width}b.png"
                create_contact_sheet(frames, probe, "serum-004", "a" * 64, first, tools(), font)
                create_contact_sheet(frames, probe, "serum-004", "a" * 64, second, tools(), font)
                self.assertEqual(first.read_bytes(), second.read_bytes())
                self.assertEqual(png_dimensions(first), (720, 340))
                # A 64x48 source contains into 240x180; a 48x64 source into 225x300.
                decoded = subprocess.run([str(tools().ffmpeg), "-v", "error", "-i", str(first),
                                          "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"],
                                         check=True, capture_output=True, timeout=10).stdout
                white = [n for n in range(300) if decoded[(n * 720 + 360) * 3] > 240]
                self.assertEqual(len(white), 180 if width == 64 else 300)
                override = reference_for_interval(probe, 0, 1600, 100)
                self.assertEqual(override, 1)
                with self.assertRaises(ValueError):
                    reference_for_interval(probe, 1, 2)
