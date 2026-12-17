"""Deterministic offline mock VLM provider for tests, benchmarks, and isolated pilots."""

from __future__ import annotations

import json
import time
from typing import Callable

from ...core.schemas import CreativeTheme, ProductCategory, ReferenceView, SemanticRole
from ..contracts import (
    IdentityConsistency,
    ImageAnnotationPayload,
    JointPairAnnotationPayload,
    PairAnnotationPayload,
    PresenceStatus,
    ProductProfileAnnotationPayload,
    ProviderErrorKind,
    SemanticDecision,
    VisualAttributesPayload,
)
from .base import (
    ProviderCapabilities,
    VLMProvider,
    VLMProviderError,
    VLMRequest,
    VLMResponse,
    VLMUsage,
)

_ROLES = [
    SemanticRole.HERO,
    SemanticRole.PACKAGING,
    SemanticRole.HUMAN_CAMEO,
    SemanticRole.ARTISTIC,
    SemanticRole.TEXTURE,
]
_THEMES = [
    CreativeTheme.BOTANICAL_EDITORIAL,
    CreativeTheme.CLINICAL_SCIENCE,
    CreativeTheme.SCULPTURAL_LUXURY,
    CreativeTheme.ABSTRACT_LIQUID,
    CreativeTheme.OPTICAL_ART,
    CreativeTheme.MODERN_BOLD,
]


