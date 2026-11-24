import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { prepareSet4bLook } from "./run-set4b-judge";
import { prepare as prepareSet5Look } from "./r35-set5";
import { buildJudgeBody } from "../server/checkLookJudge";
import { CHECK_LOOK_PROMPT } from "../server/checkLookPrompt";
import { CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_ENABLED } from "../server/checkLookPrintColoursCantJudge";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const set4Files = [...new Set([
  "set4a-run.jsonl", "set4a-r14-run.jsonl", "set4b-run.jsonl", "set4b-church-run.jsonl",
].map(file => JSON.parse(readFileSync(`docs/reports/judge-experiment/${file}`, "utf8")
  .split("\n").find(line => line && JSON.parse(line).type === "manifest")!).input))];
const bodyHashes: Record<string, string> = {};
let set4Bodies = 0;
for (const file of set4Files) {
  for (const look of JSON.parse(readFileSync(file, "utf8"))) {
    for (const stripped of [false, true]) {
      const prepared = prepareSet4bLook(look, stripped);
      const body = buildJudgeBody(prepared.text, true, prepared.missingFacts);
      bodyHashes[`set4/${file}/${look.look_id}/${stripped ? "fabric-stripped" : "full"}`] =
        hash(JSON.stringify(body));
      set4Bodies++;
    }
  }
}
assert.equal(set4Bodies, 108);

const set5Input = "attached_assets/set5-looks-structured-v2_1795298959991.json";
const source = JSON.parse(readFileSync(set5Input, "utf8"));
assert.equal(source.length, 35);
const runs = readFileSync("docs/reports/judge-experiment/r35/r35-run.jsonl", "utf8")
  .trim().split("\n").map(line => JSON.parse(line)).filter(row => row.type === "call" && row.run === 1);
let set5ArmBodies = 0;
for (const look of source) {
  for (const arm of [
    { name: "F", printColoursEnabled: false, prompt: CHECK_LOOK_PROMPT },
    {
      name: "D2", printColoursEnabled: true,
      prompt: readFileSync("attached_assets/judge-prompt-v2a-draft2_1795297656196.txt", "utf8"),
    },
  ]) {
    const prepared = prepareSet5Look(look, arm.printColoursEnabled);
    const body = buildJudgeBody(prepared.text, prepared.allowAsk, prepared.missingFacts);
    body.systemInstruction.parts[0].text = arm.prompt;
    const serializedBody = JSON.stringify(body);
    const recorded = runs.find(row => row.lookId === look.id && row.arm === arm.name);
    assert.ok(recorded, `R-35 baseline exists for ${look.id}/${arm.name}`);
    assert.equal(hash(serializedBody), recorded.payloadHash, `R-35 body unchanged for ${look.id}/${arm.name}`);
    bodyHashes[`set5/${look.id}/${arm.name}`] = hash(serializedBody);
    set5ArmBodies++;
  }
}
assert.equal(set5ArmBodies, 70);
console.log(JSON.stringify({
  cantJudgeSwitchEnabled: CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_ENABLED,
  set4Bodies,
  set5Looks: source.length,
  set5ArmBodies,
  bodyHashes,
}, null, 2));
