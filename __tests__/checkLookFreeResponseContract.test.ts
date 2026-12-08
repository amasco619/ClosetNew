import assert from 'node:assert/strict';
import { CHECK_LOOK_UNAVAILABLE_COPY } from '../lib/checkLook';
import { _testOverrides as clientOverrides, requestCheckLook, resetJudgeClientForTests } from '../lib/checkLookClient';
import type { CheckLookRequest } from '../lib/checkLookGuard';
import { checkLookJudgeRoute, clearJudgeCache, _testOverrides as routeOverrides } from '../server/checkLookJudgeRoute';
import type { CheckLookSubmissionState, CheckLookSubmissionStore, StoredCheckLookResponse } from '../server/checkLookIdempotency';
import { judgeRequestSchema } from '../server/checkLookJudgeInput';
import type { JudgeAnswer } from '../server/checkLookJudge';

const ITEM_IDS = [
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002',
];
const FEEDBACK_ID = '12345678-1234-4123-8123-123456789abc';
const RESULT = {
  source: 'judge', tier: 'free',
} as const;
type RequestOverrides = {
  idempotencyKey?: string;
  ownerId?: string;
  brief?: Record<string, unknown>;
  missing?: string[];
  answer?: JudgeAnswer;
  judgeFailure?: boolean;
  cantJudge?: boolean;
  decisiveAsk?: boolean;
  floorToAlmost?: boolean;
  store?: CheckLookSubmissionStore;
  judgeCalls?: { count: number };
};

function requestFor(brief: Record<string, unknown> = { context: 'casual' }): CheckLookRequest {
  return {
    selection: { itemIds: ITEM_IDS, occasion: 'casual' },
    brief,
  } as CheckLookRequest;
}

function makeSubmissionStore() {
  const records = new Map<string, {
    hash: string; state: 'pending' | 'complete'; response?: StoredCheckLookResponse;
  }>();
  const revealedOwners = new Set<string>();
  const store: CheckLookSubmissionStore = {
    async lookup(userId, key, hash): Promise<CheckLookSubmissionState> {
      const record = records.get(`${userId}:${key}`);
      if (!record) return { state: 'missing' };
      if (record.hash !== hash) return { state: 'conflict' };
      if (record.state === 'complete') return { state: 'complete', response: record.response! };
      return { state: 'pending' };
    },
    async claim(userId, key, hash): Promise<CheckLookSubmissionState> {
      const index = `${userId}:${key}`;
      const record = records.get(index);
      if (record) {
        if (record.hash !== hash) return { state: 'conflict' };
        return record.state === 'complete'
          ? { state: 'complete', response: record.response! }
          : { state: 'pending' };
      }
      records.set(index, { hash, state: 'pending' });
      return { state: 'claimed' };
    },
    async release(userId, key) { records.delete(`${userId}:${key}`); },
    async finalize(userId, key, hash, response, premium, revealEligible) {
      const index = `${userId}:${key}`;
      const record = records.get(index);
      if (!record || record.hash !== hash) throw new Error('Missing claimed submission');
      if (record.state === 'complete') return record.response!;
      let body = { ...response.body };
      const hasReason = typeof body.reason === 'string' && body.reason.trim().length > 0;
      if (premium) {
        delete body.reasonAccess;
        delete body.askWithheld;
        if (hasReason) body.reasonAccess = 'premium';
      } else if (revealEligible && hasReason &&
          ['Works', 'Almost', 'Rethink'].includes(String(body.verdict)) && response.status === 200) {
        if (!revealedOwners.has(userId)) {
          revealedOwners.add(userId);
          delete body.reasonAccess;
          delete body.askWithheld;
          body.reasonAccess = 'first-look';
        } else {
          for (const field of ['reason', 'reasonAccess', 'askWithheld', 'question', 'missing_fact', 'swapSuggestion']) {
            delete body[field];
          }
          body.reasonAccess = 'locked';
        }
      } else if (body.useLocalCheck === true) {
        for (const field of ['reasonAccess', 'askWithheld', 'question', 'missing_fact', 'swapSuggestion']) {
          delete body[field];
        }
      } else {
        for (const field of ['reason', 'reasonAccess', 'question', 'missing_fact', 'swapSuggestion']) {
          delete body[field];
        }
        if (body.verdict !== "Can't judge" || body.askWithheld !== true) delete body.askWithheld;
      }
      const stored = { status: response.status, body };
      records.set(index, { hash, state: 'complete', response: stored });
      return stored;
    },
  };
  return Object.assign(store, {
    markRevealUsed(userId: string) { revealedOwners.add(userId); },
  });
}

const ownedItems = ITEM_IDS.map((id, index) => ({
  id,
  category: index === 0 ? 'top' : 'bottom',
  subType: index === 0 ? 'blouse' : 'trousers',
  colorFamily: 'navy',
  photoUri: '',
  occasionTags: [],
  seasonTags: [],
  createdAt: '',
  fabric: 'cotton',
  fit: 'regular',
  pattern: 'solid',
  patternScale: 'small',
})) as any[];

