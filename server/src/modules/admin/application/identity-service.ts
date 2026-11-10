import { effectiveRole, type AdminIdentity } from '../domain/identity';

export class AdminIdentityService {
  getMe(user: AdminIdentity | undefined) {
    if (!user || user.role === undefined || user.email === undefined) return undefined;
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName ?? null,
      avatarUrl: user.avatarUrl ?? null,
      role: effectiveRole(user.role),
      status: user.status ?? 'active',
    };
  }
}
