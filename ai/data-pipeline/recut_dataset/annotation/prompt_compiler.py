"""Deterministic compiler from validated structured annotations to FLUX Klein training instructions."""

from __future__ import annotations

from ..core.hashing import hash_bytes_sha256
from ..core.schemas import CreativeTheme, ProductCategory, SemanticRole
from .contracts import (
    CompiledTrainingInstruction,
    ImageAnnotationPayload,
    PairAnnotationPayload,
    ProductProfileAnnotationPayload,
    PromptCompilerConfig,
)

_ROLE_PHRASES: dict[SemanticRole, str] = {
    SemanticRole.HERO: "hero product photograph",
    SemanticRole.PACKAGING: "packaging showcase photograph",
    SemanticRole.HUMAN_CAMEO: "lifestyle product photograph with natural human interaction",
    SemanticRole.ARTISTIC: "artistic still-life product photograph",
    SemanticRole.TEXTURE: "close-up product and skincare texture photograph",
}

_THEME_PHRASES: dict[CreativeTheme, str] = {
    CreativeTheme.SCULPTURAL_LUXURY: "sculptural luxury",
    CreativeTheme.OPTICAL_ART: "optical art",
    CreativeTheme.BOTANICAL_EDITORIAL: "botanical editorial",
    CreativeTheme.ABSTRACT_LIQUID: "abstract liquid",
    CreativeTheme.CLINICAL_SCIENCE: "clinical science",
    CreativeTheme.MODERN_BOLD: "modern bold",
    CreativeTheme.HYBRID: "editorial hybrid",
    CreativeTheme.OTHER: "studio editorial",
    CreativeTheme.UNCLASSIFIED: "clean editorial",
}

_STATE_PHRASES: dict[str, str] = {
    "sealed_closed": "kept sealed and upright",
    "cap_removed": "with its cap removed",
    "dropper_drawn": "with the dropper drawn out",
    "dispensing_liquid": "dispensing product texture",
    "boxed": "presented alongside its retail carton",
    "swatch_displayed": "accompanied by a visible formula swatch",
    "mixed": "arranged in a multi-state display",
}

_CALIBRATED_STATE_PHRASES = {
    **_STATE_PHRASES,
    "sealed_closed": "with its closure on",
    "boxed": "shown in its retail carton",
}


def _humanize_tag(tag: str) -> str:
    return tag.replace("_", " ").replace("-", " ").strip()


def _join_phrases(items: list[str]) -> str:
    cleaned = [x for x in items if x]
    if not cleaned:
        return ""
    if len(cleaned) == 1:
        return cleaned[0]
    if len(cleaned) == 2:
        return f"{cleaned[0]} and {cleaned[1]}"
    return f"{', '.join(cleaned[:-1])}, and {cleaned[-1]}"


