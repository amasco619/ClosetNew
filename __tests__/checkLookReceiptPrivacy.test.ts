import assert from 'node:assert/strict';
import test from 'node:test';
import { ACCOUNT_DELETION_TABLES } from '../server/accountDeletionInventory';
import { _testOverrides, recordVerdict } from '../server/checkLookFeedback';

process.env.NODE_ENV = 'test';

test('the durable reveal and submission tables are included in account deletion', () => {
  const ownedTables = ACCOUNT_DELETION_TABLES.map(entry => entry.table);
  assert.ok(ownedTables.includes('check_look_reveal_state'));
  assert.ok(ownedTables.includes('check_look_submissions'));
});

test('feedback receipts still store only receipt metadata, never explanation or access fields', async () => {
  const original = { ..._testOverrides };
  let inserted: Record<string, unknown> | undefined;
  _testOverrides.appVersion = 'test';
  _testOverrides.client = {
    from(table: string) {
      assert.equal(table, 'check_look_feedback');
      return {
        insert(value: Record<string, unknown>) {
          inserted = value;
          return { abortSignal: async () => ({ error: null }) };
        },
      };
    },
  } as never;
  try {
    await recordVerdict({
      user_id: '00000000-0000-4000-8000-000000000001',
      model_verdict: 'Works',
      final_verdict: 'Works',
      floor_rules: [],
      payload_text: 'frozen judge input',
      model_served: 'gemini-test',
      prompt_hash: '0'.repeat(64),
    });
    assert.ok(inserted);
    assert.equal('reason' in inserted!, false);
    assert.equal('reasonAccess' in inserted!, false);
    assert.equal('askWithheld' in inserted!, false);
  } finally {
    Object.assign(_testOverrides, original);
  }
});
