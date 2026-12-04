// Authorised R-54 evaluation only. No judge calls, fixture reads or production writes.
import axios from 'axios';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { GEMINI_PROMPT, isClassificationResponse, processGeminiResult } from '../server/classify-garment';
import { CLASSIFIER_TOTAL_DEADLINE_MS, getClassifierModelOrder, runGeminiClassifier } from '../server/classifierReliability';

const ROOT = '.local/private-classifier-regression/images';
const OUT = 'docs/reports/r54-classifier-regression';
const OLD_HASH = 'ae612a30f9c57eb0626e9a88500c7805826d49283ef7429e3ee4857dd6c521c1';
const NEW_HASH = '604804c6d5c411fd2260973feae69ce7027d9de8d5f951134a28d3adcbfaf5a3';
const promptHash = createHash('sha256').update(GEMINI_PROMPT).digest('hex');
assert.equal(promptHash, NEW_HASH, 'Classifier prompt changed after R-54 preflight.');
const baseline = JSON.parse(readFileSync('docs/reports/r45-classifier-regression/results.json', 'utf8'));
assert.equal(baseline.promptHash, OLD_HASH);
const photos = [
  'denim-jacket.jpg', 'denim-jeans.jpg', 'knit-cardigan.jpg', 'knit-sweater.jpg',
  'leather-jacket.jpg', 'leather-skirt.jpg', 'linen-dress.jpg', 'linen-shirt.jpg',
  'nigerian-ankara-dress.jpg', 'nigerian-aso-oke-agbada.jpg', 'nigerian-george-wrapper.jpg',
  'nigerian-lace-blouse.jpg', 'plain-cotton-blouse.jpg', 'plain-cotton-tshirt.jpg',
  'satin-shirt.jpg', 'satin-slip-dress.jpg', 'silk-blouse.jpg', 'silk-wrap-dress.jpg',
];
assert.deepEqual(baseline.results.map((row: any) => row.photo).sort(), [...photos].sort());
for (const photo of photos) assert.ok(existsSync(join(ROOT, photo)), `Missing authorised photo: ${photo}`);
const key = process.env.GEMINI_API_KEY;
assert.ok(key, 'Existing classifier credential must be configured.');
assert.ok(!existsSync(OUT), 'Refusing to overwrite or silently repeat the R-54 regression.');
mkdirSync(OUT, { recursive: false });

