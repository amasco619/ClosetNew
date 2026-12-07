import { z } from 'zod';
import { ApiRequestError, authenticatedApiRequest } from './query-client';
import type { CheckLookLocalPreflightReason, CheckLookResult } from './checkLook';
import { CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_REASON } from './checkLook';
import type { CheckLookRequest } from './checkLookGuard';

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
  reasonAccess: 'premium';
} | {
  source: 'judge'; tier: 'premium'; verdict: 'Works' | 'Almost' | 'Rethink';
  reasonAccess: 'premium'; reason: string; swapSuggestion: { replacesId: string; replacementId: string } | null;
} | {
  source: 'judge'; tier: 'premium'; verdict: 'Ask';
  reasonAccess: 'premium'; reason: string; question: string; missingFact: JudgeMissingFact;
} | {
  source: 'judge'; tier: 'free'; verdict: 'Works' | 'Almost' | 'Rethink';
  reasonAccess: 'first-look'; reason: string;
} | {
  source: 'judge'; tier: 'free'; verdict: 'Works' | 'Almost' | 'Rethink';
  reasonAccess: 'locked';
}) & { feedbackRequestId?: string };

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
export function resetJudgeClientForTests(now = Date.now()) {
  foregroundMs = 0; lastTick = now; active = true; disabledUntil = 0; tracking = false;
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
  if (error instanceof ApiRequestError) {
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
  let timer: ReturnType<typeof setTimeout> | undefined;
  let response: z.infer<typeof responseSchema>;
  try {
    response = await Promise.race([
      (async () => {
        // Rebuild the envelope: never forward tier, profile, images or other caller data.
        const res = await (_testOverrides.post ?? authenticatedApiRequest)('POST', '/api/check-my-look', {
          selection: request.selection, brief: request.brief,
          ...(request.garmentFacts ? { garmentFacts: request.garmentFacts } : {}),
        }, { timeoutMs: CHECK_LOOK_BUDGET_MS });
        return responseSchema.parse(await res.json());
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ApiRequestError('Deadline', 'timeout')),
          _testOverrides.budgetMs ?? CHECK_LOOK_BUDGET_MS);
      }),
    ]);
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      logJudgeClientReason('auth_required');
      return options.localCheck();
    }
    if (error instanceof ApiRequestError &&
        error.status === 403 && error.code === 'ai_processing_consent_required') {
      logJudgeClientReason('consent_required');
      return options.localCheck();
    }
    if (error instanceof ApiRequestError &&
        (error.kind === 'timeout' || error.kind === 'abort')) {
      logJudgeClientReason('timeout');
    } else if (error instanceof z.ZodError || error instanceof SyntaxError) {
      logJudgeClientReason('invalid_response');
    } else {
      logJudgeClientReason('http_error', {
        status: error instanceof ApiRequestError ? error.status ?? 0 : 0,
      });
    }
    throw error;
  } finally { if (timer) clearTimeout(timer); }

  if ('useLocalCheck' in response) {
    if (response.reason === 'disabled') {
      disabledUntil = tick() + JUDGE_DISABLED_FOREGROUND_MS;
      logJudgeClientReason('directive_disabled');
    } else {
      logJudgeClientReason('directive_unavailable');
    }
    return options.localCheck();
  }
  if (response.verdict === "Can't judge") {
    if (options.premium && response.reason !== CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_REASON) {
      logJudgeClientReason('invalid_response');
      throw new Error('Invalid Cant judge response');
    }
    return options.premium
      ? { source: 'judge', tier: 'premium', verdict: "Can't judge", reason: response.reason! }
      : { source: 'judge', tier: 'free', verdict: "Can't judge" };
  }
  // Defence in depth: free UI objects never contain a reason, question or swap.
  if (!options.premium || response.reason === undefined) {
    if (response.verdict === 'Ask') {
      logJudgeClientReason('invalid_response');
      throw new Error('Invalid free verdict');
    }
    return { tier: 'free', verdict: response.verdict,
      ...(response.request_id ? { feedbackRequestId: response.request_id } : {}) };
  }
  if (response.verdict === 'Ask') {
    if (!response.question || !response.missing_fact) {
      logJudgeClientReason('invalid_response');
      throw new Error('Incomplete question');
    }
    return { source: 'judge', tier: 'premium', verdict: 'Ask',
      question: response.question, missingFact: response.missing_fact };
  }
  return { source: 'judge', tier: 'premium', verdict: response.verdict,
    reason: response.reason, swapSuggestion: response.swapSuggestion ?? null,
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
      await (_testOverrides.post ?? authenticatedApiRequest)('POST', '/api/check-my-look/feedback', {
        request_id: requestId, thumbs, reason_chip: thumbs === 'down' ? reason : null,
      }, { timeoutMs: CHECK_LOOK_BUDGET_MS });
      return;
    } catch (error) {
      if (error instanceof ApiRequestError && error.status && error.status < 500) return;
    }
  }
}
