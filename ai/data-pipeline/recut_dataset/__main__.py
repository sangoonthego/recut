"""Command-line entrypoint for the local reference dataset."""

import argparse
import json
import os
from fractions import Fraction
from pathlib import Path
import sys

from .cli import IDEP_COMMANDS, dispatch_idep_command, register_idep_subcommands
from .media import Limits, MediaError
from .acquisition import run_discovery
from .records import InventoryError
from .workflow import Config, VisualConfig, run_audit, run_visual_review


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="ReCut dataset engineering foundation (IDEP) and local reference video tools."
    )
    commands = parser.add_subparsers(dest="command", required=True)
    register_idep_subcommands(commands)
    expansion = commands.add_parser("expand-temporal", help="Register visual acceptance and prepare CPU temporal candidates")
    expansion.add_argument("--config", type=Path, required=True)
    expansion.add_argument("--output-root", type=Path, required=True)
    quality = commands.add_parser("review-clips", help="CPU evidence and review-only Beauty shortlist")
    quality.add_argument("--snapshot", type=Path, required=True)
    quality.add_argument("--corpus-root", type=Path, required=True)
    quality.add_argument("--output-root", type=Path, required=True)
    quality.add_argument("--font-file", type=Path, required=True)
    quality.add_argument("--observations", type=Path)
    quality.add_argument("--maximum", type=int, default=30)
    quality.add_argument("--per-source", type=int, default=3)
    decisions = commands.add_parser("import-clip-decisions", help="Import explicit human clip decisions; no training publication")
    decisions.add_argument("--review-package", type=Path, required=True)
    decisions.add_argument("--decisions", type=Path, required=True)
    decisions.add_argument("--output", type=Path, required=True)
    decisions.add_argument("--human-reviewer", required=True)
    curate = commands.add_parser("curate", help="CPU corpus screening, review-only candidate snapshots and gap counts")
    curate.add_argument("--config", type=Path, required=True)
    curate.add_argument("--output-root", type=Path, required=True)
    curate.add_argument("--selection", type=Path)
    training = commands.add_parser("prepare-training", help="Incremental CPU cache and immutable training snapshot")
    training.add_argument("--selection", type=Path, required=True)
    training.add_argument("--cache-root", type=Path, required=True)
    training.add_argument("--output-root", type=Path, required=True)
    training.add_argument("--ffprobe", default="ffprobe")
    training.add_argument("--ffmpeg", default="ffmpeg")
    ltx = commands.add_parser("prepare-ltx", help="Export pinned trainer configs and four-profile inference commands; no GPU execution")
    ltx.add_argument("--snapshot", type=Path, required=True)
    ltx.add_argument("--output-root", type=Path, required=True)
    ltx.add_argument("--upstream-root", type=Path, required=True)
    ltx.add_argument("--model-root", type=Path, required=True)
    ltx.add_argument("--product-image", type=Path, required=True)
    ltx.add_argument("--gpu-cache-root", type=Path)
    ltx.add_argument("--solricks-strength", type=float, default=0.45, help="Experimental COMBINED strength; standalone remains 0.85")
    ltx.add_argument("--recut-strength", type=float, default=0.55, help="Experimental COMBINED ReCut strength")
    ltx.add_argument("--lock", type=Path, default=Path(__file__).resolve().parents[1] / "configs/ltx23-upstream.json")
    cache_check = commands.add_parser("certify-ltx-cache", help="Seal existing GPU artifacts after the pinned official --check; no encoding/training")
    cache_check.add_argument("--preflight", type=Path, required=True)
    cache_check.add_argument("--lock", type=Path, default=Path(__file__).resolve().parents[1] / "configs/ltx23-upstream.json")
    discovery = commands.add_parser("discover", help="Resolve official Vimeo metadata and optionally acquire authorized media")
    discovery.add_argument("--seeds", type=Path, required=True)
    discovery.add_argument("--candidate-urls", type=Path, help="Versioned URL catalog from supported web search")
    discovery.add_argument("--output-root", type=Path, required=True)
    discovery.add_argument("--acquire", action="store_true", help="Download only explicitly authorized official API files")
    discovery.add_argument("--cpu-preprocess", action="store_true", help="After acquisition, cache CPU shot proposals and overview frames; no human approval")
    discovery.add_argument("--font-file", type=Path, help="Explicit font for CPU overview contact sheets")
    discovery.add_argument("--resume", action=argparse.BooleanOptionalAction, default=True)
    discovery.add_argument("--search", action=argparse.BooleanOptionalAction, default=True)
    discovery.add_argument("--ffprobe", default="ffprobe")
    discovery.add_argument("--ffmpeg", default="ffmpeg")
    defaults = Limits()
    for name in ("audit", "visual-review"):
        command = commands.add_parser(name)
        command.add_argument("--input-root", type=Path, required=True)
        command.add_argument("--inventory", type=Path, required=True)
        command.add_argument("--output-root", type=Path, required=True)
        command.add_argument("--ffprobe", default="ffprobe")
        command.add_argument("--ffmpeg", default="ffmpeg")
        command.add_argument("--resume", action=argparse.BooleanOptionalAction, default=True)
        command.add_argument("--timeout-seconds", type=int, default=defaults.timeout_seconds)
        command.add_argument("--max-file-bytes", type=int, default=defaults.max_file_bytes)
        command.add_argument("--max-dimension", type=int, default=defaults.max_dimension)
        command.add_argument("--max-pixels", type=int, default=defaults.max_pixels)
        command.add_argument("--max-decoded-frames", type=int, default=defaults.max_decoded_frames)
        if name == "audit":
            command.add_argument("--max-frames-per-video", type=int, default=5, help="0–64 PNGs per video")
        else:
            command.add_argument("--sample-interval", type=Fraction, default=Fraction(2), help="Seconds between overview samples")
            command.add_argument("--max-overview-frames", type=int, default=32)
            command.add_argument("--scene-threshold", type=float, default=10.0, help="FFmpeg scdet score, 0–100")
            command.add_argument("--minimum-shot-seconds", type=Fraction, default=Fraction(1, 4))
            command.add_argument("--reviews", type=Path)
            command.add_argument("--font-file", type=Path, required=True)
    args = parser.parse_args(argv)
    if args.command in IDEP_COMMANDS:
        return dispatch_idep_command(args)
    if args.command == "expand-temporal":
        from .expansion import run_expansion
        try:
            result = run_expansion(args.config, args.output_root)
            print(json.dumps(result, sort_keys=True))
            return int(bool(result["failures"]))
        except (OSError, ValueError, KeyError, TypeError, MediaError) as error:
            print(f"temporal expansion failed: {error}", file=sys.stderr)
            return 2
    if args.command in {"review-clips", "import-clip-decisions"}:
        from .quality_review import run_review, import_decisions
        try:
            if args.command == "review-clips":
                result = run_review(args.snapshot, args.corpus_root, args.output_root, args.font_file,
                    observations_file=args.observations, maximum=args.maximum, per_source=args.per_source)
            else:
                result = import_decisions(args.review_package, args.decisions, args.output,
                                          human_reviewer=args.human_reviewer)
            print(json.dumps(result, sort_keys=True))
            return int(result.get("status") == "partial")
        except (OSError, ValueError, KeyError, TypeError, MediaError) as error:
            print(f"clip review failed: {error}", file=sys.stderr)
            return 2
    if args.command == "curate":
        from .curation import curate_corpus
        try:
            result = curate_corpus(args.config, args.output_root, selection_file=args.selection)
            print(json.dumps(result, sort_keys=True))
            return int(result["status"] == "partial")
        except (OSError, ValueError, KeyError, TypeError, MediaError) as error:
            print(f"curation failed: {error}", file=sys.stderr)
            return 2
    if args.command in {"prepare-training", "prepare-ltx", "certify-ltx-cache"}:
        try:
            if args.command == "prepare-training":
                from .training import prepare_training
                result = prepare_training(args.selection, args.cache_root, args.output_root,
                                          ffprobe=args.ffprobe, ffmpeg=args.ffmpeg)
            elif args.command == "prepare-ltx":
                from .ltx import prepare_ltx
                result = prepare_ltx(args.snapshot, args.output_root, args.upstream_root, args.model_root,
                                     args.product_image, lock_file=args.lock, gpu_cache_root=args.gpu_cache_root,
                                     solricks_strength=args.solricks_strength, recut_strength=args.recut_strength)
            else:
                from .ltx import certify_gpu_cache
                result = certify_gpu_cache(args.preflight, lock_file=args.lock)
            print(json.dumps(result, sort_keys=True))
            return int(result.get("status") == "partial")
        except (OSError, ValueError, KeyError, TypeError, MediaError) as error:
            print(f"{args.command} failed: {error}", file=sys.stderr)
            return 2
    if args.command == "discover":
        try:
            result = run_discovery(args.seeds, args.output_root, candidate_urls=args.candidate_urls,
                                   token=os.environ.get("VIMEO_ACCESS_TOKEN"), acquire_media=args.acquire,
                                   resume=args.resume, search=args.search, ffprobe=args.ffprobe, ffmpeg=args.ffmpeg,
                                   cpu_preprocess=args.cpu_preprocess, font_file=args.font_file)
        except (OSError, ValueError, KeyError, MediaError) as error:
            print(f"discovery failed: {type(error).__name__}", file=sys.stderr)
            return 2
        print(json.dumps(result, sort_keys=True))
        return int(result["metadata_available"] < result["unique_candidates"] or result["download_failures"] > 0
                   or result["reference_corpus_status"] == "partial" or result["cpu_preprocessing"]["status"] == "partial")
    try:
        limits = Limits(args.max_file_bytes, args.max_dimension, args.max_pixels,
                        args.max_decoded_frames, args.timeout_seconds)
    except ValueError as error:
        print(str(error), file=sys.stderr)
        return 2
    try:
        config = Config(
            args.input_root, args.inventory, args.output_root, args.ffprobe, args.ffmpeg,
            getattr(args, "max_frames_per_video", 5), args.resume, limits,
        )
        if args.command == "visual-review":
            result = run_visual_review(VisualConfig(
                config, args.sample_interval, args.max_overview_frames, args.scene_threshold,
                args.minimum_shot_seconds, args.reviews, args.font_file,
            ))
            report = result["report"]
            print(f"Manifest: {result['manifest']}")
            print(f"Videos: {report['processed']}/{report['unique_videos']}, reused: {result['reused']}, "
                  f"shots: {report['shots']}, failed/excluded: {len(report['unavailable_videos'])}")
            return int(result["validation_status"] == "partial")
        result = run_audit(config)
    except (InventoryError, MediaError) as error:
        print(str(error), file=sys.stderr)
        return 2
    except (OSError, ValueError) as error:
        print(f"audit failed: {error}", file=sys.stderr)
        return 3

    failed_sources = sum(record.status == "failed" for record in result.manifest.source_records)
    failed_videos = sum(record.status == "failed" for record in result.manifest.video_records)
    print(f"Manifest: {result.manifest_path}")
    print(f"Sources: {len(result.manifest.source_records)}, videos: {len(result.manifest.video_records)}, "
          f"frames: {len(result.manifest.frame_references)}, reused: {result.reused_videos}, "
          f"source failures: {failed_sources}, video failures: {failed_videos}")
    return int(result.manifest.validation_status == "partial")


if __name__ == "__main__":
    raise SystemExit(main())
