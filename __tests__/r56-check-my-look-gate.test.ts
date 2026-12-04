import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CHECK_LOOK_FREE_VERDICTS_PER_DAY } from '../constants/checkLookConfig';
import { MULTI_ITEM_CLASSIFIER_UI_ENABLED } from '../constants/featureFlags';
import {
  canUseCheckMyLook,
  CHECK_MY_LOOK_GATE_COPY,
  CHECK_MY_LOOK_RETURN_TO,
  safeAuthReturnTo,
} from '../lib/checkMyLookGate';

test('guest access opens the gate and cannot start a Check My Look request', () => {
  assert.equal(canUseCheckMyLook(false, null), false);
  assert.equal(canUseCheckMyLook(false, 'owner-1'), false);
  assert.equal(canUseCheckMyLook(true, null), false);
  assert.equal(canUseCheckMyLook(true, 'owner-1'), true);
});

test('the gate copy and return path match the approved wording', () => {
  assert.equal(CHECK_MY_LOOK_GATE_COPY.title, 'Create an account to check your looks');
  assert.equal(
    CHECK_MY_LOOK_GATE_COPY.body,
    'Sign up or log in to find out whether an outfit from your wardrobe is right for the occasion.',
  );
  assert.equal(CHECK_LOOK_FREE_VERDICTS_PER_DAY, 5);
  assert.equal(safeAuthReturnTo(CHECK_MY_LOOK_RETURN_TO), CHECK_MY_LOOK_RETURN_TO);
  assert.equal(safeAuthReturnTo('/untrusted-route'), null);
});

test('the Check My Look server route still requires authentication', () => {
  const routes = readFileSync(new URL('../server/routes.ts', import.meta.url), 'utf8');
  assert.match(routes, /app\.post\(["']\/api\/check-my-look["'],\s*requireAuth,/);
});

test('the multi-item Add Item option is default-off', () => {
  assert.equal(MULTI_ITEM_CLASSIFIER_UI_ENABLED, false);
});
