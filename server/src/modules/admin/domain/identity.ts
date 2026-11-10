export interface AdminIdentity {
  id: string;
  role?: string | null;
  status?: string | null;
  email?: string;
  fullName?: string | null;
  avatarUrl?: string | null;
}

export function effectiveRole(role: string | null): string {
  return role ?? 'marketer';
}

/** D11: use the current database row, never claims or a normalized unknown role. */
export function isActiveAdmin(user: Pick<AdminIdentity, 'role' | 'status'> | null | undefined): boolean {
  return user?.role === 'admin' && (user.status ?? 'active') === 'active';
}
