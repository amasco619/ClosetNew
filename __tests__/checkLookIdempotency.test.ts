import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import type { GarmentGroup, WardrobeItem } from '../constants/types';
import {
  _testOverrides, checkLookJudgeRoute, clearJudgeCache,
} from '../server/checkLookJudgeRoute';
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

const items = [
  { id: topId, category: 'top' },
  { id: bottomId, category: 'bottom' },
] as unknown as WardrobeItem[];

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

function request(key: string | undefined, occasion = 'work', brief: Record<string, unknown> = { context: 'work' }) {
  return {
    authenticatedUser: { id: userId },
    body: {
      ...(key ? { idempotencyKey: key } : {}),
      selection: { itemIds: [topId, bottomId], occasion },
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

async function run(key: string, occasion = 'work', brief?: Record<string, unknown>) {
  const output = response();
  await checkLookJudgeRoute(request(key, occasion, brief), output.res);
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
