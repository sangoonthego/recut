import type { components } from '../../contracts/generated/public';

/** Server DTO → view data. Never fabricate the demo model's price, reviews or AI tags. */
export function productProfileView(profile: components['schemas']['ProductProfile']) {
  return {
    id: profile.id,
    heading: `${profile.facts.brand} · ${profile.facts.name}`,
    description: profile.facts.summary,
    category: profile.facts.category,
    claims: profile.facts.claims,
    revisionLabel: `Phiên bản ${profile.version}`,
    isSimulation: profile.provenance.simulated,
  };
}
