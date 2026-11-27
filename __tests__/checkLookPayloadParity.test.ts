import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { prepare as prepareSet4, sourceInputs } from '../docs/reports/judge-experiment/r34/run-r34';
import { prepare as prepareSet5 } from '../scripts/r35-set5';
import { buildJudgeBody } from '../server/checkLookJudge';
import { CHECK_LOOK_PROMPT_HASH } from '../server/checkLookPrompt';

const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const EXPECTED_FROZEN_PROMPT = 'e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf';
const EXPECTED_DRAFT3B = 'a170bec37d8a7d565514f7119db46dcae639251cb86d5845d5d28113e9478001';
const R44_PATH = 'docs/reports/judge-experiment/r44/r44-run.jsonl';
const SET5_PATH = 'attached_assets/set5-looks-structured-v2_1795298959991.json';
const DRAFT3B_PATH = 'attached_assets/judge-prompt-v2a-draft3b_1795556324918.txt';

function main() {
  assert.equal(CHECK_LOOK_PROMPT_HASH, EXPECTED_FROZEN_PROMPT,
    'the frozen production prompt hash remains unchanged');
  const draft3bBytes = readFileSync(DRAFT3B_PATH);
  assert.equal(hash(draft3bBytes), EXPECTED_DRAFT3B, 'the historical R-44 evaluation prompt is intact');
  const draft3bText = draft3bBytes.toString('utf8');
  const r44Rows = readFileSync(R44_PATH, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    .filter(row => row.type === 'call' && row.run === 1);
  const set4Baseline = new Map(r44Rows.filter(row => row.set === 'Set4')
    .map(row => [`${row.look_id}/${row.stripped_fabric}`, row.body_hash]));
  const set4Bodies = sourceInputs().flatMap(({ file, looks }) => looks.flatMap(look =>
    [false, true].map(stripped => {
      const prepared = prepareSet4(file, look, stripped, true);
      const body = buildJudgeBody(
        prepared.text,
        prepared.missingFacts.length > 0,
        prepared.missingFacts,
      );
      body.systemInstruction.parts[0].text = draft3bText;
      const key = `${prepared.lookId}/${stripped}`;
      assert.equal(hash(JSON.stringify(body)), set4Baseline.get(key), `Set 4 body changed: ${key}`);
      return key;
    }),
  ));
  assert.equal(set4Bodies.length, 108);
  assert.equal(set4Baseline.size, 108);

  const set5 = JSON.parse(readFileSync(SET5_PATH, 'utf8'));
  const set5Baseline = new Map(r44Rows.filter(row => row.set === 'Set5')
    .map(row => [row.look_id, row.body_hash]));
  assert.equal(set5.length, 35);
  for (const look of set5) {
    const prepared = prepareSet5(look, true);
    const body = buildJudgeBody(prepared.text, prepared.allowAsk, prepared.missingFacts);
    body.systemInstruction.parts[0].text = draft3bText;
    assert.equal(hash(JSON.stringify(body)), set5Baseline.get(look.id), `Set 5 body changed: ${look.id}`);
  }
  assert.equal(set5Baseline.size, 35);
  console.log('PASS: 108 Set 4 and 35 Set 5 request bodies are byte-identical; frozen prompt hash unchanged.');
}

main();
