import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import type { GarmentGroup, WardrobeItem } from '../constants/types';
import { evaluateCheckLook, isValidCheckLookSelection } from '../lib/checkLook';
import { _testOverrides as clientOverrides, requestCheckLook, resetJudgeClientForTests } from '../lib/checkLookClient';
import {
  _testOverrides, checkLookJudgeRoute, clearJudgeCache,
} from '../server/checkLookJudgeRoute';
import { exportJudgeText, judgeGuard, judgeRequestSchema } from '../server/checkLookJudgeInput';
import type { CheckLookSubmissionStore, CheckLookSubmissionState, StoredCheckLookResponse } from '../server/checkLookIdempotency';
import type { JudgeAnswer } from '../server/checkLookJudge';

process.env.NODE_ENV = 'test';

type Row = { hash: string; pending: boolean; response?: StoredCheckLookResponse };

class MemorySubmissions implements CheckLookSubmissionStore {
  readonly rows = new Map<string, Row>();
  readonly revealed = new Set<string>();
  readonly events: string[] = [];

  private rowKey(userId: string, key: string) { return `${userId}:${key}`; }

  async lookup(userId: string, key: string, hash: string): Promise<CheckLookSubmissionState> {
    this.events.push('lookup');
    const row = this.rows.get(this.rowKey(userId, key));
    if (!row) return { state: 'missing' };
    if (row.hash !== hash) return { state: 'conflict' };
    return row.pending ? { state: 'pending' } : { state: 'complete', response: row.response! };
  }

  async claim(userId: string, key: string, hash: string): Promise<CheckLookSubmissionState> {
    this.events.push('claim');
    const id = this.rowKey(userId, key);
    const existing = this.rows.get(id);
    if (existing) {
      if (existing.hash !== hash) return { state: 'conflict' };
      return existing.pending ? { state: 'pending' } : { state: 'complete', response: existing.response! };
    }
    this.rows.set(id, { hash, pending: true });
    return { state: 'claimed' };
  }

  async release(userId: string, key: string, hash: string): Promise<void> {
    const id = this.rowKey(userId, key);
    if (this.rows.get(id)?.hash === hash && this.rows.get(id)?.pending) this.rows.delete(id);
  }

  async finalize(
    userId: string, key: string, hash: string, candidate: StoredCheckLookResponse,
    premium: boolean, revealEligible: boolean,
  ): Promise<StoredCheckLookResponse> {
    this.events.push('finalize');
    const row = this.rows.get(this.rowKey(userId, key));
    assert.ok(row && row.pending && row.hash === hash);
    const body = { ...candidate.body };
    if (premium) {
      delete body.askWithheld;
      if (typeof body.reason === 'string' && body.reason.trim() && body.useLocalCheck !== true) {
        body.reasonAccess = 'premium';
      } else {
        delete body.reasonAccess;
      }
    } else if (revealEligible && typeof body.reason === 'string' && body.reason.trim()) {
      if (this.revealed.has(userId)) {
        delete body.reason;
        body.reasonAccess = 'locked';
      } else {
        this.revealed.add(userId);
        body.reasonAccess = 'first-look';
      }
    } else if (body.useLocalCheck !== true) {
      delete body.reason;
      delete body.reasonAccess;
      delete body.question;
      delete body.missing_fact;
      delete body.swapSuggestion;
      if (body.verdict !== "Can't judge" || body.askWithheld !== true) delete body.askWithheld;
    } else {
      delete body.reasonAccess;
      delete body.askWithheld;
    }
    row.pending = false;
    row.response = { status: candidate.status, body };
    return row.response;
  }
}

const userId = '00000000-0000-4000-8000-000000000001';
const topId = '00000000-0000-4000-8000-000000000002';
const bottomId = '00000000-0000-4000-8000-000000000003';
const keyA = '00000000-0000-4000-8000-000000000004';
const keyB = '00000000-0000-4000-8000-000000000005';
const jewelleryIds = [
  '00000000-0000-4000-8000-000000000006',
  '00000000-0000-4000-8000-000000000007',
  '00000000-0000-4000-8000-000000000008',
  '00000000-0000-4000-8000-000000000009',
  '00000000-0000-4000-8000-000000000010',
  '00000000-0000-4000-8000-000000000011',
];

const makeItem = (id: string, category: string, subType: string) => ({
  id, category, subType, colorFamily: 'navy', photoUri: '',
  occasionTags: [], seasonTags: [], createdAt: '', fabric: 'cotton',
}) as WardrobeItem;
const items = [
  makeItem(topId, 'top', 'blouse'),
  makeItem(bottomId, 'bottom', 'trousers'),
  ...jewelleryIds.map((id, index) => makeItem(id, 'jewelry',
    ['earrings', 'necklace', 'bracelet', 'ring', 'watch', 'brooch'][index])),
];

