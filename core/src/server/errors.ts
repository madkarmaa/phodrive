import { BMP_ERRORS } from '../bmp/errors';

/** Recoverable server failures contain only application-owned messages. */
export const SERVER_ERRORS = {
    ...BMP_ERRORS,
    FILE_RECEIVE_FAILED: {
        code: 'FILE_RECEIVE_FAILED',
        message: 'Could not receive the selected file.'
    },
    FILE_TOO_LARGE: { code: 'FILE_TOO_LARGE', message: 'File is too large.' },
    UPLOAD_SPOOL_FAILED: {
        code: 'UPLOAD_SPOOL_FAILED',
        message: 'The server could not store the upload temporarily. Check its free disk space.'
    },
    UPLOAD_INPUT_REQUIRED: {
        code: 'UPLOAD_INPUT_REQUIRED',
        message: 'Choose files to upload.'
    },
    UPLOAD_INTEGRITY_FAILED: {
        code: 'UPLOAD_INTEGRITY_FAILED',
        message: 'Upload failed SHA-1 verification.'
    },
    INVALID_UPLOAD_REQUEST: { code: 'INVALID_UPLOAD_REQUEST', message: 'Invalid upload request.' },
    INVALID_FILE_NAME: { code: 'INVALID_FILE_NAME', message: 'Invalid file name' },
    FILES_REQUIRED: {
        code: 'FILES_REQUIRED',
        message: 'Choose at least one file.'
    },
    INVALID_FILE_NAME_OR_SIZE: {
        code: 'INVALID_FILE_NAME_OR_SIZE',
        message: 'Invalid file name or size.'
    },
    INCOMPLETE_FILE: {
        code: 'INCOMPLETE_FILE',
        message: 'The received file is incomplete.'
    },
    INVALID_PAGE_TOKEN: { code: 'INVALID_PAGE_TOKEN', message: 'Invalid page token' },
    FILE_LOCATION_UNAVAILABLE: {
        code: 'FILE_LOCATION_UNAVAILABLE',
        message: 'File names and folders are unavailable. Try again later.',
        status: 503
    },
    METADATA_UNAVAILABLE: {
        code: 'METADATA_UNAVAILABLE',
        message: 'Library metadata is unavailable.'
    },
    METADATA_SAVE_FAILED: {
        code: 'METADATA_SAVE_FAILED',
        message: 'Library metadata could not be saved.'
    },
    METADATA_REMOVE_FAILED: {
        code: 'METADATA_REMOVE_FAILED',
        message: 'The file was deleted, but its library metadata could not be removed.'
    },
    REPEATED_LIBRARY_PAGE: {
        code: 'REPEATED_LIBRARY_PAGE',
        message: 'Google Photos repeated a library page. Refresh to try again.'
    },
    LIBRARY_PAGE_CHANGED: {
        code: 'LIBRARY_PAGE_CHANGED',
        message: 'Google Photos changed during scanning. Refresh to continue.'
    },
    MISSING_MEDIA_KEY: { code: 'MISSING_MEDIA_KEY', message: 'Missing media key' },
    HASH_LOOKUP_MISMATCH: { code: 'HASH_LOOKUP_MISMATCH', message: 'Hash lookup mismatch' },
    COMMIT_TOKEN_MISMATCH: { code: 'COMMIT_TOKEN_MISMATCH', message: 'Commit token mismatch' },
    COMMIT_REJECTED: { code: 'COMMIT_REJECTED', message: 'Commit rejected' },
    UNKNOWN_COMMIT_STATUS: { code: 'UNKNOWN_COMMIT_STATUS', message: 'Unknown commit status' },
    INVALID_ACCOUNT: {
        code: 'INVALID_ACCOUNT',
        message: 'Enter a valid account email and AAS token'
    },
    AAS_AUTHENTICATION_FAILED: {
        code: 'AAS_AUTHENTICATION_FAILED',
        message: 'AAS authentication failed'
    },
    UPLOAD_START_RESPONSE_FAILED: {
        code: 'UPLOAD_START_RESPONSE_FAILED',
        message: 'Upload start response failed'
    },
    INVALID_TRANSFER_TOKEN: { code: 'INVALID_TRANSFER_TOKEN', message: 'Invalid transfer token' },
    COMMIT_OUTCOME_UNCERTAIN: {
        code: 'COMMIT_OUTCOME_UNCERTAIN',
        message: 'Commit outcome uncertain. Check Google Photos before retrying.'
    },
    UPLOAD_CANCELLED: { code: 'UPLOAD_CANCELLED', message: 'Upload cancelled.' },
    INVALID_FILE_REFERENCE: { code: 'INVALID_FILE_REFERENCE', message: 'Invalid file reference' },
    INVALID_DOWNLOAD_CONTENT_TYPE: {
        code: 'INVALID_DOWNLOAD_CONTENT_TYPE',
        message: 'Invalid download content type'
    },
    DOWNLOAD_INTEGRITY_FAILED: {
        code: 'DOWNLOAD_INTEGRITY_FAILED',
        message: 'Download integrity failed'
    },
    MISSING_DOWNLOAD_BODY: { code: 'MISSING_DOWNLOAD_BODY', message: 'Missing download body' },
    COULD_NOT_INSPECT_PHOTO_HEADER: {
        code: 'COULD_NOT_INSPECT_PHOTO_HEADER',
        message: 'Could not inspect photo header'
    },
    INVALID_DOWNLOAD_URL: { code: 'INVALID_DOWNLOAD_URL', message: 'Invalid download URL' },
    DOWNLOAD_MEDIA_MISMATCH: {
        code: 'DOWNLOAD_MEDIA_MISMATCH',
        message: 'Download media mismatch'
    },
    DOWNLOAD_FINGERPRINT_MISMATCH: {
        code: 'DOWNLOAD_FINGERPRINT_MISMATCH',
        message: 'Download fingerprint mismatch'
    },
    INVALID_CHUNK_VARINT: { code: 'INVALID_CHUNK_VARINT', message: 'Invalid chunk varint' },
    INVALID_DOWNLOADED_BMP: {
        code: 'INVALID_DOWNLOADED_BMP',
        message: 'Downloaded BMP is invalid or damaged'
    },
    OVERSIZED_PROTOBUF_INTEGER: {
        code: 'OVERSIZED_PROTOBUF_INTEGER',
        message: 'Oversized protobuf integer'
    },
    INVALID_PROTOBUF_INTEGER: {
        code: 'INVALID_PROTOBUF_INTEGER',
        message: 'Invalid protobuf integer'
    },
    INVALID_PROTOBUF_FIELD: { code: 'INVALID_PROTOBUF_FIELD', message: 'Invalid protobuf field' },
    TRUNCATED_PROTOBUF_FIELD: {
        code: 'TRUNCATED_PROTOBUF_FIELD',
        message: 'Truncated protobuf field'
    },
    UNSUPPORTED_PROTOBUF_FIELD: {
        code: 'UNSUPPORTED_PROTOBUF_FIELD',
        message: 'Unsupported protobuf field'
    },
    MISSING_OR_AMBIGUOUS_PROTOBUF_FIELD: {
        code: 'MISSING_OR_AMBIGUOUS_PROTOBUF_FIELD',
        message: 'Missing or ambiguous protobuf field'
    },
    INVALID_PROTOBUF_FIELD_TYPE: {
        code: 'INVALID_PROTOBUF_FIELD_TYPE',
        message: 'Invalid protobuf field type'
    },
    INVALID_UTF_8_IN_RESPONSE: {
        code: 'INVALID_UTF_8_IN_RESPONSE',
        message: 'Invalid UTF-8 in response'
    },
    INVALID_FILE_METADATA: { code: 'INVALID_FILE_METADATA', message: 'Invalid file metadata.' },
    NOT_TRASHED: {
        code: 'NOT_TRASHED',
        message: 'Only files in Trash can be restored or deleted forever.'
    },
    INVALID_MUTATION_RESPONSE: {
        code: 'INVALID_MUTATION_RESPONSE',
        message: 'Google Photos returned an unexpected result.'
    },
    DUPLICATE_IN_TRASH: {
        code: 'DUPLICATE_IN_TRASH',
        message: 'A copy of this file is already in Trash. Restore or delete that copy, then retry.'
    },
    MUTATION_PARTIAL: {
        code: 'MUTATION_PARTIAL',
        message: 'Google Photos confirmed only some files.'
    },
    INCOMPLETE_DOWNLOAD_CHUNKS: {
        code: 'INCOMPLETE_DOWNLOAD_CHUNKS',
        message: 'Load the remaining chunks before downloading.'
    },
    DOWNLOAD_CHUNK_MISMATCH: {
        code: 'DOWNLOAD_CHUNK_MISMATCH',
        message: 'Downloaded chunks do not match this file.'
    },
    FILE_INTEGRITY_FAILED: {
        code: 'FILE_INTEGRITY_FAILED',
        message: 'Reconstructed file failed SHA-256 verification.'
    },
    COULD_NOT_CLOSE_THE_DOWNLOADED_FILE: {
        code: 'COULD_NOT_CLOSE_THE_DOWNLOADED_FILE',
        message: 'Could not close the downloaded file.'
    },
    COULD_NOT_READ_THE_DOWNLOADED_FILE: {
        code: 'COULD_NOT_READ_THE_DOWNLOADED_FILE',
        message: 'Could not read the downloaded file.'
    },
    SHARE_NOT_FOUND: {
        code: 'SHARE_NOT_FOUND',
        message: 'Share not found.',
        status: 404
    },
    SHARE_FILE_NOT_FOUND: {
        code: 'SHARE_FILE_NOT_FOUND',
        message: 'File not found in this share.',
        status: 404
    },
    SHARE_INVALID: {
        code: 'SHARE_INVALID',
        message: 'This share cannot be created from the selected items.',
        status: 400
    },
    SHARE_SNAPSHOT_INCOMPLETE: {
        code: 'SHARE_SNAPSHOT_INCOMPLETE',
        message: 'A file in this share is incomplete or partly in Trash.',
        status: 409
    },
    SHARE_ACCOUNT_DISCONNECTED: {
        code: 'SHARE_ACCOUNT_DISCONNECTED',
        message: "This share's Google account is disconnected. Reconnect it to restore downloads.",
        status: 409
    },
    SHARE_MEDIA_UNAVAILABLE: {
        code: 'SHARE_MEDIA_UNAVAILABLE',
        message: 'Google Photos could not provide this shared file.',
        status: 502
    },
    SHARE_DISABLED: {
        code: 'SHARE_DISABLED',
        message: 'Public sharing is not configured on this server.',
        status: 503
    },
    SHARE_LIMIT_EXCEEDED: {
        code: 'SHARE_LIMIT_EXCEEDED',
        message: 'A share supports up to 500 files, 2048 chunks and a 256 KiB manifest.',
        status: 413
    },
    SHARE_BUSY: {
        code: 'SHARE_BUSY',
        message: 'Too many public download requests. Try again shortly.',
        status: 429
    }
} as const;

export type ServerError =
    | (typeof SERVER_ERRORS)[keyof typeof SERVER_ERRORS]
    | {
          readonly code: 'REQUEST_FAILED';
          readonly message: string;
          readonly stage?: string;
          readonly status?: number;
          readonly retryAfterSeconds?: number;
      }
    | { readonly code: 'THROTTLED'; readonly message: string; readonly retryAfterSeconds: number };