class MockVLMProvider(VLMProvider):
    """Deterministic zero-cost offline provider with optional fault injection."""

    def __init__(
        self,
        *,
        model_identifier: str = "mock-vlm-v1",
        model_revision: str = "mock-1.0.0",
        cache_version: str = "mock-v1",
        fault_injector: Callable[[VLMRequest, int], Exception | str | None] | None = None,
    ) -> None:
        self._capabilities = ProviderCapabilities(
            provider_name="mock",
            model_identifier=model_identifier,
            model_revision=model_revision,
            cache_version=cache_version,
            supports_multi_image=True,
            supports_structured_output=True,
            supports_batch=False,
            supports_idempotency_key=False,
            supports_outcome_reconciliation=False,
            is_mock=True,
            notes="Deterministic offline mock provider for unit/integration tests and isolated fixtures only.",
        )
        self._fault_injector = fault_injector
        self.call_count = 0
        self.call_history: list[str] = []

    @property
    def capabilities(self) -> ProviderCapabilities:
        return self._capabilities

    def is_configured(self) -> tuple[bool, str]:
        return True, "offline_mock_ready"

    def invoke(self, request: VLMRequest) -> VLMResponse:
        t0 = time.perf_counter()
        self.call_count += 1
        self.call_history.append(request.request_fingerprint)

        if self._fault_injector is not None:
            injected = self._fault_injector(request, self.call_count)
            if isinstance(injected, Exception):
                raise injected
            if isinstance(injected, str):
                # Allows returning malformed JSON raw text to test validator rejection
                return VLMResponse(
                    provider="mock",
                    model_identifier=self._capabilities.model_identifier,
                    model_revision=self._capabilities.model_revision,
                    provider_request_id=f"mock_req_{self.call_count:05d}",
                    raw_text=injected,
                    raw_metadata={"mock_injected_raw": True},
                    usage=VLMUsage(input_tokens=120, output_tokens=40, total_tokens=160, reported_cost_usd=0.0),
                    latency_ms=round((time.perf_counter() - t0) * 1000.0, 3),
                    is_mock=True,
                )

        if request.task_kind == "product":
            payload_obj = self._build_product_payload(request)
        elif request.task_kind == "image":
            payload_obj = self._build_image_payload(request)
        elif request.task_kind == "pair":
            payload_obj = self._build_pair_payload(request)
        elif request.task_kind == "joint_pair":
            payload_obj = self._build_joint_pair_payload(request)
        else:
            raise VLMProviderError(
                f"Unsupported task_kind for MockVLMProvider: {request.task_kind!r}",
                kind=ProviderErrorKind.NON_RETRYABLE_INVALID_REQUEST,
            )

        raw_text = json.dumps(payload_obj.model_dump(mode="json"), sort_keys=True)
        in_tokens = 320 + 258 * len(request.images)
        out_tokens = max(80, len(raw_text) // 4)
        return VLMResponse(
            provider="mock",
            model_identifier=self._capabilities.model_identifier,
            model_revision=self._capabilities.model_revision,
            provider_request_id=f"mock_req_{request.request_fingerprint[:12]}",
            raw_text=raw_text,
            raw_metadata={"task_kind": request.task_kind, "image_count": len(request.images)},
            usage=VLMUsage(
                input_tokens=in_tokens,
                output_tokens=out_tokens,
                thinking_tokens=0,
                total_tokens=in_tokens + out_tokens,
                reported_cost_usd=0.0,
            ),
            latency_ms=round((time.perf_counter() - t0) * 1000.0, 3),
            is_mock=True,
            requested_model=self._capabilities.model_identifier,
            observed_model_version=self._capabilities.model_revision,
        )

    @staticmethod
    def _seed_int(text: str) -> int:
        return int(text[:8], 16) if len(text) >= 8 and all(c in "0123456789abcdef" for c in text[:8]) else sum(ord(c) for c in text)

    def _build_product_payload(self, request: VLMRequest) -> ProductProfileAnnotationPayload:
        meta = request.user_payload
        sku_id = str(meta["sku_id"])
        raw_cat = str(meta.get("category") or "serum").lower()
        try:
            category = ProductCategory(raw_cat)
        except ValueError:
            category = ProductCategory.UNKNOWN
        container = {
            ProductCategory.SERUM: "dropper_bottle",
            ProductCategory.MOISTURIZER: "jar",
            ProductCategory.SUNSCREEN: "squeeze_tube",
        }.get(category, "pump_bottle")
        cap = {
            "dropper_bottle": "glass_pipette_dropper",
            "jar": "screw_cap",
            "squeeze_tube": "flip_top_cap",
        }.get(container, "pump_nozzle")
        ref_ids = [img.input_record.asset_id for img in request.images]
        return ProductProfileAnnotationPayload(
            sku_id=sku_id,
            category=category,
            subtype="hydrating_serum" if category == ProductCategory.SERUM else None,
            formulation="water_based" if category == ProductCategory.SERUM else "cream",
            brand=meta.get("brand"),
            product_name=meta.get("product_name"),
            product_family=meta.get("product_family_id"),
            volume=meta.get("volume"),
            packaging_version=meta.get("packaging_version"),
            container_type=container,
            geometry="cylindrical",
            material="clear_glass" if category == ProductCategory.SERUM else "matte_plastic",
            color="amber" if category == ProductCategory.SERUM else "white",
            label_attributes=["minimalist_typography"],
            cap_and_applicator=cap,
            identity_evidence=[
                f"mock_observed_{container}",
                f"evidence_image_count_{len(ref_ids)}",
            ],
            unknown_attributes=(
                ["volume"] if not meta.get("volume") else []
            ),
            evidence_asset_ids=ref_ids,
        )

    def _build_image_payload(self, request: VLMRequest) -> ImageAnnotationPayload:
        meta = request.user_payload
        asset_id = str(meta["asset_id"])
        asset_type = str(meta.get("asset_type") or "target")
        seed = self._seed_int(request.request_fingerprint)

        prod_role = meta.get("producer_primary_role")
        try:
            primary_role = SemanticRole(prod_role) if prod_role else _ROLES[seed % len(_ROLES)]
        except ValueError:
            primary_role = _ROLES[seed % len(_ROLES)]

        prod_theme = meta.get("producer_primary_theme")
        try:
            primary_theme = CreativeTheme(prod_theme) if prod_theme else _THEMES[seed % len(_THEMES)]
        except ValueError:
            primary_theme = _THEMES[seed % len(_THEMES)]

        # Honor deterministic scenario hints passed in fixture metadata if present
        overlay_hint = str(meta.get("mock_overlay_hint") or "absent")
        watermark_hint = str(meta.get("mock_watermark_hint") or "absent")
        overlay_status = PresenceStatus(overlay_hint) if overlay_hint in {"present", "absent", "uncertain"} else PresenceStatus.ABSENT
        watermark_status = PresenceStatus(watermark_hint) if watermark_hint in {"present", "absent", "uncertain"} else PresenceStatus.ABSENT

        is_ref = asset_type == "reference"
        return ImageAnnotationPayload(
            asset_id=asset_id,
            reference_view=ReferenceView.FRONT if is_ref else ReferenceView.ANGLED,
            camera_angle="eye_level",
            shot_scale="medium_closeup" if is_ref else "medium",
            product_visibility="full_unobstructed",
            primary_role=SemanticRole.HERO if is_ref else primary_role,
            secondary_roles=[],
            primary_theme=CreativeTheme.CLINICAL_SCIENCE if is_ref else primary_theme,
            secondary_themes=[],
            visual_attributes=VisualAttributesPayload(
                background=["seamless_white" if is_ref else "stone_pedestal"],
                materials=["clear_acrylic" if is_ref else "travertine"],
                props=["none" if is_ref else "botanical_leaves"],
                lighting=["soft_diffused_studio" if is_ref else "hard_directional_sunlight"],
                composition=["centered_hero"],
                color_palette=["clinical_white_silver" if is_ref else "warm_neutrals"],
                visual_effects=["none" if is_ref else "soft_shadow_projection"],
                depth_of_field=["deep_everything_sharp" if is_ref else "medium_product_sharp"],
                style_tags=["clean_beauty"],
            ),
            product_count=1,
            box_count=0,
            applicator_count=1 if is_ref else 0,
            product_state="sealed_closed",
            human_presence="hand_only" if primary_role == SemanticRole.HUMAN_CAMEO else "none",
            face_visibility="none",
            hand_visibility="holding_product" if primary_role == SemanticRole.HUMAN_CAMEO else "none",
            product_interaction="holding_bottle" if primary_role == SemanticRole.HUMAN_CAMEO else "none",
            domain_validity="valid",
            overlay_presence=overlay_status,
            overlay_evidence="mock_overlay_detected" if overlay_status == PresenceStatus.PRESENT else None,
            watermark_presence=watermark_status,
            watermark_evidence="mock_watermark_detected" if watermark_status == PresenceStatus.PRESENT else None,
            label_readability="crisp_legible",
            sharpness="sharp",
            aesthetic_suitability="high",
            commercial_suitability="suitable",
            quality_concerns=(
                ["promotional_overlay_suspected"] if overlay_status == PresenceStatus.PRESENT else []
            ),
            evidence_notes=[f"mock_deterministic_image_observation:{asset_id}"],
        )

    def _build_pair_payload(self, request: VLMRequest) -> PairAnnotationPayload:
        meta = request.user_payload
        pair_id = str(meta["pair_id"])
        sku_id = str(meta["sku_id"])
        ref_ids = [str(r) for r in meta["reference_asset_ids"]]
        target_id = str(meta["target_asset_id"])
        risk_cat = str(meta.get("risk_category") or "STANDARD")
        hint = str(meta.get("mock_identity_hint") or "")

        if hint == "mismatch":
            identity = IdentityConsistency.MISMATCH
            decision = SemanticDecision.REJECT
            contradictions = ["container_shape_and_label_mismatch"]
            uncertainties: list[str] = []
        elif risk_cat == "IDENTITY_CONFLICT" or hint == "uncertain":
            identity = IdentityConsistency.UNCERTAIN
            decision = SemanticDecision.REVIEW
            contradictions = []
            uncertainties = ["cross_sku_perceptual_similarity_requires_human_check"]
        else:
            identity = IdentityConsistency.EXACT_SKU_MATCH
            decision = SemanticDecision.PASS if risk_cat == "STANDARD" else SemanticDecision.REVIEW
            contradictions = []
            uncertainties = (
                ["phase3_quality_review_flag_preserved"]
                if risk_cat != "STANDARD"
                else []
            )

        category = str(meta.get("category") or "serum")
        return PairAnnotationPayload(
            pair_id=pair_id,
            sku_id=sku_id,
            reference_asset_ids=ref_ids,
            target_asset_id=target_id,
            identity_consistency=identity,
            supporting_identity_evidence=[
                f"consistent_{category}_container_geometry",
                "consistent_cap_and_label_layout",
            ],
            contradictory_evidence=contradictions,
            preserved_attributes=[
                "bottle_geometry",
                "container_material",
                "product_label",
                "cap_and_applicator",
            ],
            changed_attributes=["background", "lighting", "props", "camera_angle"],
            identity_constraints=[
                "preserve_original_bottle_geometry",
                "preserve_printed_brand_label",
                "preserve_container_material_and_color",
            ],
            object_relationships=["product_centered_on_surface"],
            product_state_transitions=["sealed_closed_to_sealed_closed"],
            target_caption=(
                f"Editorial product photograph of the {category} container placed on a natural "
                f"stone pedestal with subtle botanical accents and soft directional lighting."
            ),
            creative_intent="botanical_editorial_studio_showcase",
            semantic_decision=decision,
            unresolved_uncertainties=uncertainties,
        )

    def _build_joint_pair_payload(self, request: VLMRequest) -> JointPairAnnotationPayload:
        meta = request.user_payload
        ref_ids = [str(r) for r in meta["reference_asset_ids"]]
        target_id = str(meta["target_asset_id"])

        prod_req = VLMRequest(
            request_id=request.request_id,
            request_fingerprint=request.request_fingerprint,
            task_kind="product",
            system_prompt=request.system_prompt,
            user_payload=meta,
            images=tuple(i for i in request.images if i.input_record.role == "reference"),
            response_model=ProductProfileAnnotationPayload,
        )
        prod_payload = self._build_product_payload(prod_req)

        ref_anns: list[ImageAnnotationPayload] = []
        for rid in ref_ids:
            r_req = VLMRequest(
                request_id=request.request_id,
                request_fingerprint=request.request_fingerprint,
                task_kind="image",
                system_prompt=request.system_prompt,
                user_payload={**meta, "asset_id": rid, "asset_type": "reference"},
                images=tuple(i for i in request.images if i.input_record.asset_id == rid),
                response_model=ImageAnnotationPayload,
            )
            ref_anns.append(self._build_image_payload(r_req))

        t_req = VLMRequest(
            request_id=request.request_id,
            request_fingerprint=request.request_fingerprint,
            task_kind="image",
            system_prompt=request.system_prompt,
            user_payload={**meta, "asset_id": target_id, "asset_type": "target"},
            images=tuple(i for i in request.images if i.input_record.asset_id == target_id),
            response_model=ImageAnnotationPayload,
        )
        tgt_ann = self._build_image_payload(t_req)
        pair_ann = self._build_pair_payload(request)

        return JointPairAnnotationPayload(
            product_profile=prod_payload,
            reference_annotations=ref_anns,
            target_annotation=tgt_ann,
            pair_annotation=pair_ann,
        )