function install(
  store: MemorySubmissions,
  judge: () => Promise<JudgeAnswer> = async () => ({
  result: { verdict: 'Works', reason: 'A balanced outfit.', missing_fact: null },
  modelVersion: 'gemini-test', promptHash: '0'.repeat(64),
  }),
  options: { premium?: boolean; missing?: string[]; cantJudge?: boolean; floorFloored?: boolean } = {},
) {
  const events = store.events;
  Object.assign(_testOverrides, {
    enabled: true,
    load: async () => ({ items, groups: [] as GarmentGroup[], constraints: {} }),
    entitlement: async () => ({ isPremium: options.premium ?? false }),
    quota: async () => { events.push('quota'); return { allowed: true }; },
    judge: async () => { events.push('judge'); return judge(); },
    submissions: store,
    guard: () => ({ pass: true, failures: [], missing: options.missing ?? [] }),
    floor: (answer: JudgeAnswer) => ({ answer, floored: options.floorFloored ?? false, firedRules: [] }),
    floorRules: () => [],
    exportText: () => 'test judge input',
    receipt: async () => undefined,
    cantJudgeEnabled: options.cantJudge ?? false,
    ...(options.cantJudge ? { printColoursConditions: () => ['missing print colours'] } : {}),
    decisiveMissingAskEnabled: false,
  });
  clearJudgeCache();
}

function request(
  key: string | undefined,
  occasion = 'work',
  brief: Record<string, unknown> = { context: 'work' },
  itemIds = [topId, bottomId],
) {
  return {
    authenticatedUser: { id: userId },
    body: {
      ...(key ? { idempotencyKey: key } : {}),
      selection: { itemIds, occasion },
      brief,
    },
  } as unknown as Request;
}

function response() {
  const result: { code: number; body?: Record<string, unknown> } = { code: 200 };
  const res = {
    setHeader() { return this; },
    status(code: number) { result.code = code; return this; },
    json(body: Record<string, unknown>) { result.body = body; return this; },
  };
  return { result, res: res as unknown as Response };
}

async function run(
  key: string | undefined,
  occasion = 'work',
  brief?: Record<string, unknown>,
  itemIds?: string[],
) {
  const output = response();
  await checkLookJudgeRoute(request(key, occasion, brief, itemIds), output.res);
  return output.result;
}

function reset() {
  for (const key of Object.keys(_testOverrides) as Array<keyof typeof _testOverrides>) {
    delete _testOverrides[key];
  }
  clearJudgeCache();
}

test('idempotency lookup and claim precede quota, and replay does not call the model or consume quota twice', async () => {
  const store = new MemorySubmissions();
  install(store);
  try {
    const first = await run(keyA);
    assert.equal(first.code, 200, JSON.stringify(first));
    assert.equal(first.body?.reasonAccess, 'first-look');
    const quotaCount = store.events.filter(event => event === 'quota').length;
    const modelCount = store.events.filter(event => event === 'judge').length;
    assert.ok(store.events.indexOf('claim') < store.events.indexOf('quota'));

    const replay = await run(keyA);
    assert.deepEqual(replay, first);
    assert.equal(store.events.filter(event => event === 'quota').length, quotaCount);
    assert.equal(store.events.filter(event => event === 'judge').length, modelCount);
    assert.equal((await run(keyA, 'casual')).code, 409);
  } finally {
    reset();
  }
});

test('stable multi-jewellery IDs replay, distinguish changed sets, and separate cached checks', async () => {
  const store = new MemorySubmissions();
  install(store);
  try {
    const firstSet = [topId, bottomId, ...jewelleryIds.slice(0, 2)];
    const changedSet = [topId, bottomId, jewelleryIds[0], jewelleryIds[2]];
    const first = await run(keyA, 'work', { context: 'work' }, firstSet);
    assert.equal(first.code, 200);
    assert.equal(first.body?.reasonAccess, 'first-look');
    const judgedAfterFirst = store.events.filter(event => event === 'judge').length;

    const replay = await run(keyA, 'work', { context: 'work' }, [...firstSet]);
    assert.deepEqual(replay, first, 'a keyed retry with the same sorted piece IDs replays');
    assert.equal(store.events.filter(event => event === 'judge').length, judgedAfterFirst);
    assert.equal((await run(keyA, 'work', { context: 'work' }, changedSet)).code, 409,
      'a different jewellery selection has a different submission hash');

    await run(undefined, 'work', { context: 'work' }, firstSet);
    assert.equal(store.events.filter(event => event === 'judge').length, judgedAfterFirst,
      'the 60-second cache reuses the same selected set');
    await run(undefined, 'work', { context: 'work' }, changedSet);
    assert.equal(store.events.filter(event => event === 'judge').length, judgedAfterFirst + 1,
      'the 60-second cache separates a different jewellery set');
  } finally {
    reset();
  }
});

