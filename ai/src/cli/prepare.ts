import { PreparationError } from '../generation-preparation/types';

export interface PrepareOptions { fixture: 'serum-enriched-v2'; shot: 'research-hero-01'; output?: string }
export interface PrepareCliPorts {
  prepare(options: PrepareOptions): Promise<{ outputDirectory: string; localPackage: 'LOCAL_PACKAGE_VALID'; gpuHandoff: 'CONDITIONAL' | 'BLOCKED'; packageId: string }>;
  print(value: unknown): void;
}

/** Argument handling and error mapping only. The tooling composition root supplies offline I/O. */
export function parsePrepareArguments(args: string[]): PrepareOptions {
  const options: PrepareOptions = { fixture: 'serum-enriched-v2', shot: 'research-hero-01' };
  const seen = new Set<string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index], value = args[index + 1];
    if (!['--fixture', '--shot', '--output'].includes(key) || seen.has(key) || !value || value.startsWith('--'))
      throw new PreparationError('PREP_CLI_ARGUMENT_INVALID');
    seen.add(key);
    if (key === '--fixture') {
      if (value !== options.fixture) throw new PreparationError('PREP_CLI_FIXTURE_UNSUPPORTED');
    } else if (key === '--shot') {
      if (value !== options.shot) throw new PreparationError('PREP_CLI_SHOT_UNSUPPORTED');
    } else options.output = value;
  }
  return options;
}

export async function runPrepareCli(args: string[], ports: PrepareCliPorts): Promise<number> {
  let options: PrepareOptions;
  try { options = parsePrepareArguments(args); }
  catch (error) {
    ports.print({ status: 'FAIL', code: error instanceof PreparationError ? error.code : 'PREP_CLI_ARGUMENT_INVALID', stage: 'CLI' });
    return 2;
  }
  try {
    ports.print({ status: 'RUNNING', stages: ['S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'S07'], fixture: options.fixture, shot: options.shot });
    const result = await ports.prepare(options);
    ports.print({ status: 'PASS', ...result, runtimeTested: false, productionExportReady: false });
    return 0;
  } catch (error) {
    // Do not echo arbitrary exceptions: external paths or credentials may be in their messages.
    ports.print({ status: 'FAIL', code: error instanceof PreparationError || (error instanceof Error && 'code' in error && typeof error.code === 'string')
      ? (error as { code: string }).code : 'PREP_EXECUTION_FAILED', runtimeTested: false });
    return 1;
  }
}
