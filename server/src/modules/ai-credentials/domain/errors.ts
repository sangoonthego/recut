export class CredentialConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CredentialConfigError';
  }
}

export class CredentialDecryptError extends Error {
  readonly provider: string;

  constructor(provider: string) {
    super(`Provider ${provider} credential could not be decrypted.`);
    this.name = 'CredentialDecryptError';
    this.provider = provider;
  }
}

export class InvalidCredentialInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidCredentialInputError';
  }
}