class TrainingInstructionCompiler:
    """Deterministic, zero-VLM compiler for reference-conditioned FLUX Klein instructions.

    - Compiles exclusively from validated structured annotations (no additional VLM call).
    - Separates natural-language training instruction from descriptive `target_caption`.
    - Excludes promotional overlay copy, acquisition filenames, and unsupported claims.
    - Changing `PromptCompilerConfig.template_version` regenerates instructions cleanly
      without invalidating upstream VLM annotation artifacts.
    """

    def __init__(self, config: PromptCompilerConfig | None = None) -> None:
        self.config = config or PromptCompilerConfig()

    def compile(
        self,
        *,
        product_profile: ProductProfileAnnotationPayload,
        target_annotation: ImageAnnotationPayload,
        pair_annotation: PairAnnotationPayload,
        upstream_fingerprints: dict[str, str],
    ) -> CompiledTrainingInstruction:
        max_attr = self.config.max_visual_attributes_per_group
        calibrated = self.config.template_version.startswith("3.")

        role_phrase = _ROLE_PHRASES.get(target_annotation.primary_role, "product photograph")
        theme_phrase = _THEME_PHRASES.get(target_annotation.primary_theme, "clean editorial")
        if calibrated and target_annotation.primary_theme == CreativeTheme.OTHER:
            theme_phrase = "editorial"
        if self.config.include_secondary_themes and target_annotation.secondary_themes:
            sec = [
                _THEME_PHRASES[t]
                for t in target_annotation.secondary_themes[:2]
                if t in _THEME_PHRASES and t != target_annotation.primary_theme
            ]
            if sec:
                theme_phrase = f"{theme_phrase} ({', '.join(sec)})"

        # Product subject description grounded strictly in observed physical attributes
        cat_label = (
            product_profile.category.value
            if product_profile.category != ProductCategory.UNKNOWN
            else "skincare"
        )
        container_label = (
            _humanize_tag(product_profile.container_type)
            if product_profile.container_type
            else "product container"
        )
        if calibrated:
            container_label = container_label.removeprefix("capped ")
        subject_parts = [f"the same {cat_label} {container_label} from the reference"]
        state_phrases = _CALIBRATED_STATE_PHRASES if calibrated else _STATE_PHRASES
        state = state_phrases.get(target_annotation.product_state)
        if calibrated and target_annotation.product_count == 0 and target_annotation.box_count:
            subject_parts = [f"the retail packaging for the same {cat_label} from the reference"]
        elif state:
            subject_parts.append(state)
        subject_clause = " ".join(subject_parts)

        # Scene attributes grounded strictly in Group 07 visual attributes
        va = target_annotation.visual_attributes
        scene_details: list[str] = []
        if va.background:
            scene_details.append(f"set against {_join_phrases([_humanize_tag(x) for x in va.background[:max_attr]])}")
        if va.materials:
            scene_details.append(f"with {_join_phrases([_humanize_tag(x) for x in va.materials[:max_attr]])}")
        if va.props and va.props != ["none"]:
            props = [_humanize_tag(x) for x in va.props[:max_attr] if x != "none"]
            if props:
                scene_details.append(f"styled with {_join_phrases(props)}")
        if va.lighting:
            scene_details.append(f"illuminated by {_join_phrases([_humanize_tag(x) for x in va.lighting[:max_attr]])}")
        if va.composition:
            scene_details.append(f"framed in {_join_phrases([_humanize_tag(x) for x in va.composition[:2]])}")
        if va.visual_effects and va.visual_effects != ["none"]:
            fx = [_humanize_tag(x) for x in va.visual_effects[:2] if x != "none"]
            if fx:
                scene_details.append(f"featuring {_join_phrases(fx)}")

        # Preservation constraints grounded in Level 3 pair annotation + Level 1 physical traits
        preservation_items: list[str] = []
        for item in pair_annotation.identity_constraints[:5]:
            preservation_items.append(_humanize_tag(item))
        if not preservation_items:
            fallback = ["original container geometry", "printed product label", "material finish", "product identity"]
            preservation_items.extend(fallback)
        elif not any("identity" in x for x in preservation_items):
            preservation_items.append("product identity")

        # Template-version aware formatting (deterministic)
        if calibrated:
            details = _calibrated_details(target_annotation, pair_annotation)
            if "printed product label" not in preservation_items:
                preservation_items.append("printed product label")
            article = "an" if theme_phrase[0] in "aeiou" else "a"
            lead = f"Create {article} {theme_phrase} {role_phrase} featuring {subject_clause}"
            scene_sentence = f"{lead}, {', '.join(scene_details)}." if scene_details else f"{lead}."
            scene_sentence = " ".join([scene_sentence, *details])
            preserve_sentence = (
                f"Preserve {_join_phrases(preservation_items)}. "
                "Keep the original printed text and layout wherever they are visible. "
                "Do not add external promotional text overlays or watermarks."
            )
        elif self.config.template_version.startswith("2."):
            lead = f"Generate a {theme_phrase} {role_phrase} showcasing {subject_clause}"
            scene_sentence = f"{lead}, {'; '.join(scene_details)}." if scene_details else f"{lead}."
            preserve_sentence = (
                f"Strictly maintain {_join_phrases(preservation_items)} without adding promotional text overlays."
            )
        else:
            lead = f"Create a {theme_phrase} {role_phrase} featuring {subject_clause}"
            scene_sentence = f"{lead}, {', '.join(scene_details)}." if scene_details else f"{lead}."
            preserve_sentence = (
                f"Preserve {_join_phrases(preservation_items)}. "
                "Do not add external promotional text overlays or watermarks."
            )

        instruction_text = f"{scene_sentence} {preserve_sentence}".strip()
        instruction_sha = hash_bytes_sha256(instruction_text.encode("utf-8"))

        return CompiledTrainingInstruction(
            pair_id=pair_annotation.pair_id,
            sku_id=pair_annotation.sku_id,
            template_version=self.config.template_version,
            instruction_text=instruction_text,
            target_caption=pair_annotation.target_caption,
            included_role=target_annotation.primary_role.value,
            included_theme=target_annotation.primary_theme.value,
            preservation_constraints=preservation_items,
            excluded_overlay_claims=True,
            upstream_annotation_fingerprints=dict(sorted(upstream_fingerprints.items())),
            instruction_sha256=instruction_sha,
            training_approved=False,
        )


def _calibrated_details(target: ImageAnnotationPayload, pair: PairAnnotationPayload) -> list[str]:
    counts: list[str] = []
    for count, subject, plural in (
        (target.product_count, "product unit", "product units"),
        (target.box_count, "retail carton", "retail cartons"),
        (target.applicator_count, "visible applicator", "visible applicators"),
    ):
        if count:
            counts.append(f"{count} {subject if count == 1 else plural}")
    details = [f"Show {_join_phrases(counts)}."] if counts else []
    if target.camera_angle == "macro_closeup":
        details.append("Use a tight macro crop.")
    elif target.camera_angle != "unknown":
        details.append(f"Use a {_humanize_tag(target.camera_angle)} camera angle.")
    if pair.object_relationships:
        relations = [_humanize_tag(tag) for tag in pair.object_relationships]
        details.append(f"Use this arrangement ({_join_phrases(relations)}).")
    return details
