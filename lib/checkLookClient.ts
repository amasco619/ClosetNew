import { z } from 'zod';
import type { ApiRequestError, authenticatedApiRequest } from './query-client';
import type { CheckLookLocalPreflightReason, CheckLookResult } from './checkLook';
import type { CheckLookRequest } from './checkLookGuard';
export type { CheckLookRequest } from './checkLookGuard';

export const CHECK_LOOK_BUDGET_MS = 6_000;
export const JUDGE_DISABLED_FOREGROUND_MS = 15 * 60_000;
export type CheckLookReasonAccess = 'premium' | 'first-look' | 'locked';
export const JUDGE_MISSING_FACTS = [
  'denomination', 'assigned_set', 'announced_colours', 'hem_position', 'sleeve_lining', 'sleeve_length',
  'back_strap_coverage', 'print_colours',
] as const;
export type JudgeMissingFact = typeof JUDGE_MISSING_FACTS[number];
export type CheckLookDisplayResult = (CheckLookResult | {
  source: 'judge'; tier: 'free'; verdict: "Can't judge";
  askWithheld?: true;
} | {
  source: 'judge'; tier: 'premium'; verdict: "Can't judge"; reason: string;
  reasonAccess?: 'premium';
} | {
  source: 'judge'; tier: 'premium'; verdict: 'Works' | 'Almost' | 'Rethink';
  reasonAccess?: 'premium'; reason: string; swapSuggestion: { replacesId: string; replacementId: string } | null;
} | {
  source: 'judge'; tier: 'premium'; verdict: 'Ask';
  reasonAccess?: 'premium'; reason?: string; question: string; missingFact: JudgeMissingFact;
} | {
  source: 'judge'; tier: 'free'; verdict: 'Works' | 'Almost' | 'Rethink';
  reasonAccess: 'first-look'; reason: string;
} | {
  source: 'judge'; tier: 'free'; verdict: 'Works' | 'Almost' | 'Rethink';
  reasonAccess: 'locked';
}) & {
  feedbackRequestId?: string;
  reasonAccess?: CheckLookReasonAccess;
  reason?: string;
  askWithheld?: true;
};

const responseSchema = z.union([
  z.object({ useLocalCheck: z.literal(true), reason: z.enum(['disabled', 'unavailable']) }),
  z.object({
    verdict: z.enum(['Works', 'Almost', 'Rethink', 'Ask', "Can't judge"]),
    reason: z.string().max(1000).optional(),
    reasonAccess: z.enum(['premium', 'first-look', 'locked']).optional(),
    askWithheld: z.boolean().optional(),
    swapSuggestion: z.object({ replacesId: z.string().uuid(), replacementId: z.string().uuid() }).nullable().optional(),
    question: z.string().min(1).max(300).optional(),
    missing_fact: z.enum(JUDGE_MISSING_FACTS).optional(),
    request_id: z.string().uuid().optional(),
  }),
]);

// Capability only; no account data or result is retained across checks.
let foregroundMs = 0;
let lastTick = Date.now();
let active = true;
let disabledUntil = 0;
let tracking = false;
const pendingSubmissionKeys = new Map<string, string>();

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, canonical(child)]),
  );
  return value;
}

function requestSignature(request: CheckLookRequest): string {
  return JSON.stringify(canonical(request));
}

export function createCheckLookSubmissionKey(): string {
  const nativeCrypto = globalThis.crypto as Crypto & { randomUUID?: () => string };
  if (typeof nativeCrypto?.randomUUID === 'function') return nativeCrypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
    const value = Math.floor(Math.random() * 16);
    return (char === 'x' ? value : (value & 0x3) | 0x8).toString(16);
  });
}

function clearPendingKey(signature: string, key: string) {
  if (pendingSubmissionKeys.get(signature) === key) pendingSubmissionKeys.delete(signature);
}

function tick(now = Date.now()) {
  if (active) foregroundMs += Math.max(0, now - lastTick);
  lastTick = now;
  return foregroundMs;
}
export function recordJudgeActivity(isActive: boolean, now = Date.now()) {
  tick(now);
  active = isActive;
}
export function trackJudgeForeground(source: {
  currentState: string | null;
  addEventListener(event: 'change', callback: (state: string) => void): unknown;
}) {
  if (tracking) return;
  tracking = true;
  recordJudgeActivity(source.currentState === 'active');
  // One listener for the app-session capability cache, not per sheet or account.
  source.addEventListener('change', state => recordJudgeActivity(state === 'active'));
}
export function judgeDisabledForSession(now = Date.now()) {
  return tick(now) < disabledUntil;
}
export const _testOverrides: {
  post?: typeof authenticatedApiRequest;
  budgetMs?: number;
} = {};

