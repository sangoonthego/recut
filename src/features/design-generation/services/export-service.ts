import { formatFileSlug } from '../model/planner';
import type {
  CampaignAsset,
  CampaignInputSnapshot,
  DesignProductProfile,
  MarketingContent,
} from '../model/types';

/**
 * Browser-local export service for Design Generation.
 *
 * Future production mapping: Artifact Service & signed bundle downloads.
 * Zero external ZIP dependency is installed, so ZIP bundle export is honestly
 * surfaced as deferred rather than simulated with a broken download.
 */

export const ZIP_EXPORT_CAPABILITY = {
  available: false,
  label: 'Campaign ZIP Bundle (Deferred)',
  reason:
    'Client-side ZIP packaging is deferred because no ZIP package is installed. Individual image downloads, marketing copy (.txt), and campaign manifest (.json) are active now.',
} as const;

export function getExportableAssets(assets: readonly CampaignAsset[]): CampaignAsset[] {
  return assets.filter(
    (asset) =>
      asset.status === 'completed' &&
      asset.includedInExport &&
      Boolean(asset.imageUrl),
  );
}

export function buildAssetDownloadFilename(
  campaignName: string,
  asset: CampaignAsset,
): string {
  const baseSlug = formatFileSlug(campaignName);
  const roleSlug = formatFileSlug(asset.shortLabel || asset.roleId);
  const ext = asset.format === 'PNG' ? 'png' : 'jpg';
  return `${baseSlug}-${roleSlug}.${ext}`;
}

export function formatMarketingContentText(
  campaignName: string,
  product: DesignProductProfile,
  content: MarketingContent,
): string {
  const lines = [
    `Campaign: ${campaignName}`,
    `Product: ${product.brand} — ${product.name} (${product.category})`,
    'Mode: Demo / Local Mock Output (Copy exported separately from images)',
    '',
    'HEADLINE',
    content.headline.trim(),
    '',
    'CAPTION',
    content.caption.trim(),
    '',
    'CTA',
    content.cta.trim(),
    '',
    'HASHTAGS',
    content.hashtags.join(' '),
    '',
  ];
  return lines.join('\n');
}

function triggerAnchorDownload(href: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    triggerAnchorDownload(url, filename);
  } finally {
    // Allow browser download dispatch before releasing memory.
    globalThis.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
}

export function downloadAssetImage(
  asset: CampaignAsset,
  campaignName: string,
): { ok: boolean; filename?: string; reason?: string } {
  if (asset.status !== 'completed' || !asset.imageUrl) {
    return {
      ok: false,
      reason: 'Only completed assets with valid image previews can be exported.',
    };
  }

  const filename = buildAssetDownloadFilename(campaignName, asset);
  triggerAnchorDownload(asset.imageUrl, filename);
  return { ok: true, filename };
}

export function downloadSelectedAssetImages(
  assets: readonly CampaignAsset[],
  campaignName: string,
): { exportedCount: number; filenames: string[] } {
  const exportable = getExportableAssets(assets);
  const filenames: string[] = [];

  exportable.forEach((asset, index) => {
    const filename = buildAssetDownloadFilename(campaignName, asset);
    filenames.push(filename);
    if (index === 0) {
      triggerAnchorDownload(asset.imageUrl!, filename);
    } else {
      globalThis.setTimeout(() => {
        if (asset.imageUrl) triggerAnchorDownload(asset.imageUrl, filename);
      }, index * 140);
    }
  });

  return { exportedCount: exportable.length, filenames };
}

export function downloadMarketingCopyTxt(
  campaignName: string,
  product: DesignProductProfile,
  content: MarketingContent,
): string {
  const filename = `${formatFileSlug(campaignName)}-marketing-copy.txt`;
  const text = formatMarketingContentText(campaignName, product, content);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, filename);
  return filename;
}

export function downloadCampaignManifestJson(params: {
  snapshot: CampaignInputSnapshot | null;
  campaignName: string;
  product: DesignProductProfile;
  assets: readonly CampaignAsset[];
  marketingContent: MarketingContent;
  includeMarketingContent: boolean;
}): string {
  const exportable = getExportableAssets(params.assets);
  const filename = `${formatFileSlug(params.campaignName)}-campaign-manifest.json`;

  const manifest = {
    schemaVersion: 'design-generation-mock-manifest/v1',
    mode: 'mock-demonstration',
    exportedAt: new Date().toISOString(),
    campaignName: params.campaignName,
    snapshot: params.snapshot,
    exportedAssetCount: exportable.length,
    exportedAssets: exportable.map((asset) => ({
      id: asset.id,
      roleId: asset.roleId,
      title: asset.title,
      filename: buildAssetDownloadFilename(params.campaignName, asset),
      dimensions: `${asset.width}x${asset.height}`,
      format: asset.format,
      sourceUrl: asset.imageUrl,
      placeholderNote: asset.placeholderNote,
      generationCount: asset.generationCount,
    })),
    marketingContent: params.includeMarketingContent ? params.marketingContent : null,
    zipExport: ZIP_EXPORT_CAPABILITY,
  };

  const blob = new Blob([JSON.stringify(manifest, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function copyMarketingContentToClipboard(
  content: MarketingContent,
): Promise<boolean> {
  const formatted = [
    content.headline.trim(),
    '',
    content.caption.trim(),
    '',
    content.cta.trim(),
    content.hashtags.length > 0 ? `\n${content.hashtags.join(' ')}` : '',
  ]
    .join('\n')
    .trim();

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(formatted);
      return true;
    } catch {
      // Fallback below
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = formatted;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
