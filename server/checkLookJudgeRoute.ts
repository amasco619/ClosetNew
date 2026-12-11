import type { Request, Response } from "express";
import { createHash } from "node:crypto";
import { supabaseAdmin } from "./supabase";
import { getUserEntitlement } from "./entitlements";
import { mapDbRowToWardrobeItem } from "../lib/wardrobeMapper";
import { mapDbRowToGarmentGroup } from "../lib/garmentGroupMapper";
import {
  CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_REASON, evaluateCheckLook, isValidCheckLookSelection,
} from "../lib/checkLook";
import type { WardrobeItem, GarmentGroup, Constraints } from "../constants/types";
import { callCheckLookJudge, judgeEnabled, judgeModel, CHECK_LOOK_PROMPT_HASH, missingFactsFromGuard,
  type JudgeAnswer, type MissingFact } from "./checkLookJudge";
import { floorJudgeAnswer, getCheckLookFloorRules } from "./checkLookFloor";
import { judgeRequestSchema, exportJudgeText, judgeGuard, profileJudgeConstraints, type JudgeRequest } from "./checkLookJudgeInput";
import { consumeJudgeQuota } from "./checkLookJudgeStore";
import {
  checkLookSubmissionStore, isEligibleCheckLookReveal, waitForCheckLookSubmission,
  type CheckLookSubmissionStore,
} from "./checkLookIdempotency";
import { judgeRolloutEnabled } from "./checkLookRollout";
import { recordVerdict } from "./checkLookFeedback";
import {
  CHECK_LOOK_DECISIVE_MISSING_ASK_ENABLED, DECISIVE_MISSING_ASK_REASON, decisiveMissingAsk,
} from "./checkLookDecisiveMissingAsk";
import {
  CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_ENABLED, printColoursCantJudgeConditions,
} from "./checkLookPrintColoursCantJudge";
import {
  CHECK_LOOK_REASON_TEMPLATES_ENABLED, templatedCheckLookReason,
} from "./checkLookReasonTemplates";
import { CHECK_LOOK_REASON_AUDIT_ENABLED, logCheckLookReasonAudit } from "./checkLookReasonAudit";

interface OwnedContext { items: WardrobeItem[]; groups: GarmentGroup[]; constraints: Partial<Constraints> }
export const _testOverrides: {
  enabled?: boolean;
  load?: (userId: string) => Promise<OwnedContext>;
  entitlement?: (userId: string) => Promise<{ isPremium: boolean }>;
  judge?: typeof callCheckLookJudge;
  quota?: typeof consumeJudgeQuota;
  lookupTimeoutMs?: number;
  cantJudgeEnabled?: boolean;
  decisiveMissingAskEnabled?: boolean;
  submissions?: CheckLookSubmissionStore;
  guard?: typeof judgeGuard;
  floor?: typeof floorJudgeAnswer;
  floorRules?: typeof getCheckLookFloorRules;
  exportText?: typeof exportJudgeText;
  receipt?: typeof recordVerdict;
  printColoursConditions?: typeof printColoursCantJudgeConditions;
  reasonAudit?: typeof logCheckLookReasonAudit;
} = {};

// No raw user data in cache keys; answers are transient and isolated by owner.
const cache = new Map<string, Map<string, {
  expires: number; answer: JudgeAnswer;
}>>();
const servedVersions = new Map<string, string>();
const CACHE_TTL_MS = 60_000;
export function clearJudgeCache(userId?: string): void {
  if (userId) cache.delete(userId);
  else { cache.clear(); servedVersions.clear(); }
}
export function canonicalHash(value: unknown): string {
  function canonical(v: unknown): unknown {
    if (Array.isArray(v)) return v.map(canonical);
    if (v && typeof v === "object") return Object.fromEntries(
      Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([key, val]) => [key, canonical(val)]),
    );
    return v;
  }
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}