function isApiRequestError(error: unknown): error is ApiRequestError {
  return error instanceof Error && error.name === 'ApiRequestError';
}

function clientApiError(message: string, kind: ApiRequestError['kind']): ApiRequestError {
  const error = new Error(message) as ApiRequestError;
  error.name = 'ApiRequestError';
  Object.assign(error, { kind });
  return error;
}
export function resetJudgeClientForTests(now = Date.now()) {
  foregroundMs = 0; lastTick = now; active = true; disabledUntil = 0; tracking = false;
  pendingSubmissionKeys.clear();
}

export class CheckLookClientError extends Error {}

type JudgeClientReasonCode =
  | 'local_preflight_not_judged'
  | 'cached_disabled'
  | 'directive_disabled'
  | 'directive_unavailable'
  | 'auth_required'
  | 'consent_required'
  | 'http_error'
  | 'timeout'
  | 'invalid_response';

function logJudgeClientReason(
  reason_code: JudgeClientReasonCode,
  details: { condition?: CheckLookLocalPreflightReason; status?: number } = {},
) {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.info('[check-my-look]', { reason_code, ...details });
  }
}

export function checkLookErrorMessage(error: unknown, premium: boolean): string {
  if (error instanceof CheckLookClientError) return error.message;
  if (isApiRequestError(error)) {
    if (error.status === 429) return `Your ${premium ? 'Premium' : 'Free'} plan includes ${premium ? 30 : 5} look checks a day. Please try again tomorrow.`;
    if (error.kind === 'network') return 'You appear to be offline. Reconnect, then try again.';
    if (error.status === 403) return 'This look could not be checked just now. Please try again.';
  }
  return 'Your look could not be checked just now. Please try again.';
}

