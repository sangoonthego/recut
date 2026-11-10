import { buildGenerationContext } from '../../domain/assemble';
import { GenerationContextAssemblyError } from '../../domain/errors';
import type { JsonObject } from '../../domain/model';
import type { ApprovedPipelineReader } from '../ports/approved-pipeline-reader';
import type { GenerationContextReport, GenerationContextValidator } from '../ports/context-validator';
import type { ProductImageSource } from '../ports/product-image-source';

export interface GenerationContextResult {
  readonly context: JsonObject;
  readonly report: GenerationContextReport;
}

export interface GenerationContextServiceOptions {
  readonly now?: () => Date;
  readonly images?: ProductImageSource;
}

/** Read-only: assembles and inspects the context; never writes, enqueues or calls a provider. */
export class GenerationContextService {
  constructor(private readonly reader: ApprovedPipelineReader,
    private readonly validator: GenerationContextValidator,
    private readonly options: GenerationContextServiceOptions = {}) {}

  async assemble(ownerId: string, projectId: string): Promise<GenerationContextResult> {
    const states = await this.reader.read(ownerId, projectId);
    const images = this.options.images ? await this.options.images.listImages(ownerId, projectId) : [];
    const context = buildGenerationContext({ ...states, images, now: (this.options.now ?? (() => new Date()))() });
    const report = this.validator.inspect(context);
    if (!report.schemaValid) throw new GenerationContextAssemblyError('GC_ASSEMBLED_SCHEMA_INVALID');
    return { context, report };
  }
}
