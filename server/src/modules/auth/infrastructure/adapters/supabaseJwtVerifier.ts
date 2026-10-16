import * as jose from 'jose';
import type { IdentityVerifier, VerificationResult } from '../../domain/identityVerifier';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SupabaseJwtVerifierOptions {
  jwksUrl?: string;
  issuer: string;
  audience: string;
  clockTolerance?: number;
  cooldownDuration?: number;
  timeoutDuration?: number;
  maxTokenAge?: number;
}

export class SupabaseJwtVerifier implements IdentityVerifier {
  private readonly jwksSet: ReturnType<typeof jose.createRemoteJWKSet>;
  private readonly issuer: string;
  private readonly audience: string;
  private readonly clockTolerance: number;
  private readonly maxTokenAge: number;

  constructor(options: SupabaseJwtVerifierOptions) {
    this.issuer = options.issuer;
    this.audience = options.audience;
    this.clockTolerance = options.clockTolerance ?? 5;
    this.maxTokenAge = options.maxTokenAge ?? 900;

    if (this.clockTolerance < 0 || this.clockTolerance > 5 || !Number.isInteger(this.clockTolerance)) {
      throw new Error('SupabaseJwtVerifier clockTolerance must be an integer between 0 and 5.');
    }
    if (this.maxTokenAge < 1 || this.maxTokenAge > 900 || !Number.isInteger(this.maxTokenAge)) {
      throw new Error('SupabaseJwtVerifier maxTokenAge must be an integer between 1 and 900.');
    }

    const jwksUrl = options.jwksUrl ?? `${options.issuer.replace(/\/$/, '')}/.well-known/jwks.json`;
    this.jwksSet = jose.createRemoteJWKSet(new URL(jwksUrl), {
      timeoutDuration: options.timeoutDuration ?? 5000,
      cooldownDuration: options.cooldownDuration ?? 30000,
    });
  }

  async verify(accessToken: string): Promise<VerificationResult> {
    try {
      const { payload } = await jose.jwtVerify(accessToken, this.jwksSet, {
        issuer: this.issuer,
        audience: this.audience,
        clockTolerance: this.clockTolerance,
        algorithms: ['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512', 'EdDSA'],
        requiredClaims: ['exp', 'iat'],
      });

      if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
        return { kind: 'invalid', reason: 'Token missing required exp claim' };
      }

      if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat)) {
        return { kind: 'invalid', reason: 'Token missing or invalid iat claim' };
      }

      const nowSec = Math.floor(Date.now() / 1000);
      if (payload.iat > nowSec + this.clockTolerance) {
        return { kind: 'invalid', reason: 'Token iat is in the future' };
      }

      if (payload.exp <= payload.iat) {
        return { kind: 'invalid', reason: 'Token exp must be strictly greater than iat' };
      }

      if (payload.exp - payload.iat > this.maxTokenAge) {
        return { kind: 'invalid', reason: 'Token lifetime exceeds maximum permitted TTL' };
      }

      const sub = payload.sub;
      if (!sub || typeof sub !== 'string' || !UUID_REGEX.test(sub)) {
        return { kind: 'invalid', reason: 'Subject claim must be a valid UUID' };
      }

      const email = typeof payload.email === 'string' && payload.email ? payload.email : undefined;

      return {
        kind: 'verified',
        principal: {
          subject: sub.toLowerCase(),
          ...(email ? { issuerEmail: email } : {}),
        },
      };
    } catch (error: unknown) {
      if (this.isUnavailableError(error)) {
        return { kind: 'unavailable', reason: error instanceof Error ? error.message : String(error) };
      }
      return { kind: 'invalid', reason: error instanceof Error ? error.message : String(error) };
    }
  }

  private isUnavailableError(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    if (error instanceof jose.errors.JWKSNoMatchingKey) return false;
    if (error instanceof jose.errors.JWKSTimeout || error instanceof jose.errors.JWKSInvalid) return true;
    const err = error as Record<string, unknown>;
    const code = typeof err.code === 'string' ? err.code : undefined;
    const name = typeof err.name === 'string' ? err.name : undefined;
    const message = typeof err.message === 'string' ? err.message : '';
    if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ETIMEDOUT') return true;
    if (name === 'FetchError' || (name === 'TypeError' && message.includes('fetch failed'))) return true;
    if (message.includes('Expected 200 OK from the JSON Web Key Set')) return true;
    if (message.includes('JSON Web Key Set HTTP response')) return true;
    if ('cause' in err && this.isUnavailableError(err.cause)) return true;
    return false;
  }
}
