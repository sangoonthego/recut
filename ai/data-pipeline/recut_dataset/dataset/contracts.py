"""Canonical training records for reference-conditioned image editing."""

from __future__ import annotations

from datetime import datetime
from pathlib import PurePosixPath
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from ..core.hashing import canonical_hash
from ..core.schemas import CreativeTheme, ProductCategory, SemanticRole, TrainingRightsStatus

Digest = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]
Split = Literal["train", "validation", "test"]
SPLITS: tuple[Split, ...] = ("train", "validation", "test")


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


def relative_path(value: str) -> str:
    path = PurePosixPath(value)
    if not value or "\\" in value or ":" in value or path.is_absolute() or ".." in path.parts or path.as_posix() != value:
        raise ValueError(f"Expected a canonical relative path: {value}")
    return value


class ImageBinding(Contract):
    asset_id: str = Field(min_length=1)
    sha256: Digest
    path: str
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    byte_size: int = Field(gt=0)
    media_type: Literal["image/jpeg", "image/png", "image/webp"]

    @model_validator(mode="after")
    def validate_path(self):
        relative_path(self.path)
        return self


class Sample(Contract):
    sample_id: Digest
    dataset_version: str = Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$")
    pair_id: str = Field(min_length=1)
    product_family_id: str = Field(min_length=1)
    sku_id: str = Field(min_length=1)
    category: ProductCategory
    ordered_reference_images: tuple[ImageBinding, ...] = Field(min_length=1)
    target_image: ImageBinding
    training_instruction: str = Field(min_length=1)
    target_caption: str = Field(min_length=1)
    semantic_role: SemanticRole
    primary_theme: CreativeTheme
    secondary_themes: tuple[CreativeTheme, ...] = ()
    annotation_fingerprint: Digest
    compiler_fingerprint: Digest
    annotation_prompt_version: Literal["1.0.0", "2.0.0"]
    annotation_schema_version: Literal["1.0.0"]
    compiler_version: Literal["3.0.0"]
    split: Split
    rights_status: TrainingRightsStatus
    training_approved: bool

    @model_validator(mode="after")
    def validate_sample(self):
        refs = self.ordered_reference_images
        ids = {ref.asset_id for ref in refs}
        hashes = {ref.sha256 for ref in refs}
        if (len(ids) != len(refs) or len(hashes) != len(refs) or self.target_image.asset_id in ids
                or self.target_image.sha256 in hashes):
            raise ValueError("Ordered references and target must be independent assets")
        if not self.training_instruction.strip() or not self.target_caption.strip():
            raise ValueError("Instruction and target caption must contain text")
        if self.training_instruction.strip() == self.target_caption.strip():
            raise ValueError("Training instruction must be distinct from target caption")
        expected = self.identity_digest(
            self.pair_id, refs, self.target_image, self.annotation_fingerprint, self.compiler_fingerprint,
        )
        if self.sample_id != expected:
            raise ValueError("Sample ID disagrees with its input lineage")
        return self

    @staticmethod
    def identity_digest(pair_id, refs, target, annotation, compiler):
        return canonical_hash([pair_id, [r.sha256 for r in refs], target.sha256, annotation, compiler])


class Group(Contract):
    group_id: Digest
    split: Split
    keys: tuple[str, ...] = Field(min_length=1)
    pair_ids: tuple[str, ...]

    @model_validator(mode="after")
    def validate_group(self):
        if tuple(sorted(set(self.keys))) != self.keys or tuple(sorted(set(self.pair_ids))) != self.pair_ids:
            raise ValueError("Group keys and pair IDs must be sorted and unique")
        if self.group_id != canonical_hash(self.keys):
            raise ValueError("Group ID disagrees with its grouping keys")
        return self


class SplitPolicy(Contract):
    version: Literal["1.0.0"] = "1.0.0"
    seed: int = 42
    target_percent: tuple[int, int, int] = (80, 10, 10)

    @model_validator(mode="after")
    def validate_ratios(self):
        if sum(self.target_percent) != 100 or min(self.target_percent) < 0:
            raise ValueError("Split targets must be nonnegative percentages totaling 100")
        return self


class Release(Contract):
    schema_version: Literal["1.0.0"] = "1.0.0"
    kind: Literal["fixture", "preview", "approved"]
    dataset_version: str = Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$")
    parent_version: str | None = None
    parent_digest: Digest | None = None
    source_snapshot_id: str = Field(min_length=1)
    registry_snapshot_id: Digest
    eligibility_policy_version: Literal["1.0.0"] = "1.0.0"
    split_policy: SplitPolicy
    created_at: datetime
    samples: tuple[Sample, ...]
    groups: tuple[Group, ...]
    release_digest: Digest

    @model_validator(mode="after")
    def validate_release(self):
        if self.created_at.utcoffset() is None:
            raise ValueError("Release time must be timezone-aware")
        if (self.parent_version is None) != (self.parent_digest is None) or self.parent_version == self.dataset_version:
            raise ValueError("Invalid parent version and digest")
        pairs = {sample.pair_id: sample for sample in self.samples}
        if len(pairs) != len(self.samples) or any(s.dataset_version != self.dataset_version for s in self.samples):
            raise ValueError("Sample membership does not match release")
        if self.kind == "approved" and not self.samples:
            raise ValueError("Approved release requires at least one eligible pair")
        if self.kind == "fixture" and not self.source_snapshot_id.startswith("fixture:"):
            raise ValueError("Fixture releases require an isolated fixture source snapshot")
        if self.kind != "preview" and any(
            not s.training_approved or s.rights_status != TrainingRightsStatus.CONFIRMED for s in self.samples
        ):
            raise ValueError("Exportable samples require confirmed rights and explicit approval")
        if self.kind == "preview" and any(s.training_approved for s in self.samples):
            raise ValueError("Preview samples must remain unapproved")
        from .splitting import validate_assignment

        validate_assignment(self.samples, self.groups)
        data = self.model_dump(mode="json", exclude={"release_digest"})
        if canonical_hash(data) != self.release_digest:
            raise ValueError("Release manifest digest does not match")
        return self