test('route, guard, exporter and local fallback accept one, three and six jewellery items', async () => {
  const store = new MemorySubmissions();
  const guardSelections: string[][] = [];
  const exportedTexts: string[] = [];
  const receiptTexts: string[] = [];
  const judgeTexts: string[] = [];
  install(store);
  try {
    _testOverrides.guard = (request, ownedItems, groups, constraints) => {
      guardSelections.push([...request.selection.itemIds]);
      return judgeGuard(request, ownedItems, groups, constraints);
    };
    _testOverrides.exportText = (request, ownedItems, groups, constraints, guard) => {
      const text = exportJudgeText(request, ownedItems, groups, constraints, guard);
      exportedTexts.push(text);
      return text;
    };
    _testOverrides.receipt = async receipt => {
      receiptTexts.push(receipt.payload_text);
      return keyB;
    };
    _testOverrides.judge = (async (text: string) => {
      judgeTexts.push(text);
      return {
        result: { verdict: 'Works', reason: 'A balanced look.', missing_fact: null },
        modelVersion: 'gemini-test', promptHash: '0'.repeat(64),
      };
    }) as typeof _testOverrides.judge;

    for (const count of [1, 3, 6]) {
      const ids = [topId, bottomId, ...jewelleryIds.slice(0, count)];
      const req = request(undefined, 'work', { context: 'work' }, ids);
      assert.equal(judgeRequestSchema.safeParse({
        selection: req.body.selection, brief: req.body.brief,
      }).success, true, `${count} jewellery items pass request validation`);
      assert.equal(isValidCheckLookSelection(items, ids), true,
        `${count} jewellery items keep the base look valid`);
      assert.equal(judgeGuard(req.body, items, [], {}).pass, true,
        `${count} jewellery items pass the production guard`);

      const result = await run(count === 6 ? keyB : undefined, 'work', { context: 'work' }, ids);
      assert.equal(result.code, 200, `${count} jewellery items pass the route`);
      if (count === 6) {
        assert.equal(result.body?.reasonAccess, 'first-look',
          'the Free first-look reveal accepts a look with six jewellery pieces');
      }
      assert.deepEqual(guardSelections.at(-1), ids,
        'the route guard receives every selected ID once');
      const text = exportedTexts.at(-1)!;
      assert.equal([...text.matchAll(/Name: [^;]+;/g)].length, count + 2,
        'the exporter writes one line for each selected base and jewellery item');
      for (const id of ids.slice(2)) {
        const item = items.find(candidate => candidate.id === id)!;
        assert.ok(text.includes(
          `Name: ${item.subType}; Colour: navy; Fabric: cotton; Quality: unknown; Notes: unknown`,
        ), `${item.subType} keeps the existing item-line format`);
      }
      assert.equal(receiptTexts.at(-1), text,
        'the receipt stores the exported text for every selected piece');
      assert.equal(judgeTexts.at(-1), text, 'the route uses the same exported text');
    }

    const guardCount = guardSelections.length;
    const unowned = await run(undefined, 'work', { context: 'work' }, [
      topId, bottomId, '00000000-0000-4000-8000-000000000012',
    ]);
    assert.equal(unowned.code, 404, 'the ownership check rejects an unavailable selected ID');
    assert.equal(guardSelections.length, guardCount, 'unowned requests stop before the guard');
    const jewelleryOnly = await run(undefined, 'work', { context: 'work' }, [jewelleryIds[0]]);
    assert.equal(jewelleryOnly.code, 400, 'a jewellery-only look remains invalid');

    const localSelection = {
      itemIds: [topId, bottomId, ...jewelleryIds],
      occasion: 'work' as const,
    };
    assert.doesNotThrow(() => evaluateCheckLook(items, localSelection, { premium: false }));
    assert.doesNotThrow(() => evaluateCheckLook(items, localSelection, { premium: true }));
    resetJudgeClientForTests();
    clientOverrides.post = async () => new Response(JSON.stringify({
      useLocalCheck: true, reason: 'disabled',
    }), { status: 200 });
    const fallback = await requestCheckLook({
      selection: localSelection,
      brief: { context: 'work' },
    }, {
      premium: false,
      localCheck: async () => evaluateCheckLook(items, localSelection, { premium: false }),
    });
    assert.equal(fallback.verdict !== 'Not judged', true,
      'the offline local fallback handles a six-piece jewellery selection');
  } finally {
    delete clientOverrides.post;
    resetJudgeClientForTests();
    reset();
  }
});

