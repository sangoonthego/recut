import type { components } from '../../../../contracts/generated/public';
import type { RecutDatabase } from '../../infrastructure/database/client';
import { PostgresCreativeAngleRepository } from '../../shared/persistence/postgresCreativeAngleRepository';
import { PostgresControlScriptRepository, hasActiveScriptWork } from '../../modules/control-script';
import { GenerationContextNotReadyError } from '../../modules/generation-context';
import { PostgresProductMediaStore } from '../../modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { PostgresControlVideo, VideoCommandError, VideoExecution, type VerifyRetrievedVideo, type VideoExecutionAdapters,
  type VideoPreparation, type VideoRemoteProvider } from '../../modules/control-video';
import { createGenerationContextService } from './generation-context';

/** Candidate-only assembly. The active server and dispatcher have no dependency on this factory. */
export function composeControlVideoCandidate(db: RecutDatabase, adapters: VideoExecutionAdapters, preparation?: VideoPreparation,
  remote?: { provider: VideoRemoteProvider; verify: VerifyRetrievedVideo }) {
  if (remote && !preparation) throw new Error('Remote Video requires a preparation adapter.');
  const store = new PostgresControlVideo(db, async (tx, ownerId, projectId, request) => {
    const angle = new PostgresCreativeAngleRepository(tx, hasActiveScriptWork);
    const script = new PostgresControlScriptRepository(tx);
    const media = new PostgresProductMediaStore(tx);
    const contextService = createGenerationContextService({
      creativeAngle: { getState: (owner, project) => angle.getState(project, owner) },
      controlScript: { getState: (owner, project) => script.getState(project, owner) },
    }, {
      images: {
        async listImages(owner, project) {
          const product = await media.findOwnedProduct(owner, project);
          if (!product) return [];
          return (await media.listMedia(product.id)).filter(row => row.assetStatus === 'ready').map(row => ({
            assetId: row.assetId, role: row.role, mediaType: row.mediaType, sha256: row.sha256,
            sizeBytes: row.sizeBytes, sortOrder: row.sortOrder, createdAt: row.createdAt,
          }));
        },
      },
    });
    const { context, report } = await contextService.assemble(ownerId, projectId).catch((error: unknown) => {
      if (!(error instanceof GenerationContextNotReadyError)) throw error;
      throw new VideoCommandError('SCRIPT_CONTEXT_STALE');
    });
    // GenerationContextService validated the wire shape before returning the context.
    const approved = context.approvedScript as components['schemas']['ControlScript'];
    if (approved.context.contextDigest !== request.contextDigest) throw new VideoCommandError('SCRIPT_CONTEXT_STALE');
    const heroes = (context.assets as { role: string; required: boolean; sha256: string;
      reference: { kind: string; assetId?: string } }[]).filter(image => image.role === 'hero' && image.required);
    const hero = heroes[0];
    if (!report.contractReady || approved.id !== request.scriptId || approved.revision !== request.scriptRevision
      || heroes.length !== 1 || hero?.reference.kind !== 'backend-asset'
      || hero.reference.assetId !== request.heroAssetId || hero.sha256 !== request.heroSha256) {
      throw new VideoCommandError('VIDEO_SOURCE_STALE');
    }
    return { source: { ...request, scriptVersion: approved.version }, context };
  }, preparation !== undefined, remote !== undefined);
  return { store, execution: new VideoExecution(store, adapters, preparation, remote && { ...remote, store }) };
}