async function loadOwnedContext(userId: string): Promise<OwnedContext> {
  if (process.env.NODE_ENV === "test") {
    if (!_testOverrides.load) throw new Error("Live judge wardrobe access blocked under NODE_ENV=test");
    return _testOverrides.load(userId);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4_000);
  try {
    const items: WardrobeItem[] = [];
    // The mapper sees no photo fields. Pagination avoids silently losing a selected
    // garment or a confirmed set member in a large wardrobe.
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabaseAdmin.from("wardrobe_items")
        .select("id,garment_type,sub_type,color_family,occasion,fabric,fit,pattern,pattern_scale,recommendation_semantics,created_at")
        .eq("user_id", userId).order("id").range(offset, offset + 999).abortSignal(controller.signal);
      if (error || !data) throw new Error("Wardrobe unavailable");
      items.push(...data.map(mapDbRowToWardrobeItem));
      if (data.length < 1000) break;
    }
    const groups: GarmentGroup[] = [];
    for (let offset = 0; ; offset += 1000) {
      const groupResult = await supabaseAdmin.from("garment_groups")
        .select("id,user_id,relationship_type,confirmation_status,garment_group_members(user_id,group_id,garment_id)")
        .eq("user_id", userId).order("id").range(offset, offset + 999).abortSignal(controller.signal);
      if (groupResult.error || !groupResult.data) throw new Error("Membership unavailable");
      groups.push(...groupResult.data.map(mapDbRowToGarmentGroup));
      if (groupResult.data.length < 1000) break;
    }
    const profileResult = await supabaseAdmin.from("user_profiles").select("constraints")
      .eq("id", userId).abortSignal(controller.signal).single();
    if (profileResult.error || !profileResult.data) {
      throw new Error("Membership or profile unavailable");
    }
    if (groups.some(group => group.userId !== userId || group.members.some(member => member.userId !== userId))) {
      throw new Error("Membership unavailable");
    }
    return { items, groups, constraints: profileJudgeConstraints(profileResult.data.constraints) };
  } finally { clearTimeout(timer); }
}

const questions: Record<MissingFact, string> = {
  denomination: "Which church denomination is this for?",
  assigned_set: "Has a particular set been assigned for this occasion?",
  announced_colours: "Has the family announced any colours?",
  hem_position: "Does the hem sit above or below your knee?",
  sleeve_lining: "Are the sleeves lined or sheer?",
  sleeve_length: "How long are the sleeves on this piece?",
  back_strap_coverage: "Is the back or strap exposed on this piece?",
  print_colours: "Which colours can you see in the print?",
};

function safeSwap(context: OwnedContext, request: JudgeRequest, userId: string) {
  const local = evaluateCheckLook(context.items, request.selection, {
    premium: true, groups: context.groups, ownerId: userId,
  });
  if (!("swaps" in local)) return null;
  for (const swap of local.swaps) {
    const selection = { ...request.selection, itemIds: request.selection.itemIds.map(id =>
      id === swap.replacesId ? swap.replacement.id : id) };
    // A local suggestion must also respect the server-loaded constraints/brief.
    const guard = judgeGuard({ ...request, selection }, context.items, context.groups, context.constraints);
    if (guard.pass) return { replacesId: swap.replacesId, replacementId: swap.replacement.id };
  }
  return null;
}

