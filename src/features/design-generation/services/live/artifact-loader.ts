import { fetchDesignArtifactBlob } from '../../../../api/design-generation';

/**
 * Managed browser ObjectURL registry for authenticated Design Generation artifacts.
 * Deduplicates in-flight downloads across polling ticks and revokes URLs cleanly on reset/unmount.
 */
export class LiveArtifactLoader {
  private readonly urls = new Map<string, string>();
  private readonly inflight = new Map<string, Promise<string>>();

  getCachedUrl(artifactId: string): string | undefined {
    return this.urls.get(artifactId);
  }

  async load(artifactId: string, signal?: AbortSignal): Promise<string> {
    const existing = this.urls.get(artifactId);
    if (existing) return existing;

    const pending = this.inflight.get(artifactId);
    if (pending) return pending;

    const promise = (async () => {
      try {
        const blob = await fetchDesignArtifactBlob(artifactId, signal);
        const objectUrl = URL.createObjectURL(blob);
        this.urls.set(artifactId, objectUrl);
        return objectUrl;
      } finally {
        this.inflight.delete(artifactId);
      }
    })();

    this.inflight.set(artifactId, promise);
    return promise;
  }

  revoke(artifactId: string): void {
    const url = this.urls.get(artifactId);
    if (!url) return;
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Safe no-op in non-browser environments.
    }
    this.urls.delete(artifactId);
  }

  revokeAll(): void {
    for (const id of Array.from(this.urls.keys())) {
      this.revoke(id);
    }
    this.inflight.clear();
  }
}