function configureRoute(options: RequestOverrides = {}) {
  for (const key of Object.keys(routeOverrides) as Array<keyof typeof routeOverrides>) {
    delete routeOverrides[key];
  }
  routeOverrides.enabled = true;
  routeOverrides.load = async () => ({ items: ownedItems, groups: [], constraints: {} }) as any;
  routeOverrides.entitlement = async () => ({ isPremium: false });
  routeOverrides.submissions = options.store ?? makeSubmissionStore();
  routeOverrides.guard = (() => ({
    pass: true,
    failures: [],
    missing: options.missing ?? [],
  })) as any;
  routeOverrides.exportText = (() => 'contract-audit-text') as any;
  routeOverrides.quota = async () => ({ allowed: true }) as any;
  routeOverrides.receipt = async () => FEEDBACK_ID;
  routeOverrides.judge = async () => {
    if (options.judgeCalls) options.judgeCalls.count += 1;
    if (options.judgeFailure) throw new Error('Mocked judge failure');
    return options.answer ?? {
      result: { verdict: 'Works', reason: 'A balanced look.', missing_fact: null },
      modelVersion: 'contract-test-model',
      promptHash: 'contract-test-prompt',
    };
  };
  if (options.cantJudge) {
    routeOverrides.cantJudgeEnabled = true;
    routeOverrides.printColoursConditions = (() => ['strict_print_with_non_neutral_plain_piece']) as any;
  }
  if (options.decisiveAsk) routeOverrides.decisiveMissingAskEnabled = true;
  if (options.floorToAlmost) {
    routeOverrides.floor = ((answer: JudgeAnswer) => ({
      answer: {
        ...answer,
        result: { verdict: 'Almost', reason: 'A fixed floor explanation.', missing_fact: null },
      },
      firedRules: ['R6'],
      floored: true,
    })) as any;
  }
}

async function callRoute(options: RequestOverrides = {}) {
  configureRoute(options);
  const body = {
    ...requestFor(options.brief ?? { context: 'casual' }),
    ...(options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}),
  };
  assert.equal(judgeRequestSchema.safeParse({
    selection: body.selection, brief: body.brief,
  }).success, true, 'audit request must match the production route schema');
  const req = {
    body,
    authenticatedUser: { id: options.ownerId ?? '00000000-0000-4000-8000-000000000099' },
  } as any;
  const res = {
    statusCode: 200,
    body: undefined as Record<string, unknown> | undefined,
    setHeader() {},
    status(status: number) { this.statusCode = status; return this; },
    json(response: Record<string, unknown>) { this.body = response; return this; },
  };
  await checkLookJudgeRoute(req, res as any);
  assert.equal(res.statusCode, 200, `route status for ${JSON.stringify(body)}`);
  assert.ok(res.body);
  return { request: requestFor(options.brief ?? { context: 'casual' }), body: res.body };
}

async function sendToClient(
  request: CheckLookRequest,
  body: Record<string, unknown>,
  localResult = { tier: 'free', verdict: 'Works' } as any,
) {
  resetJudgeClientForTests();
  clientOverrides.post = async () => new Response(JSON.stringify(body), { status: 200 });
  return requestCheckLook(request, {
    premium: false,
    localCheck: async () => localResult,
  });
}

