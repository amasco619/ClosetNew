import axios from 'axios';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  GEMINI_PROMPT,
  isClassificationResponse,
  processGeminiResult,
} from '../server/classify-garment';
import {
  CLASSIFIER_TOTAL_DEADLINE_MS,
  getClassifierModelOrder,
  runGeminiClassifier,
  type ClassifierAttemptLog,
  type ClassifierTrace,
} from '../server/classifierReliability';

const CAP_USD = 0.5;
const OLD_PROMPT_SHA256 = '8b86f72745e68a1fd6af99ed836f4ff83ff9c72f9f21ff4666321e6f421e9f2d';
const PHOTO_DIR = '.local/r28-classifier-photos';
const OUTPUT_DIR = 'docs/reports/r28-classifier-colour';
const OLD_PROMPT_PATH = join(OUTPUT_DIR, 'pre-r28-classifier-prompt.txt');
const NEW_COLOURS = new Set(['purple', 'teal', 'mint', 'mustard', 'gold', 'silver', 'khaki', 'maroon']);
const FALSE_NIGERIAN_FABRICS = new Set([
  'george', 'swiss voile', 'aso-oke', 'akwete', 'hollandais', 'cord lace',
  'french lace', 'beaded lace', 'ankara/wax print', 'adire', 'brocade',
  'sequin', 'crepe', 'wool blend', 'polyester blend',
]);
const PRICES: Record<string, { input: number; output: number }> = {
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-3.5-flash': { input: 0.75, output: 3.75 },
  'gemini-3.6-flash': { input: 0.75, output: 3.75 },
};

type Photo = { file: string; expected: string[]; plain: boolean };
const PHOTOS: Photo[] = [
  { file: 'plain-cotton-blouse.jpg', expected: ['cotton'], plain: true },
  { file: 'plain-cotton-tshirt.jpg', expected: ['cotton', 'jersey'], plain: true },
  { file: 'denim-jacket.jpg', expected: ['denim'], plain: true },
  { file: 'denim-jeans.jpg', expected: ['denim'], plain: true },
  { file: 'linen-dress.jpg', expected: ['linen', 'cotton'], plain: true },
  { file: 'linen-shirt.jpg', expected: ['linen', 'cotton'], plain: true },
  { file: 'knit-cardigan.jpg', expected: ['knit', 'wool'], plain: true },
  { file: 'knit-sweater.jpg', expected: ['knit', 'wool'], plain: true },
  { file: 'leather-skirt.jpg', expected: ['leather'], plain: true },
  { file: 'leather-jacket.jpg', expected: ['leather'], plain: true },
  { file: 'silk-blouse.jpg', expected: ['silk', 'satin'], plain: true },
  { file: 'silk-wrap-dress.jpg', expected: ['silk', 'satin'], plain: true },
  { file: 'satin-shirt.jpg', expected: ['satin', 'silk'], plain: true },
  { file: 'satin-slip-dress.jpg', expected: ['satin', 'silk'], plain: true },
  { file: 'nigerian-ankara-dress.jpg', expected: ['ankara/wax print'], plain: false },
  { file: 'nigerian-lace-blouse.jpg', expected: ['cord lace', 'lace', 'french lace', 'beaded lace'], plain: false },
  { file: 'nigerian-george-wrapper.jpg', expected: ['george', 'beaded lace', 'lace', 'brocade'], plain: false },
  { file: 'nigerian-aso-oke-agbada.jpg', expected: ['aso-oke'], plain: false },
];

const hash = (text: string | Buffer) => createHash('sha256').update(text).digest('hex');
const key = process.env.GEMINI_API_KEY;
if (!key) throw new Error('GEMINI_API_KEY is not configured; no generation call was made.');
if (!existsSync(OLD_PROMPT_PATH)) throw new Error(`Missing historical prompt asset: ${OLD_PROMPT_PATH}`);
const oldPrompt = readFileSync(OLD_PROMPT_PATH, 'utf8');
if (hash(oldPrompt) !== OLD_PROMPT_SHA256) throw new Error('Historical classifier prompt hash mismatch.');
if (hash(GEMINI_PROMPT) === OLD_PROMPT_SHA256) throw new Error('The current classifier prompt was expected to be widened.');
for (const photo of PHOTOS) {
  if (!existsSync(join(PHOTO_DIR, photo.file))) throw new Error(`Missing private test image: ${photo.file}`);
}

