import type { SupabaseClient } from "@supabase/supabase-js";

export type StoredCheckLookResponse = { status: number; body: Record<string, unknown> };
export type CheckLookSubmissionState =
  | { state: "missing" | "pending" | "claimed" | "conflict" }
  | { state: "complete"; response: StoredCheckLookResponse };

export interface CheckLookSubmissionStore {
  lookup(userId: string, key: string, requestHash: string): Promise<CheckLookSubmissionState>;
  claim(userId: string, key: string, requestHash: string): Promise<CheckLookSubmissionState>;
  release(userId: string, key: string, requestHash: string): Promise<void>;
  finalize(
    userId: string, key: string, requestHash: string, response: StoredCheckLookResponse,
    premium: boolean, revealEligible: boolean,
  ): Promise<StoredCheckLookResponse>;
}

export function isEligibleCheckLookReveal(verdict: string, reason: string | null | undefined): boolean {
  return (verdict === "Works" || verdict === "Almost" || verdict === "Rethink") &&
    typeof reason === "string" && reason.trim().length > 0;
}

type Client = Pick<SupabaseClient, "rpc">;
export const _testOverrides: { client?: Client; timeoutMs?: number; waitMs?: number; pollMs?: number } = {};

async function client(): Promise<Client> {
  if (process.env.NODE_ENV === "test") {
    if (!_testOverrides.client) throw new Error("Live Check My Look idempotency access blocked in tests");
    return _testOverrides.client;
  }
  return (await import("./supabase")).supabaseAdmin;
}

async function rpc(name: string, args: Record<string, unknown>) {
  const db = await client();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const operation = db.rpc(name, args);
    const request = typeof operation.abortSignal === "function"
      ? operation.abortSignal(controller.signal) : operation;
    return await Promise.race([
      Promise.resolve(request),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("Check My Look idempotency store unavailable"));
        }, process.env.NODE_ENV === "test" ? _testOverrides.timeoutMs ?? 1500 : 1500);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function rowFrom(result: { data: unknown; error: unknown }) {
  if (result.error) throw new Error("Check My Look idempotency store unavailable");
  return Array.isArray(result.data) ? result.data[0] as Record<string, unknown> | undefined
    : result.data as Record<string, unknown> | null;
}

function parseState(row?: Record<string, unknown> | null): CheckLookSubmissionState {
  if (!row) return { state: "missing" };
  const state = row.submission_state;
  if (state === "claimed" || state === "pending" || state === "conflict") return { state };
  if (state === "complete" && Number.isInteger(row.response_status) &&
      row.response_body && typeof row.response_body === "object" && !Array.isArray(row.response_body)) {
    return {
      state: "complete",
      response: { status: Number(row.response_status), body: row.response_body as Record<string, unknown> },
    };
  }
  throw new Error("Invalid Check My Look idempotency response");
}

async function lookup(userId: string, key: string, requestHash: string): Promise<CheckLookSubmissionState> {
  const result = await rpc("check_look_submission_lookup", {
    p_user_id: userId, p_idempotency_key: key, p_request_hash: requestHash,
  });
  return parseState(rowFrom(result));
}

async function claim(userId: string, key: string, requestHash: string): Promise<CheckLookSubmissionState> {
  const result = await rpc("check_look_submission_claim", {
    p_user_id: userId, p_idempotency_key: key, p_request_hash: requestHash,
  });
  return parseState(rowFrom(result));
}

async function release(userId: string, key: string, requestHash: string): Promise<void> {
  const result = await rpc("check_look_submission_release", {
    p_user_id: userId, p_idempotency_key: key, p_request_hash: requestHash,
  });
  if (result.error) throw new Error("Check My Look idempotency store unavailable");
}

async function finalize(
  userId: string, key: string, requestHash: string, response: StoredCheckLookResponse,
  premium: boolean, revealEligible: boolean,
): Promise<StoredCheckLookResponse> {
  const result = await rpc("check_look_submission_finalize", {
    p_user_id: userId,
    p_idempotency_key: key,
    p_request_hash: requestHash,
    p_response_status: response.status,
    p_response_body: response.body,
    p_is_premium: premium,
    p_reveal_eligible: revealEligible,
  });
  const state = parseState(rowFrom(result));
  if (state.state !== "complete") throw new Error("Check My Look submission was not finalised");
  return state.response;
}

export const checkLookSubmissionStore: CheckLookSubmissionStore = { lookup, claim, release, finalize };

export async function waitForCheckLookSubmission(
  store: CheckLookSubmissionStore, userId: string, key: string, requestHash: string,
): Promise<CheckLookSubmissionState> {
  const waitMs = process.env.NODE_ENV === "test" ? _testOverrides.waitMs ?? 1000 : 5000;
  const pollMs = process.env.NODE_ENV === "test" ? _testOverrides.pollMs ?? 10 : 100;
  const deadline = Date.now() + waitMs;
  let state: CheckLookSubmissionState;
  do {
    state = await store.lookup(userId, key, requestHash);
    if (state.state !== "pending") return state;
    await new Promise(resolve => setTimeout(resolve, pollMs));
  } while (Date.now() < deadline);
  return state;
}
