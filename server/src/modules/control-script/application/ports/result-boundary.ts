import type { ScriptResult } from '../../domain/model';
import type { ScriptSnapshot } from '../input-snapshot';
import type { ScriptProviderDescriptor } from './provider';

export interface ScriptResultBoundary {
  parseResult(raw: unknown, expected: {
    snapshot: ScriptSnapshot; descriptor: ScriptProviderDescriptor;
  }): ScriptResult;
}
