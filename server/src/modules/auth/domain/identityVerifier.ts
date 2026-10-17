export interface VerifiedPrincipal {
  readonly subject: string;
  readonly issuerEmail?: string;
}

export type VerificationResult =
  | { readonly kind: 'verified'; readonly principal: VerifiedPrincipal }
  | { readonly kind: 'invalid'; readonly reason?: string }
  | { readonly kind: 'unavailable'; readonly reason?: string };

export interface IdentityVerifier {
  verify(accessToken: string): Promise<VerificationResult>;
}
