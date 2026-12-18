import { useCallback, useState } from 'react';
import {
  fetchDesignArtifactBlob, prepareDesignExport, regenerateDesignAsset, regenerateDesignContent,
  reviewDesignAsset, updateDesignContent, type DesignAcceptedDto, type DesignCampaignDto,
  type DesignContentDto, type DesignSelectionDto, type DesignManifestDto,
} from '@/api/design-generation';
import { PublicApiError } from '@/api/client';
import { pending, published, verifyArtifact, verifyManifest } from '../services/live/asset-access';
import { triggerBlobDownload } from '../services/export-service';
import type { useLiveCommand } from './use-live-command';

type CopyFields = Pick<DesignContentDto, 'headline' | 'caption' | 'cta' | 'hashtags'>;

export function useDesignDelivery(
  campaign: DesignCampaignDto | null,
  command: ReturnType<typeof useLiveCommand>,
  refresh: () => Promise<void>,
  watch: (receipt: DesignAcceptedDto) => void,
) {
  const { run, replay } = command;
  const delivery = campaign?.generation;
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [prepared, setPrepared] = useState<{ signature: string; value: DesignManifestDto }>();
  const selected = (delivery?.assets ?? []).flatMap(slot => {
    const version = published(slot);
    return version && !excluded.has(version.id) ? [version.id] : [];
  });
  const copy = delivery?.settings.includeContent && delivery.contentStatus === 'READY' ? delivery.content : null;
  const selection: DesignSelectionDto = {
    assetVersionIds: selected, contentVersionId: copy && !excluded.has(copy.id) ? copy.id : null,
  };
  const signature = JSON.stringify([delivery?.id, delivery?.revision, selection]);
  const choose = useCallback((id: string, include: boolean) => {
    setExcluded(old => {
      const next = new Set(old);
      if (include) next.delete(id);
      else next.add(id);
      return next;
    });
    setPrepared(undefined);
  }, []);
  if (!campaign || !delivery) return null;
  const target = { campaignId: campaign.draft.id, generationId: delivery.id };
  const loadManifest = async (body: DesignSelectionDto, signal: AbortSignal) => {
    const result = await prepareDesignExport(target, body, signal);
    verifyManifest(result, target.campaignId, delivery, body);
    return result;
  };

  return {
    delivery, selection, excluded, choose, copy,
    canExport: Boolean(selected.length || selection.contentVersionId),
    manifest: signature === prepared?.signature ? prepared.value : null,
    clearManifest: () => setPrepared(undefined),
    prepare: () => run(async signal => {
      const value = await loadManifest(selection, signal);
      signal.throwIfAborted();
      setPrepared({ signature, value });
    }),
    download: (versionId: string, kind: 'image' | 'copy') => run(async signal => {
      const manifest = await loadManifest({
        assetVersionIds: kind === 'image' ? [versionId] : [],
        contentVersionId: kind === 'copy' ? versionId : null,
      }, signal);
      const file = manifest.assets[0];
      if (kind === 'image' && file) {
        const version = delivery.assets.map(published).find(v => v?.id === versionId);
        if (!version) throw new PublicApiError({ code: 'DESIGN_ARTIFACT_NOT_ELIGIBLE' });
        const blob = await fetchDesignArtifactBlob(file.artifactId, signal);
        await verifyArtifact(blob, version.artifact);
        signal.throwIfAborted();
        triggerBlobDownload(blob, file.filename.replace(/[\\/]/g, '_'));
      } else if (manifest.copy) {
        signal.throwIfAborted();
        triggerBlobDownload(new Blob([manifest.copy.text], { type: 'text/plain;charset=utf-8' }),
          manifest.copy.filename.replace(/[\\/]/g, '_'));
      } else throw new PublicApiError({ code: 'DESIGN_INTEGRITY_FAILED' });
      return true;
    }),
    review: (slotId: string, decision: 'APPROVE' | 'REJECT') => run(async signal => {
      const slot = delivery.assets.find(item => item.id === slotId);
      const version = slot && pending(slot);
      if (!slot || !version) return;
      const body = { expectedSlotRevision: slot.revision, assetVersionId: version.id, decision };
      await replay(['review', target, slotId, body], key => reviewDesignAsset({ ...target, slotId }, body, key, signal));
      await refresh();
    }),
    regenerate: (slotId: string) => run(async signal => {
      const slot = delivery.assets.find(item => item.id === slotId);
      if (!slot) return;
      const body = { expectedSlotRevision: slot.revision };
      const receipt = await replay(['asset', target, slotId, body], key =>
        regenerateDesignAsset({ ...target, slotId }, body, key, signal));
      signal.throwIfAborted();
      watch(receipt);
      await refresh();
    }),
    saveCopy: (fields: CopyFields, expectedContentVersion: number) => run(async signal => {
      const body = { fields, expectedContentVersion };
      const result = await replay(['copy', target, body], key => updateDesignContent(target, body, key, signal));
      if (result.generationId !== delivery.id || result.version <= expectedContentVersion) {
        throw new PublicApiError({ code: 'BAD_RESPONSE' });
      }
      await refresh();
      return true;
    }),
    regenerateCopy: () => run(async signal => {
      const body = { expectedContentVersion: delivery.content?.version ?? 0 };
      const receipt = await replay(['regenerate-copy', target, body], key =>
        regenerateDesignContent(target, body, key, signal));
      signal.throwIfAborted();
      watch(receipt);
      await refresh();
    }),
  };
}
