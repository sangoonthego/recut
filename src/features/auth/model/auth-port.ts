/** Provider-neutral browser auth boundary. Backend acceptance is tracked separately. */
export type AuthEvent = 'SIGNED_IN' | 'SIGNED_OUT' | 'TOKEN_REFRESHED' | 'USER_UPDATED';

export interface AuthSessionSnapshot {
  /** Supabase subject, not an application authorization decision. */
  subject: string;
  /** Unix seconds; null only when the provider omits an expiry. */
  expiresAt: number | null;
}

export interface AuthPort {
  signInWithGoogle(returnPath?: string): Promise<void>;
  getSession(): Promise<AuthSessionSnapshot | null>;
  getAccessToken(): Promise<string | null>;
  refreshSession(): Promise<AuthSessionSnapshot | null>;
  subscribe(listener: (event: AuthEvent, snapshot: AuthSessionSnapshot | null) => void): () => void;
  signOut(): Promise<void>;
}