// Same conservative Flash proxy as R-45, even for the cheaper primary.
const price = { input: 0.75, output: 3.75 }; // USD per million tokens.
const maxCalls = 60;
const maxCost = 0.15;
let reservedOrSpent = 0;
let estimatedCost = 0;
let calls = 0;
let capReached = false;
const attempts: any[] = [];
const results: any[] = [];
const models = getClassifierModelOrder();
const csv = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
function persist() {
  writeFileSync(join(OUT, 'results.json'), JSON.stringify({
    oldPromptHash: OLD_HASH, promptHash, models, maxCalls, maxCostUsd: maxCost, calls,
    estimatedCostUsd: estimatedCost, conservativeSpendUsd: reservedOrSpent, priceProxy: price, results,
  }, null, 2) + '\n');
}
async function main() {
  for (const photo of photos) {
    if (capReached) break;
    const prior = baseline.results.find((row: any) => row.photo === photo);
    const row: any = { photo, promptHash, attempts: [], previousDecision: prior.decision, previous: prior.result ?? null };
    let raw: any;
    try {
      const run = await runGeminiClassifier({
        models, apiKey: key!,
        baseRequestBody: {
          contents: [{ parts: [
            { text: GEMINI_PROMPT },
            { inlineData: { mimeType: 'image/jpeg', data: readFileSync(join(ROOT, photo)).toString('base64') } },
          ] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1, maxOutputTokens: 512 },
        },
        initialMaxOutputTokens: 512,
        deadlineAt: Date.now() + CLASSIFIER_TOTAL_DEADLINE_MS,
        trace: {
          requestId: `r54-${photo}`,
          recordAttempt: attempt => {
            row.attempts.push(attempt);
            console.log(JSON.stringify({ photo, attempt }));
          },
          setOutcomeCode: code => { row.outcomeCode = code; },
        },
        decode(response) {
          const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
          row.rawModelText = typeof text === 'string' ? text : null;
          if (typeof text !== 'string') return { kind: 'malformed_json' };
          try { raw = JSON.parse(text); } catch { return { kind: 'malformed_json' }; }
          if (!isClassificationResponse(raw)) return { kind: 'invalid', code: 'INVALID_SCHEMA' };
          return raw.refused ? { kind: 'refused', value: raw } : { kind: 'success', value: raw };
        },
        dependencies: {
          async post(url, body, config) {
            if (capReached || calls >= maxCalls) { capReached = true; throw new Error('R54_BUDGET_CAP'); }
            const requestedModel = decodeURIComponent(url.match(/\/models\/([^:]+):generateContent/)?.[1] ?? '');
            const inputBody = body as any;
            const countResponse = await axios.post(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(requestedModel)}:countTokens`,
              { contents: inputBody.contents },
              { timeout: 20_000, headers: { 'x-goog-api-key': key } },
            );
            const counted = countResponse.data?.totalTokens;
            assert.ok(Number.isSafeInteger(counted) && counted >= 0, 'Provider token count required for budget reservation.');
            const reserve = (counted * price.input + inputBody.generationConfig.maxOutputTokens * price.output) / 1e6;
            if (reservedOrSpent + reserve > maxCost) { capReached = true; throw new Error('R54_BUDGET_CAP'); }
            reservedOrSpent += reserve;
            const attempt: any = { call: ++calls, photo, requestedModel, reserveUsd: reserve, servedModel: null };
            // Persist intent BEFORE network I/O so an interrupted attempt cannot vanish.
            appendFileSync(join(OUT, 'call-starts.jsonl'), JSON.stringify(attempt) + '\n');
            const started = Date.now();
            try {
              const response = await axios.post(url, body, config);
              const usage = response.data?.usageMetadata;
              attempt.servedModel = response.data?.modelVersion ?? null;
              attempt.usage = usage ?? null;
              attempt.status = response.status;
              attempt.rawResponse = response.data;
              const cost = usage && Number.isFinite(usage.promptTokenCount)
                ? (usage.promptTokenCount * price.input +
                  ((usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0)) * price.output) / 1e6
                : reserve;
              attempt.estimatedCostUsd = cost;
              estimatedCost += cost;
              reservedOrSpent += cost - reserve;
              return response;
            } catch (error: any) {
              attempt.status = error?.response?.status ?? null;
              attempt.errorCode = error?.code ?? 'REQUEST_FAILED';
              attempt.estimatedCostUsd = reserve;
              estimatedCost += reserve; // Unknown charges retain the entire reservation.
              throw error;
            } finally {
              attempt.latencyMs = Date.now() - started;
              attempts.push(attempt);
              appendFileSync(join(OUT, 'attempts.jsonl'), JSON.stringify(attempt) + '\n');
              persist();
              if (calls >= maxCalls || reservedOrSpent >= maxCost) capReached = true;
            }
          },
          sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
          random: () => 0,
        },
      });
      row.decision = run.decision.kind;
      if (run.decision.kind === 'success') row.result = processGeminiResult(run.decision.value!);
      else if (raw?.refused) row.refusalReason = raw.reason;
      row.rawColour = raw?.colorFamily ?? null;
      row.changedFields = ['category', 'subType', 'colorFamily', 'fabric'].filter(
        field => (prior.result?.[field] ?? null) !== (row.result?.[field] ?? null));
      row.expectedCategoryChange = photo === 'knit-cardigan.jpg' &&
        prior.result?.category === 'top' && prior.result?.subType === 'cardigan' &&
        row.result?.category === 'outerwear' && row.result?.subType === 'cardigan';
    } catch (error: any) {
      row.errorCode = capReached ? 'R54_BUDGET_CAP' : error?.code ?? 'REQUEST_FAILED';
    }
    results.push(row);
    persist();
    if (capReached) break;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  writeFileSync(join(OUT, 'regression.csv'), [
    ['photo', 'decision', 'category', 'subtype', 'colour', 'fabric', 'previous_category',
      'previous_subtype', 'previous_colour', 'previous_fabric', 'changed_fields', 'expected_category_change'],
    ...results.map(row => [row.photo, row.decision ?? row.errorCode, row.result?.category, row.result?.subType,
      row.result?.colorFamily, row.result?.fabric, row.previous?.category, row.previous?.subType,
      row.previous?.colorFamily, row.previous?.fabric, row.changedFields?.join(';'), row.expectedCategoryChange]),
  ].map(row => row.map(csv).join(',')).join('\n') + '\n');
  assert.equal(createHash('sha256').update(GEMINI_PROMPT).digest('hex'), NEW_HASH);
  console.log(JSON.stringify({ completedPhotos: results.length, calls, estimatedCostUsd: estimatedCost, capReached, promptHash }));
}
main().catch(() => {
  console.error('R-54 stopped. Inspect saved attempts; do not rerun or overwrite this authorised run.');
  process.exitCode = 1;
});
