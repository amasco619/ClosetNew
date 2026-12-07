import assert from 'node:assert/strict';
import test from 'node:test';
import {
  _testOverrides, createCheckLookSubmissionKey, requestCheckLook, resetJudgeClientForTests,
  type CheckLookRequest,
} from '../lib/checkLookClient';

const request: CheckLookRequest = {
  selection: {
    itemIds: ['00000000-0000-4000-8000-000000000001'],
    occasion: 'work',
  },
  brief: { context: 'work' },
};
const localCheck = async () => ({ tier: 'free' as const, verdict: 'Works' as const });

function jsonResponse(body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function clear() {
  delete _testOverrides.post;
  delete _testOverrides.budgetMs;
  resetJudgeClientForTests();
}

test('network retry reuses its key; a new successful submission receives a fresh key', async () => {
  clear();
  const bodies: Array<Record<string, unknown>> = [];
  let call = 0;
  _testOverrides.post = async (_method, _route, body) => {
    bodies.push(body as Record<string, unknown>);
    call += 1;
    if (call === 1) {
      const error = new Error('Network connection failed.');
      error.name = 'ApiRequestError';
      Object.assign(error, { kind: 'network' });
      throw error;
    }
    return jsonResponse({ verdict: 'Works', reason: 'A balanced outfit.', reasonAccess: 'first-look' });
  };
  try {
    await assert.rejects(requestCheckLook(request, { premium: false, localCheck }));
    const firstLook = await requestCheckLook(request, { premium: false, localCheck });
    const nextLook = await requestCheckLook(request, { premium: false, localCheck });
    const firstKey = bodies[0].idempotencyKey;
    assert.equal(bodies[1].idempotencyKey, firstKey);
    assert.notEqual(bodies[2].idempotencyKey, firstKey);
    assert.equal(firstLook.reasonAccess, 'first-look');
    assert.equal('reason' in firstLook, true);
    assert.equal(nextLook.reasonAccess, 'first-look');
  } finally {
    clear();
  }
});

test('Free locked results carry no reason; withheld Ask is marked without exposing its text', async () => {
  clear();
  const responses = [
    { verdict: 'Works', reasonAccess: 'locked' },
    { verdict: "Can't judge", askWithheld: true },
    { verdict: "Can't judge" },
  ];
  _testOverrides.post = async () => jsonResponse(responses.shift()!);
  try {
    const locked = await requestCheckLook(request, { premium: false, localCheck });
    assert.equal(locked.reasonAccess, 'locked');
    assert.equal('reason' in locked, false);
    const ask = await requestCheckLook(request, { premium: false, localCheck });
    assert.equal(ask.askWithheld, true);
    assert.equal('reason' in ask, false);
    const r37 = await requestCheckLook(request, { premium: false, localCheck });
    assert.equal(r37.askWithheld, undefined);
  } finally {
    clear();
  }
});

test('Premium Ask and R-37 explanations survive the client result mapping', async () => {
  clear();
  const responses = [
    {
      verdict: 'Ask', reason: 'The occasion needs one more detail.', reasonAccess: 'premium',
      question: 'Which church denomination is this for?', missing_fact: 'denomination',
    },
    { verdict: "Can't judge", reason: "We can't judge this without the print's colours.", reasonAccess: 'premium' },
  ];
  _testOverrides.post = async () => jsonResponse(responses.shift()!);
  try {
    const ask = await requestCheckLook(request, { premium: true, localCheck });
    assert.equal(ask.reasonAccess, 'premium');
    assert.equal(ask.reason, 'The occasion needs one more detail.');
    assert.equal(ask.verdict, 'Ask');
    const r37 = await requestCheckLook(request, { premium: true, localCheck });
    assert.equal(r37.reasonAccess, 'premium');
    assert.equal(r37.reason, "We can't judge this without the print's colours.");
  } finally {
    clear();
  }
});

test('submission keys are UUIDs that can be held by the screen during a retry', () => {
  assert.match(createCheckLookSubmissionKey(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
});