async function main() {
  const priorNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  const rows: Array<{ path: string; body: Record<string, unknown>; result: string }> = [];
  const record = async (
    path: string,
    request: CheckLookRequest,
    body: Record<string, unknown>,
    localResult?: any,
  ) => {
    const result = await sendToClient(request, body, localResult);
    const source = 'source' in result ? result.source : 'local';
    rows.push({ path, body, result: `${source}:${result.tier}:${result.verdict}` });
    return result;
  };
  try {
    clearJudgeCache();
    const sharedStore = makeSubmissionStore();
    const cacheJudgeCalls = { count: 0 };
    const firstKey = '00000000-0000-4000-8000-000000000010';
    const first = await callRoute({
      idempotencyKey: firstKey, store: sharedStore, judgeCalls: cacheJudgeCalls,
    });
    assert.equal(first.body.reasonAccess, 'first-look');
    await record('first-look', first.request, first.body);

    const replay = await callRoute({
      idempotencyKey: firstKey, store: sharedStore, judgeCalls: cacheJudgeCalls,
    });
    assert.deepEqual(replay.body, first.body, 'same-key replay returns the stored response body');
    await record('same-key replay', replay.request, replay.body);

    const cacheHit = await callRoute({
      idempotencyKey: '00000000-0000-4000-8000-000000000011',
      store: sharedStore,
      judgeCalls: cacheJudgeCalls,
    });
    assert.equal(cacheHit.body.reasonAccess, 'locked');
    assert.equal(cacheHit.body.reason, undefined);
    assert.equal(cacheJudgeCalls.count, 1, 'cache hit does not call the model again');
    await record('60-second owner cache hit', cacheHit.request, cacheHit.body);

    const lockedOwner = '00000000-0000-4000-8000-000000000108';
    const lockedStore = makeSubmissionStore();
    lockedStore.markRevealUsed(lockedOwner);
    const locked = await callRoute({
      ownerId: lockedOwner,
      idempotencyKey: '00000000-0000-4000-8000-000000000018',
      store: lockedStore,
      brief: { context: 'date' },
    });
    assert.deepEqual(locked.body, {
      verdict: 'Works', request_id: FEEDBACK_ID, reasonAccess: 'locked',
    });
    await record('locked result after reveal used', locked.request, locked.body);

    const floored = await callRoute({
      ownerId: '00000000-0000-4000-8000-000000000101',
      idempotencyKey: '00000000-0000-4000-8000-000000000012',
      floorToAlmost: true,
    });
    assert.equal(floored.body.verdict, 'Almost');
    assert.equal(floored.body.reasonAccess, 'first-look');
    await record('floored Works', floored.request, floored.body);

    const r37 = await callRoute({
      ownerId: '00000000-0000-4000-8000-000000000102',
      idempotencyKey: '00000000-0000-4000-8000-000000000013',
      cantJudge: true,
    });
    assert.deepEqual(r37.body, { verdict: "Can't judge" });
    await record('R-37 print-colour Cant judge', r37.request, r37.body);

    const r40Request = requestFor({
      context: 'funeral', assignedGroupId: 'not-sure', announcedColours: { kind: 'not-sure' },
    });
    const r40 = await callRoute({
      ownerId: '00000000-0000-4000-8000-000000000103',
      idempotencyKey: '00000000-0000-4000-8000-000000000014',
      brief: r40Request.brief as Record<string, unknown>,
      missing: ['assigned funeral set'],
      decisiveAsk: true,
    });
    assert.deepEqual(r40.body, { verdict: "Can't judge", askWithheld: true });
    await record('R-40 decisive Ask to Free', r40.request, r40.body);

    const n9Request = requestFor({ context: 'church', denomination: 'not-sure' });
    const n9 = await callRoute({
      ownerId: '00000000-0000-4000-8000-000000000104',
      idempotencyKey: '00000000-0000-4000-8000-000000000015',
      brief: n9Request.brief as Record<string, unknown>,
      missing: ['church denomination'],
    });
    assert.deepEqual(n9.body, { verdict: "Can't judge", askWithheld: true });
    await record('N9 floor Ask to Free', n9.request, n9.body);

    const modelAskRequest = requestFor();
    const modelAsk = await callRoute({
      ownerId: '00000000-0000-4000-8000-000000000105',
      idempotencyKey: '00000000-0000-4000-8000-000000000016',
      missing: ['print colours for the selected print'],
      answer: {
        result: { verdict: 'Ask', reason: 'A detail is missing.', missing_fact: 'print_colours' },
        modelVersion: 'contract-test-model',
        promptHash: 'contract-test-prompt',
      },
    });
    assert.deepEqual(modelAsk.body, { verdict: "Can't judge", askWithheld: true });
    await record('model Ask projected to Free', modelAskRequest, modelAsk.body);

    const localRequest = requestFor();
    const localResult = {
      tier: 'free', verdict: 'Not judged', message: CHECK_LOOK_UNAVAILABLE_COPY,
    };
    const local = await callRoute({
      ownerId: '00000000-0000-4000-8000-000000000106',
      idempotencyKey: '00000000-0000-4000-8000-000000000017',
      judgeFailure: true,
    });
    assert.deepEqual(local.body, { useLocalCheck: true, reason: 'unavailable' });
    const localAccepted = await record('local fallback to Not judged', localRequest, local.body, localResult);
    assert.deepEqual(localAccepted, localResult);

    const keylessRequest = requestFor();
    const keyless = await callRoute({
      ownerId: '00000000-0000-4000-8000-000000000107',
    });
    assert.deepEqual(keyless.body, { verdict: 'Works', request_id: FEEDBACK_ID });
    const keylessResult = await record('legacy keyless verdict-only', keylessRequest, keyless.body);
    assert.equal(keylessResult.verdict, 'Works');
    assert.equal(Object.hasOwn(keylessResult, 'reasonAccess'), false);

    console.log('Free response route/client contract paths:');
    for (const row of rows) {
      console.log(`${row.path}\t${JSON.stringify(row.body)}\taccepted (${row.result})`);
    }
    const invalidLegacyShapes = [
      { verdict: 'Almost', reason: 'A reason.', reasonAccess: 'locked' },
      { verdict: 'Almost', reasonAccess: 'first-look' },
      { verdict: 'Almost', reason: 'A reason.', reasonAccess: 'unknown' },
    ];
    for (const invalid of invalidLegacyShapes) {
      await assert.rejects(
        sendToClient(requestFor(), invalid),
        error => error instanceof Error,
      );
    }
    assert.equal(rows.length, 11);
    console.log('Free response route/client contract: 11 paths accepted; invalid reason-access shapes remain rejected.');
  } finally {
    clearJudgeCache();
    resetJudgeClientForTests();
    delete clientOverrides.post;
    for (const key of Object.keys(routeOverrides) as Array<keyof typeof routeOverrides>) {
      delete routeOverrides[key];
    }
    if (priorNodeEnv === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV');
    else process.env.NODE_ENV = priorNodeEnv;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
