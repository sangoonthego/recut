const workflowImporters: Record<string, () => Promise<unknown>> = {
  product: () => import('@/features/product'),
  'creative-settings': () => import('@/features/creative-setup'),
  angles: () => import('@/features/creative-angle'),
  script: () => import('@/features/control-script'),
};

const preloadedSlugs = new Set<string>();

/** Preloads the JS module for a Generation workflow stage once per session. */
export function preloadWorkflowStageChunk(slug: string): void {
  if (preloadedSlugs.has(slug)) return;
  const load = workflowImporters[slug];
  if (!load) return;
  preloadedSlugs.add(slug);
  void load().catch(() => {
    preloadedSlugs.delete(slug);
  });
}