const models = getClassifierModelOrder();
const allAttempts: Record<string, unknown>[] = [];
const results: Record<string, any>[] = [];
// The first 72-call pass used the historical R-16b prompt as its "old" arm.
// Keep it inside the same authorised task budget while adding the correct
// pre-R-28 prompt control below.
const PRIOR_SPEND_USD = 0.0965871;
let spentUsd = PRIOR_SPEND_USD;
let reservedUsd = 0;
let stopForCap = false;

class BudgetCapError extends Error {
  readonly code = 'R28_BUDGET_CAP';
  constructor() {
    super('R-28 generation budget cap would be exceeded; stopping before provider generation.');
  }
}

function priceFor(model: string): { input: number; output: number } {
  const price = PRICES[model];
  if (!price) throw new Error(`No verified price configured for requested model ${model}.`);
  return price;
}

function makeTrace(photo: Photo, prompt: 'old' | 'new', run: number): ClassifierTrace {
  return {
    requestId: `r28-${photo.file.replace(/[^a-z0-9]/gi, '-')}-${prompt}-${run}`,
    recordAttempt(attempt: ClassifierAttemptLog) {
      const latest = allAttempts.at(-1);
      if (latest && latest.requestId === this.requestId) {
        latest.outcomeCode = attempt.outcomeCode;
        latest.finishReason = attempt.finishReason;
        latest.providerModelVersion = attempt.providerModelVersion ?? latest.providerModelVersion;
      }
    },
    setOutcomeCode(code) {
      const current = results.at(-1);
      if (current?.requestId === this.requestId) current.routeOutcome = code;
    },
  };
}

