import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  prepare, preparePrintVariant, reviseApprovedInput, evaluationSchema,
  parseEvaluationResponse, reserveCost, canCall,
} from "./run-r27-probe";
import { buildJudgeBody, judgeSchema } from "../../../../server/checkLookJudge";
import { CHECK_LOOK_PROMPT } from "../../../../server/checkLookPrompt";

const original = JSON.parse(readFileSync("attached_assets/probe-looks-structured_1795182180445.json", "utf8"));
const revised = reviseApprovedInput(original);
const prepared = revised.map(prepare);

test("only the ten approved source values change; the original is not mutated", () => {
  const expected = structuredClone(original);
  const ids = ["O01", "O03", "O04", "O06", "O13", "O14", "O16", "P02", "P03"];
  for (const id of ids) {
    const look = expected.find((look: any) => look.id === id);
    look.items.find((item: any) => item.name === "skirt").name = "midi-skirt";
  }
  expected.find((look: any) => look.id === "A01").brief.dress_code = "smart-casual";
  assert.deepEqual(revised, expected);
  assert.equal(original.find((look: any) => look.id === "A01").brief.dress_code, "smart");
});

test("all 30 revised looks preserve their supplied item facts", () => {
  assert.equal(prepared.length, 30);
  for (const look of prepared) {
    assert.deepEqual(look.builderLosses, [], look.id);
    assert.equal(look.request.selection.itemIds.length, look.mapping.length);
  }
});

test("the generic-skirt production finding remains reproducible", () => {
  const look = prepare(original.find((look: any) => look.id === "O01"));
  assert.equal(look.builderLosses.length, 1);
  assert.match(look.builderLosses[0].exportedLine!, /Name: bottom; Colour: pink;/);
});

test("main user text is exactly exportJudgeText's production output", () => {
  for (const look of prepared) {
    const body = buildJudgeBody(look.text, true, look.missingFacts);
    assert.equal(body.contents[0].parts[0].text, look.text);
    assert.equal(body.systemInstruction.parts[0].text, CHECK_LOOK_PROMPT);
    assert.equal(body.generationConfig.temperature, 0);
    assert.equal(body.generationConfig.maxOutputTokens, 1024);
    assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, "minimal");
  }
});

test("the R-29 simulation changes only missing in the exported guard facts", () => {
  for (const id of ["P01", "P02", "P03"]) {
    const look = prepared.find((entry: any) => entry.id === id)!;
    const variant = preparePrintVariant(look);
    const lines = look.text.split("\n");
    const changed = variant.text.split("\n");
    assert.equal(changed.length, lines.length);
    assert.deepEqual(changed.map((line, index) => line === lines[index] ? null : index).filter(index => index !== null), [4]);
    assert.equal(changed[1], "Do not answer Ask because no allowed missing facts remain; set missing_fact to null.");
    assert.equal(variant.itemsBlock, look.itemsBlock);
    assert.deepEqual(variant.briefJson, look.briefJson);
    assert.deepEqual(variant.guard, { ...look.guard, missing: ["print_colours"] });
  }
  assert.throws(() => preparePrintVariant(prepared.find((look: any) => look.id === "O01")!));
});

test("evaluation schema extends the guard-scoped schema without mutating production", () => {
  const before = judgeSchema(true, []);
  const schema = evaluationSchema([]);
  assert.deepEqual(schema.properties.verdict.enum, ["Works", "Almost", "Rethink", "Ask"]);
  assert.deepEqual(schema.properties.missing_fact.enum, ["print_colours"]);
  assert.deepEqual(judgeSchema(true, []), before);
  assert.deepEqual(evaluationSchema(["assigned_set"]).properties.missing_fact.enum, ["assigned_set", "print_colours"]);
});

test("evaluation parsing accepts print_colours without overriding any verdict", () => {
  for (const verdict of ["Works", "Almost", "Rethink", "Ask"]) {
    const result = parseEvaluationResponse(JSON.stringify({
      verdict, reason: "A short reason", missing_fact: verdict === "Ask" ? "print_colours" : null,
    }), []);
    assert.equal(result?.verdict, verdict);
  }
  assert.equal(parseEvaluationResponse('{"verdict":"Ask","reason":"Question","missing_fact":"invented"}', []), null);
  assert.equal(parseEvaluationResponse('{"verdict":"Ask","reason":"Question","missing_fact":"assigned_set"}', []), null);
  assert.equal(parseEvaluationResponse('{"verdict":"Works","reason":"Fine","missing_fact":"print_colours"}', []), null);
});

test("production 15-word trimming is retained and malformed JSON is rejected", () => {
  const result = parseEvaluationResponse(JSON.stringify({
    verdict: "Works", reason: Array.from({ length: 17 }, (_, i) => `word${i}`).join(" "), missing_fact: null,
  }), []);
  assert.equal(result?.reason.split(" ").length, 15);
  assert.equal(result?.verdict, "Works");
  assert.equal(parseEvaluationResponse("not JSON", []), null);
});

test("cost reservation is conservative and never permits either approved cap to be exceeded", () => {
  const reserve = reserveCost(5000);
  assert.ok(reserve > (5000 * 0.75 + 1024 * 3.75) / 1_000_000);
  assert.equal(canCall(0.59, 5000, 0), false);
  assert.equal(canCall(0, 5000, 132), false);
  assert.equal(canCall(0, 5000, 131), true);
  assert.equal(canCall(0.60, 0, 0), false);
});

test("both attached system prompts are unchanged", () => {
  const sha = (text: string) => createHash("sha256").update(text).digest("hex");
  const frozen = readFileSync("attached_assets/judge-prompt-frozen-arm-b-v1_1795182167554.txt", "utf8");
  const candidate = readFileSync("attached_assets/judge-prompt-v2a-draft1_1795182167554.txt", "utf8");
  assert.equal(frozen, CHECK_LOOK_PROMPT);
  assert.equal(sha(frozen), "e1f1f2497b0227c93633747bc1c0273171bcae47631bc0a6927319c0bb412ebf");
  assert.equal(sha(candidate), "f88df75a358f60eb07bf9cd259280725ed5d9e7326fcf88060e19921c9e64d04");
});
