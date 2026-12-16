import type { DesignArtifactKind, DesignImageMime } from '../../domain/media';

export interface DesignArtifactMetadata {
  readonly namespace: 'design-generation';
  readonly kind: DesignArtifactKind;
  readonly campaignId: string;
  readonly generationId?: string;
  readonly slotId?: string;
  readonly sourceMediaId?: string;
  readonly sourceSha256?: string;
}

export interface NewDesignArtifactRecord {
  readonly id: string;
  readonly projectId: string;
  readonly uploadedBy?: string;
  readonly storageKey: string;
  readonly mime: DesignImageMime | 'application/json';
  readonly sizeBytes: number;
  readonly width?: number;
  readonly height?: number;
  readonly sha256: string;
  readonly metadata: DesignArtifactMetadata;
  readonly createdAt: Date;
}

export interface PersistedDesignArtifact {
  readonly id: string;
  readonly projectId: string;
  readonly storageProvider: 'local';
  readonly storageKey: string;
  readonly mime: string;
  readonly sizeBytes: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly sha256: string | null;
  readonly status: 'ready' | 'deleted';
  readonly metadata: DesignArtifactMetadata;
  readonly createdAt: Date;
}

/** Persistence port over the existing `assets` table, isolated from ProductMediaService orphan sweeps. */
export interface DesignArtifactRepository {
  recordReadyArtifact(input: NewDesignArtifactRecord): Promise<PersistedDesignArtifact>;
  findOwnedArtifact(artifactId: string, ownerUserId: string): Promise<PersistedDesignArtifact | undefined>;
  markArtifactDeleted(artifactId: string, ownerUserId: string): Promise<boolean>;
}

