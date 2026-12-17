import type { ThemeVisualDna } from '../theme-dna';
import type { DerivedProductSubject } from './adaptive-role-policy';
import type { EffectiveRole } from './asset-creative-direction';
import type { ResolvedCreativeIntent, VisualMechanismId } from './creative-intent';

export interface CandidateDraft {
  readonly suffix: string;
  readonly objective: string;
  readonly visualConcept: string;
  readonly environment: string;
  readonly shotScale: string;
  readonly cameraPerspective: string;
  readonly composition: string;
  readonly lightingArrangement: string;
  readonly productInteraction: string;
  readonly visualMechanism: VisualMechanismId;
  readonly materials: readonly string[];
  readonly props: readonly string[];
}

export interface RoleDraftContext {
  readonly subject: DerivedProductSubject;
  readonly theme: ThemeVisualDna;
  readonly intent: ResolvedCreativeIntent;
  readonly materials: readonly string[];
  readonly cues: readonly [string, string];
  readonly placementHint: string;
}

function matAt(materials: readonly string[], index: number): string {
  return materials[index % materials.length] ?? 'neutral matte studio surface';
}

function buildHeroDrafts(ctx: RoleDraftContext): readonly CandidateDraft[] {
  const m0 = matAt(ctx.materials, 0);
  const m1 = matAt(ctx.materials, 1);
  const single = ctx.intent.evidenceConstraints.singleReferenceOnly;
  const light = ctx.theme.lightingCharacter.toLowerCase();
  return [
    {
      suffix: 'architectural',
      objective: 'Establish flagship product authority with crisp commercial clarity',
      visualConcept: `Architectural hero presentation of ${ctx.subject.displaySubject} anchored on ${m0}`,
      environment: `a minimalist studio plinth finished in ${m0} against a quiet tonal cyclorama`,
      shotScale: 'Medium-close flagship hero scale',
      cameraPerspective: 'Eye-level straight-on studio perspective',
      composition: 'Centered upright focal anchor with generous upper negative space',
      lightingArrangement: `Balanced front-dominant key light with crisp rim separation (${light})`,
      productInteraction: single
        ? `upright as the primary hero (${ctx.placementHint}), preserving visible front features without revealing unseen sides`
        : `upright as the primary hero (${ctx.placementHint}) with sharp silhouette and legible label`,
      visualMechanism: 'architectural-presentation',
      materials: [m0],
      props: [],
    },
    {
      suffix: 'negative-space',
      objective: 'Deliver a high-impact editorial hero framed for copy-safe commercial balance',
      visualConcept: `Minimal negative-space hero highlighting ${ctx.subject.displaySubject} against ${m1}`,
      environment: `an airy monochrome editorial stage accented by ${m1} with clean horizon falloff`,
      shotScale: 'Medium editorial hero scale with expansive copy margin',
      cameraPerspective: 'Subtle low-eye hero perspective conveying quiet stature',
      composition: 'Rule-of-thirds vertical anchor balanced by open tonal negative space',
      lightingArrangement: `Soft diffused overhead key with gentle gradient shadow falloff (${light})`,
      productInteraction: single
        ? `poised cleanly in open space (${ctx.placementHint}) without inventing unseen sides`
        : `poised cleanly in open space (${ctx.placementHint}) with uninterrupted front legibility`,
      visualMechanism: 'negative-space-composition',
      materials: [m1],
      props: [],
    },
  ];
}

