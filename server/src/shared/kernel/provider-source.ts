export interface ProviderSelection<T> {
  readonly primary: T;
  readonly backups: readonly T[];
  readonly routed: boolean;
}

export interface ProviderSource<T> {
  readonly simulated: boolean;
  acquire(jobId?: string): Promise<ProviderSelection<T>>;
  simulationFor?(jobId: string): Promise<boolean>;
}

export class ProviderNotConfiguredError extends Error {
  readonly code = 'AI_PROVIDER_NOT_CONFIGURED' as const;
  readonly providers: readonly string[];

  constructor(providers: readonly string[]) {
    const unique = [...new Set(providers)];
    super(`AI provider credentials are not configured for: ${unique.join(', ')}.`);
    this.name = 'ProviderNotConfiguredError';
    this.providers = Object.freeze(unique);
  }
}

export function fixedProviderSource<T extends { descriptor: { simulated: boolean } }>(
  primary: T,
  backups?: readonly T[],
): ProviderSource<T> {
  const routed = backups !== undefined;
  const frozenBackups = Object.freeze([...(backups ?? [])]);
  const selection: ProviderSelection<T> = Object.freeze({
    primary,
    backups: frozenBackups,
    routed,
  });
  return {
    simulated: primary.descriptor.simulated,
    async acquire() {
      return selection;
    },
  };
}

export function isProviderSource<T>(value: T | ProviderSource<T>): value is ProviderSource<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'acquire' in value &&
    typeof (value as ProviderSource<T>).acquire === 'function' &&
    'simulated' in value &&
    typeof (value as ProviderSource<T>).simulated === 'boolean'
  );
}

export function isProviderUnavailableCredentialError(error: unknown): boolean {
  return (
    error instanceof ProviderNotConfiguredError ||
    (error instanceof Error &&
      (error.name === 'CredentialDecryptError' ||
        ('code' in error && (error as { code?: unknown }).code === 'AI_PROVIDER_NOT_CONFIGURED')))
  );
}
