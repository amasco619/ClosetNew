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
  storageStage?: 'upload' | 'signed-url';
};

function errorChain(error: unknown): object[] {
  const chain: object[] = [];
  let current = error;
  for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth++) {
    chain.push(current);
    const value = current as { cause?: unknown; underlyingError?: unknown; originalError?: unknown; error?: unknown };
    current = value.underlyingError ?? value.cause ?? value.originalError ?? value.error;
  }
  return chain;
}

function diagnosticToken(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.:-]{1,40}$/.test(value)) return undefined;
  return value;
}

export function uploadErrorName(error: unknown): string {
  const name = errorChain(error).reverse().map(value => diagnosticToken((value as { name?: unknown }).name))
    .find((value): value is string => Boolean(value));
  return name ?? 'UnknownError';
}

export function uploadErrorCode(error: unknown): string {
  const code = errorChain(error).map(value => {
    const part = value as { code?: unknown; statusCode?: unknown };
    return diagnosticToken(part.code) ?? diagnosticToken(part.statusCode);
  })
    .find((value): value is string => Boolean(value));
  if (code) return code;
  const status = storageUploadStatus(error);
  return status === undefined ? 'UNKNOWN' : `HTTP_${status}`;
}

export function isRetryablePhotoUploadError(error: unknown): boolean {
  if (storageUploadFailureKind(error)) return false;
  const status = storageUploadStatus(error);
  if (status !== undefined) return [408, 425, 429].includes(status) || status >= 500;
  return isNetworkOfflineFailure(error) || isStorageUploadTimeout(error);
}

export function singleItemSaveFailureCopy(
  stage: 'resize' | 'upload' | 'save' | 'local-save',
  online: boolean | null,
  error?: unknown,
): { title: string; message: string } {
  if (stage === 'upload') {
    if (online === false) {
      return {
        title: 'Photo upload failed',
        message: 'The photo could not be uploaded because this device is offline. Your photo is still here. Check your connection, then tap Save to Wardrobe to try again.',
      };
    }
    const kind = storageUploadFailureKind(error);
    const status = storageUploadStatus(error);
    if (status === 401 || status === 403) {
      return { title: 'Photo upload failed', message: 'Photo upload was not authorised. Your photo is still here. Sign in again and try saving.' };
    }
    if (kind === 'too-large') {
      return { title: 'Photo upload failed', message: 'The photo is too large to upload. Choose a photo under 6 MB and try saving.' };
    }
    if (kind) {
      return { title: 'Photo upload failed', message: 'The photo upload was rejected. Your photo is still here. Choose a supported photo and try again.' };
    }
    return {
      title: 'Photo upload failed',
      message: 'The photo could not be uploaded. Your photo is still here. Tap Save to Wardrobe to try again.',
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

function safeUploadReport(input: UploadErrorReport) {
  return {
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
    storageStage: input.storageStage === 'upload' || input.storageStage === 'signed-url'
      ? input.storageStage : undefined,
  };
}

/** Never accepts an exception, URI, message or user identifier. */
export function reportUploadError(input: Pick<UploadErrorReport, 'stage' | 'code'>) {
  if (typeof __DEV__ === 'undefined' || !__DEV__ || !UPLOAD_DIAGNOSTICS_ENABLED) return;
  try {
    console.log('[upload]', {
      stage: stages.includes(input.stage) ? input.stage : 'unknown',
      code: diagnosticToken(input.code) ?? 'UNKNOWN',
    });
  } catch {
    // Diagnostics must not prevent the failure message.
  }
}

/** Safe, dev-only save diagnostics work without changing environment flags. */
export function reportSingleItemSaveFailure(input: UploadErrorReport) {
  if (typeof __DEV__ === 'undefined' || !__DEV__) return;
  try {
    console.log('[wardrobe-save-failure]', { event: 'wardrobe_save_failure', ...safeUploadReport(input) });
  } catch {
    // Diagnostics must not prevent the failure message.
  }
  reportUploadError({ stage: input.stage, code: input.code });
}

/** A stuck native network-state read must not hide the failure dialog. */
export async function readSaveOnlineStatus(
  fetchState: () => Promise<{ isConnected: boolean | null; isInternetReachable: boolean | null }>,
): Promise<boolean | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fetchState().then(state => state.isInternetReachable ?? state.isConnected ?? null),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 1000); }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