function buildAlternateHeroDrafts(ctx: RoleDraftContext): readonly CandidateDraft[] {
  const m1 = matAt(ctx.materials, 1);
  const m2 = matAt(ctx.materials, 2);
  const single = ctx.intent.evidenceConstraints.singleReferenceOnly;
  const light = ctx.theme.lightingCharacter.toLowerCase();
  return [
    {
      suffix: 'geometric-layering',
      objective: 'Offer a distinct secondary flagship arrangement without fabricating retail packaging',
      visualConcept: `Layered architectural elevation of ${ctx.subject.displaySubject} using ${m1} and ${m2}`,
      environment: `a stepped geometric gallery tier crafted from ${m1} and ${m2} with clean architectural depth`,
      shotScale: 'Medium-wide gallery hero scale',
      cameraPerspective: 'Slightly elevated three-quarter editorial perspective',
      composition: 'Asymmetric off-center placement with stepped foreground-to-background layering',
      lightingArrangement: `Raking side-key directional beam casting elongated crisp geometry (${light})`,
      productInteraction: single
        ? 'in a distinct secondary editorial arrangement without added retail packaging or unseen back labels'
        : 'from a distinct three-quarter editorial perspective without added retail packaging',
      visualMechanism: 'geometric-layering',
      materials: [m1, m2],
      props: [],
    },
    {
      suffix: 'controlled-reflection',
      objective: 'Create a refined secondary hero anchored by clean mirror-plane reflection',
      visualConcept: `Reflective plane study of ${ctx.subject.displaySubject} on polished ${m2}`,
      environment: `a sleek reflective studio horizon plane finished in ${m2} with calm tonal recession`,
      shotScale: 'Medium commercial tabletop scale showing base reflection',
      cameraPerspective: 'Low tabletop three-quarter perspective capturing crisp vertical reflection',
      composition: 'Vertical symmetry across reflective base line with asymmetric lateral space',
      lightingArrangement: `Split-rim studio backlighting defining silhouette and reflection (${light})`,
      productInteraction: single
        ? 'resting cleanly on a reflective plane without added retail packaging or unseen rear labels'
        : 'resting cleanly on a reflective plane without added retail packaging',
      visualMechanism: 'controlled-reflection',
      materials: [m2],
      props: [],
    },
  ];
}

function buildPackagingDrafts(ctx: RoleDraftContext): readonly CandidateDraft[] {
  const m0 = matAt(ctx.materials, 0);
  const m2 = matAt(ctx.materials, 2);
  const m3 = matAt(ctx.materials, 3);
  const insideOnly = ctx.intent.evidenceConstraints.packagingInsidePrimaryOnly;
  return [
    {
      suffix: 'material-contrast',
      objective: 'Communicate verified retail packaging and product legibility accurately',
      visualConcept: `Tactile dual-plane packaging showcase pairing ${ctx.subject.displaySubject} with verified packaging`,
      environment: `a precision neutral tabletop pairing matte ${m2} beside subtle ${m0} backdrop texture`,
      shotScale: 'Medium packshot preserving full uncropped container and packaging silhouette',
      cameraPerspective: 'Measured three-quarter tabletop packshot angle',
      composition: 'Staggered dual-plane pairing keeping both container and verified packaging sharply legible',
      lightingArrangement: 'Even neutral color-accurate studio softbox illumination for true label and box fidelity',
      productInteraction: insideOnly
        ? 'highlighting its verified visible packaging clearly'
        : 'beside its verified packaging with both fully legible',
      visualMechanism: 'material-contrast',
      materials: [m2, m0],
      props: [],
    },
    {
      suffix: 'architectural-packshot',
      objective: 'Present verified retail box and container in disciplined commercial hierarchy',
      visualConcept: `Clean commercial packshot displaying ${ctx.subject.displaySubject} and verified packaging on ${m3}`,
      environment: `a structured commercial display ledge finished in ${m3} with subtle vertical divider`,
      shotScale: 'Medium-close commercial packaging scale',
      cameraPerspective: 'Eye-level controlled front-oblique angle',
      composition: 'Tight paired alignment centered on clean studio horizontal baseline',
      lightingArrangement: 'Crisp high-CRI wraparound studio illumination minimizing glare on verified packaging',
      productInteraction: insideOnly
        ? 'highlighting its verified visible packaging clearly'
        : 'aligned beside its verified packaging with exact typography intact',
      visualMechanism: 'architectural-presentation',
      materials: [m3],
      props: [],
    },
  ];
}

