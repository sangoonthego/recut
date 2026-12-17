"""Group exact identity and verified equivalences before assigning a split."""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from typing import Iterable, Sequence

from ..core.hashing import canonical_hash
from .contracts import SPLITS, Group, Sample, Split, SplitPolicy


@dataclass(frozen=True)
class GroupLink:
    left: str
    right: str
    relation: str
    evidence_id: str
    verified: bool = False


def sample_keys(sample: Sample) -> set[str]:
    return {
        f"sku:{sample.sku_id}", f"family:{sample.product_family_id}",
        *(f"id:{image.asset_id}" for image in (*sample.ordered_reference_images, sample.target_image)),
        *(f"sha256:{image.sha256}" for image in (*sample.ordered_reference_images, sample.target_image)),
    }


def validate_assignment(samples: Sequence[Sample], groups: Sequence[Group]) -> None:
    by_pair = {item.pair_id: item for item in samples}
    membership: set[str] = set()
    assigned: set[str] = set()
    for group in groups:
        if assigned.intersection(group.keys):
            raise ValueError("An identity or asset key occurs in multiple groups")
        assigned.update(group.keys)
        for pair_id in group.pair_ids:
            if pair_id not in by_pair or pair_id in membership:
                raise ValueError("Invalid group membership")
            sample = by_pair[pair_id]
            if sample.split != group.split or not sample_keys(sample) <= set(group.keys):
                raise ValueError("Cross-split leakage or missing grouping keys")
            membership.add(pair_id)
    if membership != by_pair.keys():
        raise ValueError("Incomplete group membership")


def grouped_split(
    samples: Sequence[Sample], policy: SplitPolicy,
    links: Iterable[GroupLink] = (), parent: Sequence[Group] = (),
) -> tuple[tuple[Group, ...], tuple[GroupLink, ...]]:
    by_pair = {item.pair_id: item for item in samples}
    if len(by_pair) != len(samples):
        raise ValueError("Duplicate pair in split inputs")
    roots: dict[str, str] = {}

    def root(key: str) -> str:
        roots.setdefault(key, key)
        while roots[key] != key:
            roots[key] = roots[roots[key]]
            key = roots[key]
        return key

    def connect(keys: Iterable[str]) -> None:
        current = sorted({root(key) for key in keys})
        for key in current[1:]:
            roots[key] = current[0]

    pair_keys = {sample.pair_id: sample_keys(sample) for sample in samples}
    for keys in pair_keys.values():
        connect(keys)
    prior = {}
    for group in parent:
        connect(group.keys)
        for key in group.keys:
            previous = prior.setdefault(key, group.split)
            if previous != group.split:
                raise ValueError("Parent split contains contradictory identity bindings")
    unresolved = []
    for link in links:
        if link.verified and link.evidence_id and link.left and link.right:
            connect((link.left, link.right))
        else:
            unresolved.append(link)

    components: dict[str, list[str]] = defaultdict(list)
    for key in roots:
        components[root(key)].append(key)
    pairs: dict[str, list[Sample]] = defaultdict(list)
    for sample in samples:
        pairs[root(min(pair_keys[sample.pair_id]))].append(sample)

    total = Counter()
    strata = {split: Counter() for split in SPLITS}
    population = Counter(_label(item) for item in samples)
    targets = dict(zip(SPLITS, policy.target_percent, strict=True))
    groups: list[Group] = []
    pending = []
    for component, component_keys in components.items():
        items = pairs.get(component, [])
        keys = tuple(sorted(component_keys))
        inherited = {prior[key] for key in keys if key in prior}
        if len(inherited) > 1:
            raise ValueError(f"Existing splits now linked by confirmed identity evidence: {sorted(inherited)} {keys}")
        if inherited:
            _assign(groups, keys, items, inherited.pop(), total, strata)
        elif items:
            pending.append((keys, items))

    for keys, items in sorted(pending, key=lambda v: (-len(v[1]), canonical_hash([policy.seed, v[0]]))):
        labels = Counter(_label(item) for item in items)

        def cost(split: Split):
            target = len(samples) * targets[split] / 100
            # Balance overall count before using coverage as a deterministic tie-break.
            size_cost = ((total[split] + len(items) - target) ** 2 - (total[split] - target) ** 2) / max(target, 1)
            label_deficit = sum(
                count * (population[label] * targets[split] / 100 - strata[split][label])
                for label, count in labels.items()
            )
            return size_cost, -label_deficit, canonical_hash([policy.seed, keys, split])

        split = min((split for split in SPLITS if targets[split] > 0), key=cost)
        _assign(groups, keys, items, split, total, strata)
    return tuple(sorted(groups, key=lambda group: group.group_id)), tuple(unresolved)


def _label(sample: Sample) -> tuple[str, str, str]:
    return sample.category.value, sample.semantic_role.value, sample.primary_theme.value


def _assign(groups, keys, items, split, total, strata) -> None:
    groups.append(Group(group_id=canonical_hash(keys), split=split, keys=keys,
                        pair_ids=tuple(sorted(item.pair_id for item in items))))
    total[split] += len(items)
    strata[split].update(_label(item) for item in items)


def distribution(samples: Sequence[Sample]) -> dict:
    return {
        split: {
            "pairs": sum(sample.split == split for sample in samples),
            **{field: dict(Counter(getattr(sample, field).value for sample in samples if sample.split == split))
               for field in ("category", "semantic_role", "primary_theme")},
        }
        for split in SPLITS
    }