export async function checkLookJudgeRoute(req: Request, res: Response): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  const userId = (req as Request & { authenticatedUser?: { id: string } }).authenticatedUser?.id;
  if (!userId) { res.status(401).json({ error: "authentication_required" }); return; }
  const rawBody = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body as Record<string, unknown> : {};
  const hasIdempotencyKey = Object.prototype.hasOwnProperty.call(rawBody, "idempotencyKey");
  if (hasIdempotencyKey && typeof rawBody.idempotencyKey !== "string") {
    res.status(400).json({ error: "invalid_check_look_idempotency_key" }); return;
  }
  const idempotencyKey = typeof rawBody.idempotencyKey === "string" ? rawBody.idempotencyKey : undefined;
  const enabled = process.env.NODE_ENV === "test" && _testOverrides.enabled !== undefined
    ? _testOverrides.enabled : judgeRolloutEnabled(userId, judgeEnabled(), process.env.JUDGE_ROLLOUT_PERCENT);
  if (!idempotencyKey && !enabled) { res.json({ useLocalCheck: true, reason: "disabled" }); return; }
  const requestBody = { ...rawBody };
  delete requestBody.idempotencyKey;
  const parsed = judgeRequestSchema.safeParse(requestBody);
  if (!parsed.success) { res.status(400).json({ error: "invalid_check_look_request" }); return; }
  const request = parsed.data;
  if (idempotencyKey !== undefined &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    res.status(400).json({ error: "invalid_check_look_idempotency_key" }); return;
  }
  const submissionKey = idempotencyKey ?? "";
  const requestHash = canonicalHash(request);
  const submissions = process.env.NODE_ENV === "test" && _testOverrides.submissions
    ? _testOverrides.submissions : checkLookSubmissionStore;
  const sendStored = (stored: { status: number; body: Record<string, unknown> }) => {
    res.status(stored.status).json(stored.body);
  };
  const answerDuplicate = async (state: Awaited<ReturnType<typeof submissions.lookup>>): Promise<boolean> => {
    if (state.state === "conflict") {
      res.status(409).json({ error: "check_look_idempotency_key_reused" });
      return true;
    }
    if (state.state === "complete") {
      sendStored(state.response);
      return true;
    }
    if (state.state === "pending") {
      try {
        const settled = await waitForCheckLookSubmission(submissions, userId, submissionKey, requestHash);
        if (settled.state === "complete") sendStored(settled.response);
        else if (settled.state === "conflict") res.status(409).json({ error: "check_look_idempotency_key_reused" });
        else if (settled.state === "missing") return false;
        else {
          res.status(503).json({ error: "check_look_submission_pending", retryable: true });
        }
      } catch {
        res.status(503).json({ error: "check_look_idempotency_unavailable", retry: true });
      }
      return true;
    }
    return false;
  };
  if (submissionKey) {
    try {
      const existing = await submissions.lookup(userId, submissionKey, requestHash);
      if (await answerDuplicate(existing)) return;
    } catch {
      res.status(503).json({ error: "check_look_idempotency_unavailable", retry: true });
      return;
    }
  }
  if (!enabled) { res.json({ useLocalCheck: true, reason: "disabled" }); return; }
  let context: OwnedContext;
  let premium: boolean;
  let lookupTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (process.env.NODE_ENV === "test" && !_testOverrides.entitlement) throw new Error("Missing entitlement fixture");
    const lookup = async () => {
      const entitlement = process.env.NODE_ENV === "test" && _testOverrides.entitlement
        ? await _testOverrides.entitlement(userId) : await getUserEntitlement(userId);
      return { entitlement, context: await loadOwnedContext(userId) };
    };
    const loaded = await Promise.race([
      lookup(),
      new Promise<never>((_resolve, reject) => {
        lookupTimer = setTimeout(() => reject(new Error("Judge details timed out")),
          process.env.NODE_ENV === "test" ? _testOverrides.lookupTimeoutMs ?? 4_000 : 4_000);
      }),
    ]);
    const entitlement = loaded.entitlement;
    premium = entitlement.isPremium;
    context = loaded.context;
  } catch {
    res.status(503).json({ error: "check_look_details_unavailable", retry: true }); return;
  } finally { if (lookupTimer) clearTimeout(lookupTimer); }
  if (!request.selection.itemIds.every(id => context.items.some(item => item.id === id))) {
    res.status(404).json({ error: "selected_items_unavailable" }); return;
  }
  if (!isValidCheckLookSelection(context.items, request.selection.itemIds)) {
    res.status(400).json({ error: "invalid_check_look_selection" }); return;
  }
  // A failed or incomplete membership lookup must never be bypassed with local scoring.
  const assigned = "asoEbiGroupId" in request.brief ? request.brief.asoEbiGroupId
    : "assignedGroupId" in request.brief ? request.brief.assignedGroupId : undefined;
  if (assigned && assigned !== "none" && assigned !== "not-sure") {
    const group = context.groups.find(group => group.id === assigned &&
      group.confirmationStatus === "user_confirmed" && group.relationshipType === "coordinated_set");
    if (!group || !group.members.length || group.members.some(member => !context.items.some(item => item.id === member.garmentId))) {
      res.status(503).json({ error: "check_look_membership_unavailable", retry: true }); return;
    }
  }
  const guardFn = process.env.NODE_ENV === "test" && _testOverrides.guard ? _testOverrides.guard : judgeGuard;
  const floorFn = process.env.NODE_ENV === "test" && _testOverrides.floor ? _testOverrides.floor : floorJudgeAnswer;
  const floorRulesFn = process.env.NODE_ENV === "test" && _testOverrides.floorRules
    ? _testOverrides.floorRules : getCheckLookFloorRules;
  const exportTextFn = process.env.NODE_ENV === "test" && _testOverrides.exportText
    ? _testOverrides.exportText : exportJudgeText;
  const receiptFn = process.env.NODE_ENV === "test" && _testOverrides.receipt
    ? _testOverrides.receipt : recordVerdict;
  const guard = guardFn(request, context.items, context.groups, context.constraints);
  const floorFacts = { request, items: context.items, guard, constraints: context.constraints };
  console.info(JSON.stringify({ event: "check_look_floor", firedRules: floorRulesFn(floorFacts) }));
  if (submissionKey) {
    let claimed: Awaited<ReturnType<typeof submissions.claim>>;
    try {
      claimed = await submissions.claim(userId, submissionKey, requestHash);
      if (claimed.state !== "claimed" && await answerDuplicate(claimed)) return;
      if (claimed.state !== "claimed") {
        claimed = await submissions.claim(userId, submissionKey, requestHash);
        if (claimed.state !== "claimed" && await answerDuplicate(claimed)) return;
      }
      if (claimed.state !== "claimed") {
        res.status(503).json({ error: "check_look_idempotency_unavailable", retry: true });
        return;
      }
    } catch {
      res.status(503).json({ error: "check_look_idempotency_unavailable", retry: true });
      return;
    }
  }
  const finalizeResponse = async (
    body: Record<string, unknown>, status = 200, revealEligible = false,
  ): Promise<void> => {
    if (!submissionKey) {
      res.status(status).json(body);
      return;
    }
    try {
      const stored = await submissions.finalize(
        userId, submissionKey, requestHash, { status, body }, premium, revealEligible,
      );
      sendStored(stored);
    } catch {
      res.status(503).json({ error: "check_look_result_unavailable", retry: true });
    }
  };
  const cantJudgeEnabled = process.env.NODE_ENV === "test" && _testOverrides.cantJudgeEnabled !== undefined
    ? _testOverrides.cantJudgeEnabled : CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_ENABLED;
  if (cantJudgeEnabled) {
    const conditionsFn = process.env.NODE_ENV === "test" && _testOverrides.printColoursConditions
      ? _testOverrides.printColoursConditions : printColoursCantJudgeConditions;
    const conditions = conditionsFn(request, context.items, context.groups);
    if (conditions.length) {
      console.info(JSON.stringify({
        event: "check_look_print_colours_cant_judge",
        switch_enabled: cantJudgeEnabled,
        conditions,
      }));
      await finalizeResponse(premium
        ? {
            verdict: "Can't judge",
            reason: CHECK_LOOK_REASON_TEMPLATES_ENABLED
              ? templatedCheckLookReason(
                  "R37", request.brief,
                  context.items.filter(item => request.selection.itemIds.includes(item.id)),
                )
              : CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_REASON,
            ...(submissionKey ? { reasonAccess: "premium" } : {}),
          }
        : { verdict: "Can't judge" });
      return;
    }
  }
  const missingFacts = missingFactsFromGuard(guard.missing);
  const text = exportTextFn(request, context.items, context.groups, context.constraints, guard);
  try {
    const consume = process.env.NODE_ENV === "test" && _testOverrides.quota ? _testOverrides.quota : consumeJudgeQuota;
    if (!(await consume(userId, premium)).allowed) {
      await finalizeResponse({ error: "check_look_daily_limit" }, 429); return;
    }
  } catch {
    if (submissionKey) await submissions.release(userId, submissionKey, requestHash).catch(() => {});
    res.status(503).json({ error: "check_look_quota_unavailable" }); return;
  }
  try {
    const model = judgeModel();
    const keyFor = (modelVersion: string | null) => canonicalHash({
      text, itemIds: [...request.selection.itemIds].sort(), guard, model, modelVersion, promptHash: CHECK_LOOK_PROMPT_HASH,
    });
    const owned = cache.get(userId);
    const cached = owned?.get(keyFor(servedVersions.get(model) ?? null));
    let answer: JudgeAnswer;
    if (cached && cached.expires > Date.now()) {
      answer = cached.answer;
    }
    else {
      const judge = process.env.NODE_ENV === "test" && _testOverrides.judge ? _testOverrides.judge : callCheckLookJudge;
      answer = await judge(text, { model, missingFacts, context: request.brief.context });
      if (answer.result.verdict === "Ask" &&
          (!answer.result.missing_fact || !missingFacts.includes(answer.result.missing_fact))) {
        throw new Error("Unsupported judge question");
      }
      servedVersions.set(model, answer.modelVersion);
    }
    const reasonAudit = process.env.NODE_ENV === "test" && _testOverrides.reasonAudit
      ? _testOverrides.reasonAudit : logCheckLookReasonAudit;
    reasonAudit(
      answer.result.reason,
      context.items.filter(item => request.selection.itemIds.includes(item.id)),
      request.brief,
      process.env.NODE_ENV === "test" && _testOverrides.reasonAudit
        ? true : CHECK_LOOK_REASON_AUDIT_ENABLED,
    );
    // Cache the original response, then apply today's floor on every delivery.
    const modelVerdict = answer.result.verdict;
    if (!cached || cached.expires <= Date.now()) {
      if (cache.size >= 1000) cache.delete(cache.keys().next().value!);
      const entries = owned ?? new Map();
      for (const [key, entry] of entries) if (entry.expires <= Date.now()) entries.delete(key);
      if (entries.size >= 20) entries.delete(entries.keys().next().value!);
      entries.set(keyFor(answer.modelVersion), {
        answer, expires: Date.now() + CACHE_TTL_MS,
      });
      cache.set(userId, entries);
    }
    const floor = floorFn(answer, floorFacts);
    answer = floor.answer;
    const selectedItemsForRequest = context.items.filter(item =>
      request.selection.itemIds.includes(item.id),
    );
    const decisive = decisiveMissingAsk(answer.result.verdict, request.brief, guard.missing,
      process.env.NODE_ENV === "test" && _testOverrides.decisiveMissingAskEnabled !== undefined
        ? _testOverrides.decisiveMissingAskEnabled : CHECK_LOOK_DECISIVE_MISSING_ASK_ENABLED,
      selectedItemsForRequest);
    if (decisive) {
      const reasonTemplate = decisive.label === "announced funeral colours"
        ? "R40-FUNERAL-COLOURS"
        : decisive.label === "assigned funeral set" ? "R40-FUNERAL-ASSIGNED-SET" : "R40-ASO-EBI";
      answer = { ...answer, result: {
        verdict: "Ask",
        reason: CHECK_LOOK_REASON_TEMPLATES_ENABLED
          ? templatedCheckLookReason(reasonTemplate, request.brief, selectedItemsForRequest)
          : DECISIVE_MISSING_ASK_REASON,
        missing_fact: decisive.missingFact,
      } };
      console.info(JSON.stringify({
        event: "check_look_decisive_missing_ask", label: decisive.label, context: request.brief.context,
      }));
    }
    const requestId = await receiptFn({
      user_id: userId, model_verdict: modelVerdict, final_verdict: answer.result.verdict,
      floor_rules: floor.firedRules, payload_text: text, model_served: answer.modelVersion || null,
      prompt_hash: CHECK_LOOK_PROMPT_HASH,
    });
    const feedback = requestId && answer.result.verdict !== "Ask" ? { request_id: requestId } : {};
    if (!premium) {
      if (answer.result.verdict === "Ask") {
        await finalizeResponse({
          verdict: "Can't judge", ...(submissionKey ? { askWithheld: true } : {}),
        });
        return;
      }
      await finalizeResponse({
        verdict: answer.result.verdict,
        ...(submissionKey ? { reason: answer.result.reason } : {}),
        ...feedback,
      }, 200, submissionKey.length > 0 &&
        isEligibleCheckLookReveal(answer.result.verdict, answer.result.reason));
      return;
    }
    await finalizeResponse({
      verdict: answer.result.verdict, reason: answer.result.reason,
      ...(submissionKey ? { reasonAccess: "premium" } : {}),
      swapSuggestion: floor.floored || decisive ? null : safeSwap(context, request, userId),
      ...feedback,
      ...(answer.result.verdict === "Ask" && answer.result.missing_fact
        ? { question: questions[answer.result.missing_fact], missing_fact: answer.result.missing_fact } : {}),
    });
  } catch {
    // The existing client-local evaluator remains the fallback, not a fabricated model verdict.
    await finalizeResponse({ useLocalCheck: true, reason: "unavailable" });
  }
}
