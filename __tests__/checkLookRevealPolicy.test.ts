import assert from 'node:assert/strict';
import test from 'node:test';
import { isEligibleCheckLookReveal } from '../server/checkLookIdempotency';

test('only a Works, Almost or Rethink result with a reason can spend the reveal', () => {
  for (const verdict of ['Works', 'Almost', 'Rethink']) {
    assert.equal(isEligibleCheckLookReveal(verdict, 'A complete, specific reason.'), true);
  }
  for (const verdict of ['Ask', "Can't judge", 'Not judged', 'error', 'local fallback']) {
    assert.equal(isEligibleCheckLookReveal(verdict, 'A reason that must not spend the reveal.'), false);
  }
  for (const reason of [undefined, null, '', '   ']) {
    assert.equal(isEligibleCheckLookReveal('Works', reason), false);
  }
});

test('a floored verdict remains eligible only when its final result has fixed wording', () => {
  assert.equal(isEligibleCheckLookReveal('Almost', 'Fixed floor explanation.'), true);
  assert.equal(isEligibleCheckLookReveal('Rethink', 'Fixed floor explanation.'), true);
  assert.equal(isEligibleCheckLookReveal('Ask', 'Fixed N9 question.'), false);
});
