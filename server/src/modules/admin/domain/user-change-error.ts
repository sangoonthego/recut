export type UserChangeErrorCode = 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND' | 'SELF_MODIFICATION_FORBIDDEN'
  | 'LAST_ADMIN_PROTECTED' | 'ROLE_UNCHANGED' | 'STATUS_UNCHANGED';

/** Pure failure contract; the HTTP adapter maps it to the public error envelope. */
export class AdminUserChangeError extends Error {
  constructor(public readonly status: 401 | 403 | 404 | 409, public readonly code: UserChangeErrorCode, message: string) {
    super(message);
    this.name = 'AdminUserChangeError';
  }
}