function buildLifestyleDrafts(ctx: RoleDraftContext): readonly CandidateDraft[] {
  const m0 = matAt(ctx.materials, 0);
  const m1 = matAt(ctx.materials, 1);
  const m3 = matAt(ctx.materials, 3);
  if (ctx.intent.creativeDegreesOfFreedom.allowHumanInteraction) {
    return [{
      suffix: 'scale-routine',
      objective: 'Show authentic scale-accurate daily skincare routine context',
      visualConcept: `Real-world morning routine moment featuring ${ctx.subject.displaySubject} in natural scale`,
      environment: `a sunlit daily skincare vanity counter subtly harmonized with ${ctx.theme.mood.toLowerCase()}`,
      shotScale: 'Medium lifestyle close-up preserving true proportions',
      cameraPerspective: 'Natural candid slight-high routine perspective',
      composition: 'Contextual diagonal routine framing with soft foreground and background depth',
      lightingArrangement: 'Natural ambient window daylight preserving true skin and label color fidelity',
      productInteraction: 'in a realistic scale-accurate daily routine setting',
      visualMechanism: 'daily-use-environment',
      materials: [m0],
      props: ['clean daily vanity mirror edge'],
    }];
  }
  const allowBotanical = ctx.intent.creativeDegreesOfFreedom.allowBotanicalAccents;
  return [
    {
      suffix: 'vanity-daylight',
      objective: 'Situate the product in an authentic hand-free residential personal-care environment',
      visualConcept: `Hand-free morning vanity tabletop featuring ${ctx.subject.displaySubject} with lived-in calm`,
      environment: `a sunlit residential bathroom vanity counter styled with ${m3} tray and quiet ceramic tiles`,
      shotScale: 'Medium environmental tabletop shot with natural depth of field',
      cameraPerspective: 'Gentle slight-high editorial vanity perspective',
      composition: 'Relaxed off-center daily routine placement with soft window-lit bokeh background',
      lightingArrangement: 'Soft natural morning window light coming from side-left keeping product colors accurate',
      productInteraction: 'hand-free with no hands or people',
      visualMechanism: 'daily-use-environment',
      materials: [m3],
      props: [],
    },
    {
      suffix: 'botanical-window',
      objective: 'Create a calm daylight shelf context emphasizing unhurried self-care',
      visualConcept: `Quiet window-ledge shelf composition for ${ctx.subject.displaySubject} with natural atmosphere`,
      environment: allowBotanical
        ? `a sunlit travertine bedside shelf beside soft distant botanical shadow play and ${m1} accents`
        : `a sunlit travertine dressing shelf beside crisp Venetian blind light stripes and ${m1} accents`,
      shotScale: 'Medium-wide interior lifestyle scale with environmental breathing room',
      cameraPerspective: 'Natural eye-level shelf-edge perspective',
      composition: 'Asymmetric warm-window anchor with quiet architectural interior depth',
      lightingArrangement: 'Warm directional morning sunlight filtered across an interior shelf',
      productInteraction: 'hand-free with no hands or people',
      visualMechanism: allowBotanical ? 'botanical-context' : 'negative-space-composition',
      materials: [m1],
      props: [],
    },
  ];
}