test('a concurrent same-key retry waits for the stored response without a second check', async () => {
  const store = new MemorySubmissions();
  let releaseJudge!: () => void;
  let enteredJudge!: () => void;
  const judgeStarted = new Promise<void>(resolve => { enteredJudge = resolve; });
  const waitForJudge = new Promise<void>(resolve => { releaseJudge = resolve; });
  install(store, async () => {
    enteredJudge();
    await waitForJudge;
    return {
      result: { verdict: 'Works', reason: 'A balanced outfit.', missing_fact: null },
      modelVersion: 'gemini-test', promptHash: '0'.repeat(64),
    } as JudgeAnswer;
  });
  try {
    const first = run(keyA);
    await judgeStarted;
    const second = run(keyA);
    releaseJudge();
    const [one, two] = await Promise.all([first, second]);
    assert.deepEqual(two, one);
    assert.equal(store.events.filter(event => event === 'quota').length, 1);
    assert.equal(store.events.filter(event => event === 'judge').length, 1);
  } finally {
    reset();
  }
});

test('two distinct simultaneous eligible submissions cannot both get first-look', async () => {
  const store = new MemorySubmissions();
  let releaseJudges!: () => void;
  let enteredCount = 0;
  let bothEntered!: () => void;
  const judgesEntered = new Promise<void>(resolve => { bothEntered = resolve; });
  const waitForRelease = new Promise<void>(resolve => { releaseJudges = resolve; });
  install(store, async () => {
    enteredCount += 1;
    if (enteredCount === 2) bothEntered();
    await waitForRelease;
    return {
      result: { verdict: 'Works', reason: 'A balanced outfit.', missing_fact: null },
      modelVersion: 'gemini-test', promptHash: '0'.repeat(64),
    } as JudgeAnswer;
  });
  try {
    const first = run(keyA);
    const second = run(keyB);
    await judgesEntered;
    releaseJudges();
    const results = await Promise.all([first, second]);
    assert.deepEqual(results.map(result => result.body?.reasonAccess).sort(), ['first-look', 'locked']);
    assert.equal(results.filter(result => 'reason' in (result.body ?? {})).length, 1);
  } finally {
    reset();
  }
});

test('a Free Ask is withheld and does not consume the reveal', async () => {
  const store = new MemorySubmissions();
  install(store, async () => ({
    result: { verdict: 'Ask', reason: 'A private Ask explanation.', missing_fact: 'denomination' },
    modelVersion: 'gemini-test', promptHash: '0'.repeat(64),
  } as JudgeAnswer), { missing: ['church denomination'] });
  try {
    const result = await run(keyA, 'work', { context: 'church', denomination: 'not-sure' });
    assert.equal(result.body?.verdict, "Can't judge");
    assert.equal(result.body?.askWithheld, true);
    assert.equal('reason' in (result.body ?? {}), false);
    assert.equal('question' in (result.body ?? {}), false);
    assert.equal(store.revealed.has(userId), false);
  } finally {
    reset();
  }
});

test('Premium Ask keeps the reason, question and access state in the server response', async () => {
  const store = new MemorySubmissions();
  install(store, async () => ({
    result: { verdict: 'Ask', reason: 'This church look needs one more detail.', missing_fact: 'denomination' },
    modelVersion: 'gemini-test', promptHash: '0'.repeat(64),
  } as JudgeAnswer), { premium: true, missing: ['church denomination'], floorFloored: true });
  try {
    const result = await run(keyA, 'work', { context: 'church', denomination: 'not-sure' });
    assert.equal(result.body?.verdict, 'Ask');
    assert.equal(result.body?.reasonAccess, 'premium');
    assert.equal(result.body?.reason, 'This church look needs one more detail.');
    assert.equal(result.body?.missing_fact, 'denomination');
    assert.equal(typeof result.body?.question, 'string');
  } finally {
    reset();
  }
});

test('R-37 Cannot judge has no askWithheld marker and does not spend the reveal', async () => {
  const store = new MemorySubmissions();
  install(store, undefined, { cantJudge: true });
  try {
    const result = await run(keyA);
    assert.equal(result.body?.verdict, "Can't judge");
    assert.equal('askWithheld' in (result.body ?? {}), false);
    assert.equal('reason' in (result.body ?? {}), false);
    assert.equal(store.revealed.has(userId), false);
    assert.equal(store.events.filter(event => event === 'quota').length, 0);
  } finally {
    reset();
  }
});

test('legacy callers without a key keep verdict-only Free responses and do not spend the reveal', async () => {
  const store = new MemorySubmissions();
  install(store);
  try {
    const output = response();
    await checkLookJudgeRoute(request(undefined), output.res);
    assert.equal(output.result.code, 200);
    assert.equal('reason' in (output.result.body ?? {}), false);
    assert.equal('reasonAccess' in (output.result.body ?? {}), false);
    assert.equal(store.revealed.has(userId), false);
    assert.equal(store.events.includes('lookup'), false);
  } finally {
    reset();
  }
});
