import { buildGenerationContext } from '../../domain/assemble';
import { GenerationContextAssemblyError } from '../../domain/errors';
import type { JsonObject } from '../../domain/model';
import type { ApprovedPipelineReader } from '../ports/approved-pipeline-reader';
import type { GenerationContextReport, GenerationContextValidator } from '../ports/context-validator';

export interface GenerationContextResult {
  readonly context: JsonObject;
  readonly report: GenerationContextReport;
}

/** Read-only: assembles and inspects the context; never writes, enqueues or calls a provider. */
export class GenerationContextService {
  constructor(private readonly reader: ApprovedPipelineReader,
    private readonly validator: GenerationContextValidator,
    private readonly options: { now?: () => Date } = {}) {}

  async assemble(ownerId: string, projectId: string): Promise<GenerationContextResult> {
    const states = await this.reader.read(ownerId, projectId);
    const context = buildGenerationContext({ ...states, now: (this.options.now ?? (() => new Date()))() });
    const report = this.validator.inspect(context);
    if (!report.schemaValid) throw new GenerationContextAssemblyError('GC_ASSEMBLED_SCHEMA_INVALID');
    return { context, report };
  }
}