function buildArtisticDrafts(ctx: RoleDraftContext): readonly CandidateDraft[] {
  const m1 = matAt(ctx.materials, 1);
  const m2 = matAt(ctx.materials, 2);
  const m3 = matAt(ctx.materials, 3);
  const [cue0, cue1] = ctx.cues;
  const single = ctx.intent.evidenceConstraints.singleReferenceOnly;
  const light = ctx.theme.lightingCharacter.toLowerCase();
  return [
    {
      suffix: 'optical-refraction',
      objective: 'Deliver a memorable expressive concept led by sculptural light interaction',
      visualConcept: `Expressive optical light study framing ${ctx.subject.displaySubject} with ${cue0}`,
      environment: `a dark-to-luminous sculptural studio set featuring ${cue0} and translucent ${m1} planes`,
      shotScale: 'Dynamic close-to-medium editorial artistic frame',
      cameraPerspective: 'Expressive low-angle upward dramatic perspective',
      composition: 'Bold diagonal graphic tension contrasting crisp product silhouette against refractive light',
      lightingArrangement: `Sculpted high-contrast directional accent beam creating luminous shadow geometry (${light})`,
      productInteraction: single
        ? 'framed by sculptural light and shadow while preserving visible product identity'
        : 'integrated into a refractive light study while preserving confirmed product identity',
      visualMechanism: 'optical-refraction',
      materials: [m1, m2],
      props: [],
    },
    {
      suffix: 'abstract-materials',
      objective: 'Express campaign personality through tactile abstract surroundings without altering product',
      visualConcept: `Tactile abstract material composition surrounding ${ctx.subject.displaySubject} with ${cue1}`,
      environment: `an abstract sculptural gallery alcove combining ${cue1}, raw ${m2}, and layered ${m3} forms`,
      shotScale: 'Intimate medium-close sculptural art frame',
      cameraPerspective: 'Tilted editorial three-quarter macro-artistic perspective',
      composition: 'Asymmetric floating balance framed by bold negative shadow planes and contrasting textures',
      lightingArrangement: 'Dramatic grazing cross-light sculpting surface relief while keeping product key light color-neutral',
      productInteraction: single
        ? 'contrasted against abstract decorative materials while preserving visible product identity'
        : 'integrated into tactile abstract surroundings while preserving confirmed product identity',
      visualMechanism: 'abstract-decorative-materials',
      materials: [m2, m3],
      props: [],
    },
  ];
}

function buildTextureDrafts(ctx: RoleDraftContext): readonly CandidateDraft[] {
  const m2 = matAt(ctx.materials, 2);
  const m3 = matAt(ctx.materials, 3);
  return [
    {
      suffix: 'macro-detail',
      objective: 'Showcase verified formula texture detail alongside authentic product identity',
      visualConcept: `Tactile macro study pairing verified formula texture with ${ctx.subject.displaySubject}`,
      environment: `a clean matte detail slab finished in ${m2} revealing crisp tactile surface separation`,
      shotScale: 'Tight oblique macro close-up',
      cameraPerspective: 'Low oblique macro perspective emphasizing authentic surface relief',
      composition: 'Foreground verified swatch paired cleanly with product silhouette in shallow depth of field',
      lightingArrangement: 'Directional low raking macro key revealing genuine formula sheen without glare',
      productInteraction: 'beside one verified formula texture swatch',
      visualMechanism: 'macro-detail',
      materials: [m2],
      props: [],
    },
    {
      suffix: 'material-contrast-texture',
      objective: 'Contrast verified formula texture against clean editorial material backdrop',
      visualConcept: `Overhead editorial detail pairing ${ctx.subject.displaySubject} and verified formula swatch on ${m3}`,
      environment: `a minimalist matte studio tile in ${m3} designed for crisp formula-to-surface contrast`,
      shotScale: 'Close-up editorial detail scale',
      cameraPerspective: 'Steep 45-degree editorial detail angle',
      composition: 'Balanced diagonal pairing between verified texture sample and product silhouette',
      lightingArrangement: 'Soft sculpted side-key illumination separating matte surface from authentic formula finish',
      productInteraction: 'beside one verified formula texture swatch',
      visualMechanism: 'material-contrast',
      materials: [m3],
      props: [],
    },
  ];
}

/** Composable per-role candidate generator parameterized by ThemeVisualDna, container subject, and ResolvedCreativeIntent. */
export function buildRoleDrafts(effectiveRole: EffectiveRole, ctx: RoleDraftContext): readonly CandidateDraft[] {
  switch (effectiveRole) {
    case 'hero': return buildHeroDrafts(ctx);
    case 'alternate-hero': return buildAlternateHeroDrafts(ctx);
    case 'packaging': return buildPackagingDrafts(ctx);
    case 'lifestyle': return buildLifestyleDrafts(ctx);
    case 'artistic': return buildArtisticDrafts(ctx);
    case 'texture': return buildTextureDrafts(ctx);
  }
}
