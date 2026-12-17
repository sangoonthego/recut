import type { DesignAssetDto, DesignDeliveryDto, DesignManifestDto, DesignSelectionDto } from '../../../../api/design-generation';
import { PublicApiError } from '../../../../api/client';

export function published(asset: DesignAssetDto) {
  const version = asset.current;
  return version?.reviewState === 'APPROVED' && version.exportEligible ? version : null;
}

export function pending(asset: DesignAssetDto) {
  return asset.candidate?.reviewState === 'PENDING' ? asset.candidate : null;
}

export function verifyManifest(
  manifest: DesignManifestDto, campaignId: string, delivery: DesignDeliveryDto, selection: DesignSelectionDto,
) {
  const selected = new Set(selection.assetVersionIds);
  const invalid = () => { throw new PublicApiError({ code: 'DESIGN_INTEGRITY_FAILED' }); };
  if (!selected.size && !selection.contentVersionId) invalid();
  if (manifest.version !== 1 || manifest.campaignId !== campaignId || manifest.generationId !== delivery.id
    || (manifest.copy?.contentVersionId ?? null) !== selection.contentVersionId
    || (selection.contentVersionId && (delivery.content?.id !== selection.contentVersionId ||
      delivery.contentStatus !== 'READY' || !delivery.settings.includeContent))) invalid();
  for (const file of manifest.assets) {
    const slot = delivery.assets.find(a => published(a)?.id === file.assetVersionId);
    if (!slot || !selected.delete(file.assetVersionId) || slot.current?.artifact.id !== file.artifactId ||
      slot.current.artifact.sha256 !== file.sha256 || slot.requestedRole !== file.requestedRole ||
      slot.effectiveRole !== file.effectiveRole) invalid();
  }
  if (selected.size) invalid();
}

export async function verifyArtifact(blob: Blob, artifact: NonNullable<DesignAssetDto['current']>['artifact']) {
  if (blob.type !== artifact.mime || blob.size !== artifact.sizeBytes || !['image/png','image/webp'].includes(blob.type)) {
    throw new PublicApiError({ code: 'DESIGN_INTEGRITY_FAILED' });
  }
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  const hex = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  if (hex !== artifact.sha256) throw new PublicApiError({ code: 'DESIGN_INTEGRITY_FAILED' });
}
