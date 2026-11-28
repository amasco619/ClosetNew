import {
  isNetworkOfflineFailure,
  isStorageUploadTimeout,
  storageUploadFailureKind,
  storageUploadStatus,
} from './storageUploadBounds';

export const UPLOAD_DIAGNOSTICS_ENABLED =
  typeof __DEV__ !== 'undefined' && __DEV__ &&
  process.env.EXPO_PUBLIC_UPLOAD_DIAGNOSTICS === '1';

const stages = ['resize', 'background-removal', 'cutout-write', 'classify', 'upload', 'save', 'local-save'] as const;

type UploadErrorReport = {
  stage: typeof stages[number];
  code: string;
  errorName?: string;
  status?: number;
  online?: boolean | null;
  elapsedMs?: number;
  imageBytes?: number | null;
  retryCount?: number;
  cleanupFailed?: boolean;
};

function errorChain(error: unknown): object[] {
  const chain: object[] = [];
  let current = error;
  for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth++) {
    chain.push(current);
    const value = current as { cause?: unknown; underlyingError?: unknown; error?: unknown };
    current = value.underlyingError ?? value.cause ?? value.error;
  }
  return chain;
}

function diagnosticToken(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.:-]{1,40}$/.test(value)) return undefined;
  return value;
}

export function uploadErrorName(error: unknown): string {
  const name = errorChain(error).map(value => diagnosticToken((value as { name?: unknown }).name))
    .find((value): value is string => Boolean(value));
  return name ?? 'UnknownError';
}

export function uploadErrorCode(error: unknown): string {
  const code = errorChain(error).map(value => diagnosticToken((value as { code?: unknown }).code))
    .find((value): value is string => Boolean(value));
  if (code) return code;
  const status = storageUploadStatus(error);
  return status === undefined ? 'UNKNOWN' : `HTTP_${status}`;
}

export function isRetryablePhotoUploadError(error: unknown): boolean {
  if (storageUploadFailureKind(error)) return false;
  const status = storageUploadStatus(error);
  return isNetworkOfflineFailure(error) || isStorageUploadTimeout(error) ||
    status === 408 || status === 425 || status === 429 ||
    (status !== undefined && status >= 500);
}

export function singleItemSaveFailureCopy(
  stage: 'resize' | 'upload' | 'save' | 'local-save',
  online: boolean | null,
  retryableUpload = true,
): { title: string; message: string } {
  if (stage === 'upload') {
    if (online === false) {
      return {
        title: 'Photo upload failed',
        message: 'The photo could not be uploaded because this device is offline. Your photo is still here. Check your connection, then tap Save to Wardrobe to try again.',
      };
    }
    return retryableUpload
      ? {
          title: 'Photo upload failed',
          message: 'The photo could not be uploaded. Your photo is still here. Tap Save to Wardrobe to try again.',
        }
      : {
          title: 'Photo upload failed',
          message: 'The photo upload was rejected. Your photo is still here. Choose a supported photo and try again.',
        };
  }
  if (stage === 'local-save') {
    return {
      title: 'Could not save this photo',
      message: 'The photo could not be saved on this device. Check available storage and try again.',
    };
  }
  if (stage === 'resize') {
    return {
      title: 'Could not prepare this photo',
      message: 'The photo could not be prepared for upload. Choose it again and try saving.',
    };
  }
  return {
    title: 'Could not save to your wardrobe',
    message: online === false
      ? 'Your photo is safe on this device. Check your connection, then tap Save to Wardrobe to try again.'
      : 'Your photo is safe on this device. Tap Save to Wardrobe to try again.',
  };
}

/** Never accepts an exception, URI, message or user identifier. */
export function reportUploadError(input: UploadErrorReport) {
  if (typeof __DEV__ === 'undefined' || !__DEV__ || !UPLOAD_DIAGNOSTICS_ENABLED) return;
  console.log('[upload]', {
    stage: stages.includes(input.stage) ? input.stage : 'unknown',
    code: diagnosticToken(input.code) ?? 'UNKNOWN',
    errorName: diagnosticToken(input.errorName) ?? 'UnknownError',
    status: Number.isInteger(input.status) && input.status! >= 100 && input.status! <= 599
      ? input.status
      : undefined,
    online: typeof input.online === 'boolean' ? input.online : null,
    elapsedMs: Number.isFinite(input.elapsedMs) ? Math.max(0, Math.round(input.elapsedMs!)) : undefined,
    imageBytes: input.imageBytes === null ? null :
      Number.isFinite(input.imageBytes) ? Math.max(0, Math.round(input.imageBytes!)) : undefined,
    retryCount: Number.isInteger(input.retryCount) ? Math.max(0, input.retryCount!) : 0,
    cleanupFailed: input.cleanupFailed === true,
  });
}
