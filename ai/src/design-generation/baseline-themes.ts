import type { components } from '../../../contracts/generated/internal-ai-design-generation-ai-v1';
import { freeze } from '../generation-preparation/generation-spec';
import {
  CANONICAL_THEME_IDS,
  getThemeVisualDna,
  isCanonicalThemeId,
  listThemeVisualDna,
  toContractThemeSpec,
  type DesignThemeId,
  type ThemeColorHarmony,
  type ThemeSpec,
  type ThemeVisualDna,
} from './theme-dna';

export type EffectiveRole = components['schemas']['DesignWireEffectiveRole'];

export {
  CANONICAL_THEME_IDS,
  getThemeVisualDna,
  isCanonicalThemeId,
  listThemeVisualDna,
  toContractThemeSpec,
  type DesignThemeId,
  type ThemeColorHarmony,
  type ThemeSpec,
  type ThemeVisualDna,
};

/**
 * Backward-compatible baseline theme projection backed by ThemeVisualDna.
 * Shared fixed surfaces, mandatory props, and role-level lighting were moved
 * to asset-level creative direction (`planning/asset-creative-direction.ts`).
 */
export interface BaselineThemeProfile {
  readonly dna: ThemeVisualDna;
  readonly spec: ThemeSpec;
  readonly conceptLead: string;
}

const VALIDATED_THEMES: Readonly<Record<DesignThemeId, BaselineThemeProfile>> = Object.freeze(
  Object.fromEntries(
    CANONICAL_THEME_IDS.map((themeId) => {
      const dna = getThemeVisualDna(themeId);
      const spec = toContractThemeSpec(dna);
      const conceptLead = dna.visualLanguage;
      return [themeId, freeze({ dna, spec, conceptLead })];
    }),
  ) as Record<DesignThemeId, BaselineThemeProfile>,
);

export function getBaselineThemeProfile(themeId: unknown): BaselineThemeProfile {
  const dna = getThemeVisualDna(themeId);
  return VALIDATED_THEMES[dna.themeId];
}

export function getBaselineThemeSpec(themeId: unknown): ThemeSpec {
  return structuredClone(getBaselineThemeProfile(themeId).spec);
}
