export type DesignMediaErrorCode =
  | 'DESIGN_MEDIA_EMPTY'
  | 'DESIGN_MEDIA_LIMIT_EXCEEDED'
  | 'DESIGN_MEDIA_UNSUPPORTED_FORMAT'
  | 'DESIGN_MEDIA_MIME_MISMATCH'
  | 'DESIGN_MEDIA_CORRUPTED'
  | 'DESIGN_MEDIA_ANIMATED'
  | 'DESIGN_MEDIA_DIMENSIONS_EXCEEDED'
  | 'DESIGN_REFERENCE_LIMIT_EXCEEDED'
  | 'DESIGN_ARTIFACT_INTEGRITY_FAILED'
  | 'DESIGN_ARTIFACT_DIMENSIONS_MISMATCH'
  | 'DESIGN_ARTIFACT_NOT_FOUND'
  | 'DESIGN_ARTIFACT_EXISTS'
  | 'DESIGN_STORAGE_CONFIG_INVALID'
  | 'DESIGN_STORAGE_ROOT_UNSAFE'
  | 'DESIGN_STORAGE_PATH_UNSAFE'
  | 'DESIGN_STORAGE_IO_FAILED'
  | 'DESIGN_HANDOFF_DIGEST_MISMATCH';

/** Credential-safe, structured domain error for Design Generation media and storage operations. */
export class DesignMediaError extends Error {
  readonly code: DesignMediaErrorCode;

  constructor(code: DesignMediaErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'DesignMediaError';
    this.code = code;
  }
}