async function countInputTokens(model: string, body: Record<string, any>): Promise<number> {
  const response = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:countTokens`,
    { contents: body.contents },
    { timeout: 20_000, headers: { 'x-goog-api-key': key } },
  );
  const count = response.data?.totalTokens;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('Gemini countTokens returned no usable token count.');
  return count;
}

async function runPhoto(photo: Photo, promptName: 'old' | 'new', promptText: string, runNumber: number) {
  const trace = makeTrace(photo, promptName, runNumber);
  const image = readFileSync(join(PHOTO_DIR, photo.file)).toString('base64');
  const baseRequestBody = {
    contents: [{ parts: [{ text: promptText }, { inlineData: { mimeType: 'image/jpeg', data: image } }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.1, maxOutputTokens: 512 },
  };
  const requestId = trace.requestId;
  const callStart = Date.now();
  let raw: any;
  let classificationResult: any;
  let parseStatus = 'not_run';

  try {
    const run = await runGeminiClassifier({
      models,
      apiKey: key!,
      baseRequestBody,
      initialMaxOutputTokens: 512,
      deadlineAt: Date.now() + CLASSIFIER_TOTAL_DEADLINE_MS,
      trace,
      decode(response) {
        raw = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof raw !== 'string') {
          parseStatus = 'missing_text';
          return { kind: 'malformed_json' };
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw);
        } catch {
          parseStatus = 'malformed_json';
          return { kind: 'malformed_json' };
        }
        if (!isClassificationResponse(parsed)) {
          parseStatus = 'invalid_schema';
          return { kind: 'invalid', code: 'INVALID_SCHEMA' };
        }
        parseStatus = 'valid';
        if ((parsed as any).refused === true) return { kind: 'refused', value: parsed };
        return { kind: 'success', value: parsed };
      },
      dependencies: {
        async post(url, body, config) {
          const requestedModel = decodeURIComponent(url.match(/\/models\/([^:]+):generateContent/)?.[1] ?? '');
          if (!requestedModel) throw new Error('Could not read the requested Gemini model name.');
          const requestBody = body as Record<string, any>;
          const inputTokens = await countInputTokens(requestedModel, requestBody);
          const maximumOutput = Number(requestBody.generationConfig?.maxOutputTokens ?? 512);
          const price = priceFor(requestedModel);
          const reserve = inputTokens * price.input / 1_000_000 + maximumOutput * price.output / 1_000_000;
          if (spentUsd + reservedUsd + reserve > CAP_USD) throw new BudgetCapError();
          reservedUsd += reserve;
          const started = Date.now();
          try {
            const response = await axios.post(url, body, config);
            const usage = response.data?.usageMetadata ?? {};
            const input = Number(usage.promptTokenCount ?? inputTokens);
            const output = Number(usage.candidatesTokenCount ?? 0);
            const thoughts = Number(usage.thoughtsTokenCount ?? 0);
            const charged = input * price.input / 1_000_000 +
              (output + thoughts) * price.output / 1_000_000;
            reservedUsd -= reserve;
            spentUsd += charged;
            const record: Record<string, unknown> = {
              requestId, photo: photo.file, prompt: promptName, run: runNumber,
              requestedModel, servedModelVersion: response.data?.modelVersion ?? null,
              status: response.status, latencyMs: Date.now() - started,
              inputTokens: input, outputTokens: output, thoughtsTokenCount: thoughts,
              reserveUsd: reserve, estimatedCostUsd: charged,
            };
            allAttempts.push(record);
            return response;
          } catch (error: any) {
            const usage = error?.response?.data?.usageMetadata ?? {};
            const hasUsage = Number.isFinite(Number(usage.promptTokenCount));
            const input = hasUsage ? Number(usage.promptTokenCount) : inputTokens;
            const output = Number(usage.candidatesTokenCount ?? 0);
            const thoughts = Number(usage.thoughtsTokenCount ?? 0);
            const charged = hasUsage
              ? input * price.input / 1_000_000 + (output + thoughts) * price.output / 1_000_000
              : reserve;
            reservedUsd -= reserve;
            spentUsd += charged;
            allAttempts.push({
              requestId, photo: photo.file, prompt: promptName, run: runNumber,
              requestedModel, servedModelVersion: error?.response?.data?.modelVersion ?? null,
              status: error?.response?.status ?? null, latencyMs: Date.now() - started,
              inputTokens: input, outputTokens: output, thoughtsTokenCount: thoughts,
              reserveUsd: reserve, estimatedCostUsd: charged, errorCode: error?.code ?? 'PROVIDER_ERROR',
            });
            throw error;
          }
        },
        sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
        random: () => 0,
      },
    });
    const value = run.decision.kind === 'success' || run.decision.kind === 'refused'
      ? run.decision.value
      : undefined;
    if (value) {
      const processed = processGeminiResult(value as never);
      classificationResult = 'refused' in processed
        ? { refused: true, reason: processed.reason }
        : {
            category: processed.category, subType: processed.subType, fabric: processed.fabric ?? null,
            colorFamily: processed.colorFamily, accentColor: processed.accentColor ?? null,
          };
    }
    const row = {
      requestId, photo: photo.file, expectedFabric: photo.expected.join('|'), plainFabric: photo.plain,
      prompt: promptName, promptSha256: hash(promptText), run: runNumber,
      decision: run.decision.kind, routeOutcome: 'completed', parseStatus,
      final: classificationResult ?? null, latencyMs: Date.now() - callStart,
      requestedFinalModel: run.model, finishReason: run.finishReason,
    };
    results.push(row);
    return row;
  } catch (error: any) {
    const row = {
      requestId, photo: photo.file, expectedFabric: photo.expected.join('|'), plainFabric: photo.plain,
      prompt: promptName, promptSha256: hash(promptText), run: runNumber,
      decision: 'request_failed', routeOutcome: error?.code ?? 'PROVIDER_ERROR', parseStatus,
      rawResponseText: typeof raw === 'string' ? raw : null, final: null,
      latencyMs: Date.now() - callStart,
    };
    results.push(row);
    if (error?.code === 'R28_BUDGET_CAP') stopForCap = true;
    else console.warn(`R28 classifier request failed for ${photo.file} (${promptName}, run ${runNumber}).`);
    return row;
  }
}

function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function main() {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const onlyOld = process.argv.includes('--old-only');
  const prompts = onlyOld
    ? [{ name: 'old' as const, text: oldPrompt }]
    : [{ name: 'old' as const, text: oldPrompt }, { name: 'new' as const, text: GEMINI_PROMPT }];
  for (const photo of PHOTOS) {
    for (let runNumber = 1; runNumber <= 2; runNumber++) {
      for (const prompt of prompts) {
        await runPhoto(photo, prompt.name, prompt.text, runNumber);
        if (stopForCap) break;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      if (stopForCap) break;
    }
    if (stopForCap) break;
  }

  const csvRows = [
    ['photo', 'expected_fabric', 'plain_fabric', 'prompt', 'run', 'category', 'subtype', 'fabric',
      'colorFamily', 'accentColor', 'decision', 'parse_status', 'latency_ms'],
    ...results.map(row => [
      row.photo, row.expectedFabric, row.plainFabric, row.prompt, row.run,
      row.final?.category, row.final?.subType, row.final?.fabric, row.final?.colorFamily,
      row.final?.accentColor, row.decision, row.parseStatus, row.latencyMs,
    ]),
  ];
  const outputPrefix = onlyOld ? 'pre-r28-old' : 'regression';
  writeFileSync(join(OUTPUT_DIR, `${outputPrefix}.csv`), csvRows.map(row => row.map(csvEscape).join(',')).join('\n') + '\n');
  writeFileSync(join(OUTPUT_DIR, `${outputPrefix}-attempts.jsonl`), allAttempts.map(row => JSON.stringify(row)).join('\n') + '\n');
  const byKey = new Map(results.map(row => [`${row.photo}|${row.run}|${row.prompt}`, row]));
  const comparisons = PHOTOS.flatMap(photo => [1, 2].map(run => {
    const old = byKey.get(`${photo.file}|${run}|old`);
    const updated = byKey.get(`${photo.file}|${run}|new`);
    if (!old || !updated) return null;
    const oldResult = old.final ?? {};
    const newResult = updated.final ?? {};
    const colourChanged = oldResult.colorFamily !== newResult.colorFamily ||
      oldResult.accentColor !== newResult.accentColor;
    return {
      photo: photo.file, run, plainFabric: photo.plain,
      categoryChanged: oldResult.category !== newResult.category,
      subtypeChanged: oldResult.subType !== newResult.subType,
      fabricChanged: oldResult.fabric !== newResult.fabric,
      oldFabric: oldResult.fabric ?? null, newFabric: newResult.fabric ?? null,
      oldColorFamily: oldResult.colorFamily ?? null, newColorFamily: newResult.colorFamily ?? null,
      oldAccentColor: oldResult.accentColor ?? null, newAccentColor: newResult.accentColor ?? null,
      colourChanged,
      colourChangeUsesNewValue: !colourChanged || NEW_COLOURS.has(newResult.colorFamily) ||
        NEW_COLOURS.has(newResult.accentColor),
      falseNigerianFabric:
        photo.plain && FALSE_NIGERIAN_FABRICS.has(String(newResult.fabric ?? '').toLowerCase()),
    };
  })).filter(Boolean);
  if (!onlyOld) {
    writeFileSync(join(OUTPUT_DIR, 'comparisons.jsonl'), comparisons.map(row => JSON.stringify(row)).join('\n') + '\n');
    writeFileSync(join(OUTPUT_DIR, 'results.jsonl'), results.map(row => JSON.stringify(row)).join('\n') + '\n');
  } else {
    writeFileSync(join(OUTPUT_DIR, 'pre-r28-old-results.jsonl'), results.map(row => JSON.stringify(row)).join('\n') + '\n');
  }
  console.log(JSON.stringify({
    priorGenerationSpendUsd: PRIOR_SPEND_USD,
    oldPromptSha256: hash(oldPrompt),
    newPromptSha256: hash(GEMINI_PROMPT),
    modelsRequested: models,
    logicalRequestsCompleted: results.length,
    providerAttempts: allAttempts.length,
    parseFailures: results.filter(row => row.parseStatus !== 'valid' && row.decision !== 'request_failed').length,
    plainFalseNigerianLabels: comparisons.filter((row: any) => row.falseNigerianFabric).length,
    colourChangesToNonNewValues: comparisons.filter((row: any) => !row.colourChangeUsesNewValue).length,
    spendUsd: Number(spentUsd.toFixed(6)),
    capUsd: CAP_USD,
    stoppedForCap: stopForCap,
    output: OUTPUT_DIR,
  }, null, 2));
}

main().catch(error => {
  console.error(error instanceof BudgetCapError ? error.message : 'R28 regression harness failed before completion.');
  process.exitCode = 1;
});
