import { timingSafeEqual } from 'node:crypto';
import type { IdentityVerifier, VerificationResult } from '../../domain/identityVerifier';

export class DevIdentityVerifier implements IdentityVerifier {
  constructor(private readonly identities: ReadonlyMap<string, string>) {}

  async verify(accessToken: string): Promise<VerificationResult> {
    const supplied = Buffer.from(accessToken);
    const match = [...this.identities].find(([candidate]) =>
      Buffer.byteLength(candidate) === supplied.length &&
      timingSafeEqual(Buffer.from(candidate), supplied),
    );

    if (match) {
      return {
        kind: 'verified',
        principal: {
          subject: match[1],
        },
      };
    }

    return {
      kind: 'invalid',
      reason: 'Unknown dev token',
    };
  }
}
