/** A private CLI/domain refusal, never a new public API error code. */
export class BootstrapRefused extends Error {
  constructor() {
    super('Bootstrap request refused.');
    this.name = 'BootstrapRefused';
  }
}
