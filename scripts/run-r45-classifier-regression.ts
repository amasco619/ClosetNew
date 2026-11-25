// Authorised R-45 evaluation only. Images remain in the ignored private directory.
import axios from 'axios';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GEMINI_PROMPT, isClassificationResponse, processGeminiResult } from '../server/classify-garment';
import { CLASSIFIER_TOTAL_DEADLINE_MS, getClassifierModelOrder, runGeminiClassifier } from '../server/classifierReliability';

const ROOT = '.local/private-classifier-regression/images';
const OUT = 'docs/reports/r45-classifier-regression';
const EXPECTED_HASH = 'ae612a30f9c57eb0626e9a88500c7805826d49283ef7429e3ee4857dd6c521c1';
const promptHash = createHash('sha256').update(GEMINI_PROMPT).digest('hex');
assert.equal(promptHash, EXPECTED_HASH, 'The current classifier prompt must remain byte-identical.');
const photos = readdirSync(ROOT).filter(file => /\.jpg$/.test(file)).sort();
assert.equal(photos.length, 18);
const historical: any[] = readFileSync('docs/reports/r28-classifier-colour/r28-new-prompt-results.jsonl', 'utf8')
  .trim().split('\n').map(line => JSON.parse(line));
const key = process.env.GEMINI_API_KEY;
assert.ok(key, 'Existing classifier credential must be configured.');
assert.ok(!existsSync(join(OUT, 'results.json')), 'Do not silently repeat this authorised regression.');
mkdirSync(OUT, { recursive: true });

// Conservative reservation uses the dearer configured Flash tier for every call,
// including any existing reliability fallback. Unknown served aliases use this proxy.
const price = { input: 0.75, output: 3.75 }; // USD per million; same Flash proxy as R-28.
let reservedOrSpent = 0;
let estimatedCost = 0;
let calls = 0;
const attempts: any[] = [];
const results: any[] = [];
const models = getClassifierModelOrder();
const csv = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;

async function main() {
  for (const photo of photos) {
    const row: any = { photo, promptHash, attempts: [] };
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
          requestId: `r45-${photo}`,
          recordAttempt: attempt => { row.attempts.push(attempt); },
          setOutcomeCode: code => { row.outcomeCode = code; },
        },
        decode(response) {
          const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (typeof text !== 'string') return { kind: 'malformed_json' };
          try { raw = JSON.parse(text); } catch { return { kind: 'malformed_json' }; }
          if (!isClassificationResponse(raw)) return { kind: 'invalid', code: 'INVALID_SCHEMA' };
          return raw.refused ? { kind: 'refused', value: raw } : { kind: 'success', value: raw };
        },
        dependencies: {
          async post(url, body, config) {
            const requestedModel = decodeURIComponent(url.match(/\/models\/([^:]+):generateContent/)?.[1] ?? '');
            const inputBody = body as any;
            const countResponse = await axios.post(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(requestedModel)}:countTokens`,
              { contents: inputBody.contents },
              { timeout: 20_000, headers: { 'x-goog-api-key': key } },
            );
            const counted = countResponse.data?.totalTokens;
            assert.ok(Number.isSafeInteger(counted) && counted >= 0, 'Token reservation requires a provider token count.');
            const reserve = (counted * price.input + inputBody.generationConfig.maxOutputTokens * price.output) / 1e6;
            if (calls >= 60 || reservedOrSpent + reserve > 0.10) throw new Error('R45_BUDGET_CAP');
            reservedOrSpent += reserve;
            calls++;
            const attempt: any = { photo, requestedModel, reserveUsd: reserve };
            const started = Date.now();
            try {
              const response = await axios.post(url, body, config);
              const usage = response.data?.usageMetadata;
              attempt.servedModel = response.data?.modelVersion ?? null;
              attempt.usage = usage ?? null;
              attempt.status = response.status;
              if (usage && Number.isFinite(usage.promptTokenCount)) {
                const cost = (usage.promptTokenCount * price.input +
                  ((usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0)) * price.output) / 1e6;
                attempt.estimatedCostUsd = cost;
                estimatedCost += cost;
                reservedOrSpent += cost - reserve;
              } else {
                attempt.estimatedCostUsd = reserve;
                estimatedCost += reserve;
              }
              return response;
            } catch (error: any) {
              attempt.status = error?.response?.status ?? null;
              attempt.errorCode = error?.code ?? 'REQUEST_FAILED';
              estimatedCost += reserve; // unknown charges retain the full reservation
              throw error;
            } finally {
              attempt.latencyMs = Date.now() - started;
              attempts.push(attempt);
              writeFileSync(join(OUT, 'attempts.jsonl'), attempts.map(value => JSON.stringify(value)).join('\n') + '\n');
            }
          },
          sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
          random: () => 0,
        },
      });
      row.decision = run.decision.kind;
      if (run.decision.kind === 'success') {
        const result = processGeminiResult(run.decision.value!);
        row.result = result;
        row.rawColour = raw.colorFamily ?? null;
        row.rawAccentColour = raw.accentColor ?? null;
        row.resolution = 'colorResolution' in result ? result.colorResolution : null;
        row.previous = historical.filter(value => value.photo === photo).map(value => value.final);
        row.changedCategoryOrSubtype = row.previous.filter((previous: any) =>
          previous.category !== ('category' in result ? result.category : null) ||
          previous.subType !== ('subType' in result ? result.subType : null));
      }
    } catch (error: any) {
      row.errorCode = error?.message === 'R45_BUDGET_CAP' ? 'R45_BUDGET_CAP' : error?.code ?? 'REQUEST_FAILED';
    }
    results.push(row);
    writeFileSync(join(OUT, 'results.json'), JSON.stringify({ promptHash, models, calls, estimatedCostUsd: estimatedCost,
      conservativeSpendUsd: reservedOrSpent, priceProxy: price, results }, null, 2) + '\n');
    console.log(JSON.stringify({ photo, decision: row.decision ?? row.errorCode, colourResolution: row.resolution ?? null }));
    if (row.errorCode === 'R45_BUDGET_CAP' || reservedOrSpent >= 0.10 || calls >= 60) break;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  writeFileSync(join(OUT, 'regression.csv'), [
    ['photo', 'category', 'subtype', 'fabric', 'raw_colour', 'resolved_colour', 'resolution_method', 'category_or_subtype_changed'],
    ...results.map(row => [row.photo, row.result?.category, row.result?.subType, row.result?.fabric, row.rawColour,
      row.result?.colorFamily, row.resolution?.method ?? 'unchanged', Boolean(row.changedCategoryOrSubtype?.length)]),
  ].map(row => row.map(csv).join(',')).join('\n') + '\n');
  console.log(JSON.stringify({ completedPhotos: results.length, calls, estimatedCostUsd: estimatedCost, promptHash }));
}
main().catch(() => { console.error('R-45 regression stopped before completion; inspect the saved non-secret attempt log.'); process.exitCode = 1; });