export async function requestCheckLook(
  request: CheckLookRequest,
  options: {
    premium: boolean;
    localPreflightReason?: CheckLookLocalPreflightReason;
    localCheck(): Promise<CheckLookResult>;
    /** Reuse this value when retrying the same submitted look. */
    idempotencyKey?: string;
  },
): Promise<CheckLookDisplayResult> {
  if (options.localPreflightReason) {
    logJudgeClientReason('local_preflight_not_judged', { condition: options.localPreflightReason });
    return options.localCheck();
  }
  if (judgeDisabledForSession()) {
    logJudgeClientReason('cached_disabled');
    return options.localCheck();
  }
  const signature = requestSignature(request);
  const idempotencyKey = options.idempotencyKey ??
    pendingSubmissionKeys.get(signature) ?? createCheckLookSubmissionKey();
  pendingSubmissionKeys.set(signature, idempotencyKey);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let response: z.infer<typeof responseSchema>;
  try {
    response = await Promise.race([
      (async () => {
        // Rebuild the envelope: never forward tier, profile, images or other caller data.
        const post = _testOverrides.post ?? (await import('./query-client')).authenticatedApiRequest;
        const res = await post('POST', '/api/check-my-look', {
          selection: request.selection, brief: request.brief,
          ...(request.garmentFacts ? { garmentFacts: request.garmentFacts } : {}),
          idempotencyKey,
        }, { timeoutMs: CHECK_LOOK_BUDGET_MS });
        return responseSchema.parse(await res.json());
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(clientApiError('Deadline', 'timeout')),
          _testOverrides.budgetMs ?? CHECK_LOOK_BUDGET_MS);
      }),
    ]);
  } catch (error) {
    if (isApiRequestError(error) && error.status === 401) {
      logJudgeClientReason('auth_required');
      clearPendingKey(signature, idempotencyKey);
      return options.localCheck();
    }
    if (isApiRequestError(error) &&
        error.status === 403 && error.code === 'ai_processing_consent_required') {
      logJudgeClientReason('consent_required');
      clearPendingKey(signature, idempotencyKey);
      return options.localCheck();
    }
    if (isApiRequestError(error) &&
        (error.kind === 'timeout' || error.kind === 'abort')) {
      logJudgeClientReason('timeout');
    } else if (error instanceof z.ZodError || error instanceof SyntaxError) {
      logJudgeClientReason('invalid_response');
    } else {
      logJudgeClientReason('http_error', {
        status: isApiRequestError(error) ? error.status ?? 0 : 0,
      });
    }
    if (isApiRequestError(error) && error.status !== undefined && error.status < 500) {
      clearPendingKey(signature, idempotencyKey);
    }
    throw error;
  } finally { if (timer) clearTimeout(timer); }

  if ('useLocalCheck' in response) {
    clearPendingKey(signature, idempotencyKey);
    if (response.reason === 'disabled') {
      disabledUntil = tick() + JUDGE_DISABLED_FOREGROUND_MS;
      logJudgeClientReason('directive_disabled');
    } else {
      logJudgeClientReason('directive_unavailable');
    }
    return options.localCheck();
  }
  if (response.verdict === "Can't judge") {
    if (options.premium && (!response.reason || response.reasonAccess !== 'premium' ||
        response.askWithheld !== undefined)) {
      logJudgeClientReason('invalid_response');
      throw new Error('Invalid Cant judge response');
    }
    if (!options.premium && (response.reason !== undefined || response.reasonAccess !== undefined ||
        (response.askWithheld !== undefined && response.askWithheld !== true))) {
      logJudgeClientReason('invalid_response');
      throw new Error('Invalid free Cant judge response');
    }
    clearPendingKey(signature, idempotencyKey);
    return options.premium
      ? {
          source: 'judge', tier: 'premium', verdict: "Can't judge",
          reasonAccess: 'premium', reason: response.reason!,
        }
      : {
          source: 'judge', tier: 'free', verdict: "Can't judge",
          ...(response.askWithheld ? { askWithheld: true as const } : {}),
        };
  }
  if (response.verdict === 'Ask' && !options.premium) {
    logJudgeClientReason('invalid_response');
    throw new Error('Invalid free verdict');
  }
  if (!options.premium) {
    // Older clients can reach the route without a submission key; those replies
    // intentionally carry only a verdict and do not spend the first-look reveal.
    const legacyKeylessVerdictOnly =
      response.reason === undefined && response.reasonAccess === undefined;
    if (response.verdict === 'Ask' || response.askWithheld !== undefined ||
        (response.reasonAccess === 'first-look' && (!response.reason || !response.reason.trim())) ||
        (response.reasonAccess === 'locked' && response.reason !== undefined) ||
        (response.reasonAccess !== 'first-look' && response.reasonAccess !== 'locked' &&
          !legacyKeylessVerdictOnly)) {
      logJudgeClientReason('invalid_response');
      throw new Error('Invalid free reason access');
    }
    clearPendingKey(signature, idempotencyKey);
    return {
      source: 'judge', tier: 'free', verdict: response.verdict,
      ...(response.reasonAccess ? { reasonAccess: response.reasonAccess } : {}),
      ...(response.reasonAccess === 'first-look' ? { reason: response.reason! } : {}),
      ...(response.request_id ? { feedbackRequestId: response.request_id } : {}),
    };
  }
  if (!response.reason || !response.reason.trim() || response.reasonAccess !== 'premium') {
    logJudgeClientReason('invalid_response');
    throw new Error('Premium verdict is missing its explanation');
  }
  if (response.verdict === 'Ask') {
    if (!response.question || !response.missing_fact) {
      logJudgeClientReason('invalid_response');
      throw new Error('Incomplete question');
    }
    clearPendingKey(signature, idempotencyKey);
    return {
      source: 'judge', tier: 'premium', verdict: 'Ask', reasonAccess: 'premium',
      reason: response.reason, question: response.question, missingFact: response.missing_fact,
    };
  }
  clearPendingKey(signature, idempotencyKey);
  return { source: 'judge', tier: 'premium', verdict: response.verdict,
    reasonAccess: 'premium', reason: response.reason, swapSuggestion: response.swapSuggestion ?? null,
    ...(response.request_id ? { feedbackRequestId: response.request_id } : {}) };
}

export const FEEDBACK_REASON_CHIPS = [
  ['too_strict', 'Too strict'],
  ['too_lenient', 'Too lenient'],
  ['wrong_piece_read', 'A piece was read incorrectly'],
  ['culture_or_occasion_wrong', 'Culture or occasion'],
  ['unclear_reason', 'Unclear reason'],
  ['other', 'Other'],
] as const;
export type FeedbackReason = typeof FEEDBACK_REASON_CHIPS[number][0];
/** Best effort only: no persisted offline queue and at most one quiet retry. */
export async function sendLookFeedback(requestId: string, thumbs: 'up' | 'down', reason: FeedbackReason | null) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const post = _testOverrides.post ?? (await import('./query-client')).authenticatedApiRequest;
      await post('POST', '/api/check-my-look/feedback', {
        request_id: requestId, thumbs, reason_chip: thumbs === 'down' ? reason : null,
      }, { timeoutMs: CHECK_LOOK_BUDGET_MS });
      return;
    } catch (error) {
      if (isApiRequestError(error) && error.status && error.status < 500) return;
    }
  }
}
