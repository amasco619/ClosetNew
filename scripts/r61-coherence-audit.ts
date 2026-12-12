import axios from "axios";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { EMPTY_AFFINITY } from "../constants/affinity";
import type { WardrobeItem } from "../constants/types";
import type { CheckLookBrief } from "../lib/checkLookGuard";
import type { JudgeAnswer, JudgePost } from "../server/checkLookJudge";

const SPEC_PATH = "attached_assets/R-61-prompt-for-Replit_1797074901898.md";
const OUTPUT_PATH = "docs/reports/r61-coherence/audit.csv";
const MAX_CALLS = 60;
const MAX_COST_USD = 0.20;
const INPUT_PRICE_PER_MILLION = 0.75;
const OUTPUT_PRICE_PER_MILLION = 3.75;
const PRICING_PROXY = "Gemini 3.6 Flash published rates through 2026-12-31";
const NON_R60_FLOOR_RULES = [
  "N1", "N2", "N3", "N4", "N5", "N6", "N7", "N8", "N9", "R6",
] as const;
const R60_SWITCHES = [
  "CHECK_LOOK_FLOOR_R60_HOT_WOOL_ENABLED",
  "CHECK_LOOK_FLOOR_R60_OWAMBE_WHITE_SNEAKERS_ENABLED",
  "CHECK_LOOK_FLOOR_R60_BUSINESS_JEANS_ENABLED",
  "CHECK_LOOK_FLOOR_R60_WORK_JEWELLERY_COUNT_ENABLED",
  "CHECK_LOOK_R60_CHURCH_CONTEXT_ENABLED",
  "CHECK_LOOK_COVERING_LAYER_GUARD_ENABLED",
  "CHECK_LOOK_ASK_CHURCH_DENOMINATION_SCOPE_ENABLED",
  "CHECK_LOOK_REASON_TEMPLATES_ENABLED",
  "CHECK_LOOK_REASON_AUDIT_ENABLED",
] as const;
const CLOSED_TEST_PROCESS_SWITCHES = {
  CHECK_LOOK_PRINT_COLOURS_ENABLED: "true",
  CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_ENABLED: "true",
  CHECK_LOOK_DECISIVE_MISSING_ASK_ENABLED: "true",
} as const;

function unwrapModule<T>(module: T): T {
  const wrapped = (module as T & { default?: unknown }).default;
  return wrapped && typeof wrapped === "object" ? wrapped as T : module;
}

function loadModule<T extends object>(module: Promise<T>): Promise<T> {
  return module.then(value => unwrapModule(value));
}

let vocabulary: typeof import("../shared/garmentVocabulary");
let profileModule: typeof import("../shared/profile-personalization");
let rotation: typeof import("../constants/outfitRotation");
let stylingWardrobe: typeof import("../lib/stylingWardrobe");
let stylingRelationships: typeof import("../lib/stylingRelationships");
let traditionalStyling: typeof import("../lib/traditionalStyling");
let nigerianStyling: typeof import("../lib/nigerianStyling/v1");
let judge: typeof import("../server/checkLookJudge");
let judgeInput: typeof import("../server/checkLookJudgeInput");
let floor: typeof import("../server/checkLookFloor");
let printColours: typeof import("../server/checkLookPrintColoursCantJudge");
let decisiveAsk: typeof import("../server/checkLookDecisiveMissingAsk");
let reasonTemplates: typeof import("../server/checkLookReasonTemplates");

async function loadProjectModules(): Promise<void> {
  for (const [name, value] of Object.entries(CLOSED_TEST_PROCESS_SWITCHES)) {
    process.env[name] = value;
  }
  for (const rule of NON_R60_FLOOR_RULES) {
    process.env[`CHECK_LOOK_FLOOR_${rule}_ENABLED`] = "true";
  }
  for (const name of R60_SWITCHES) process.env[name] = "false";
  process.env.CHECK_LOOK_ASK_FUNERAL_NEUTRAL_MAIN_COLOUR_ENABLED = "false";
  process.env.CHECK_LOOK_ASK_ASO_EBI_EVIDENCE_ENABLED = "false";

  [
    vocabulary,
    profileModule,
    rotation,
    stylingWardrobe,
    stylingRelationships,
    traditionalStyling,
    nigerianStyling,
    judge,
    judgeInput,
    floor,
    printColours,
    decisiveAsk,
    reasonTemplates,
  ] = await Promise.all([
    loadModule<typeof import("../shared/garmentVocabulary")>(import("../shared/garmentVocabulary")),
    loadModule<typeof import("../shared/profile-personalization")>(import("../shared/profile-personalization")),
    loadModule<typeof import("../constants/outfitRotation")>(import("../constants/outfitRotation")),
    loadModule<typeof import("../lib/stylingWardrobe")>(import("../lib/stylingWardrobe")),
    loadModule<typeof import("../lib/stylingRelationships")>(import("../lib/stylingRelationships")),
    loadModule<typeof import("../lib/traditionalStyling")>(import("../lib/traditionalStyling")),
    loadModule<typeof import("../lib/nigerianStyling/v1")>(import("../lib/nigerianStyling/v1")),
    loadModule<typeof import("../server/checkLookJudge")>(import("../server/checkLookJudge")),
    loadModule<typeof import("../server/checkLookJudgeInput")>(import("../server/checkLookJudgeInput")),
    loadModule<typeof import("../server/checkLookFloor")>(import("../server/checkLookFloor")),
    loadModule<typeof import("../server/checkLookPrintColoursCantJudge")>(
      import("../server/checkLookPrintColoursCantJudge"),
    ),
    loadModule<typeof import("../server/checkLookDecisiveMissingAsk")>(
      import("../server/checkLookDecisiveMissingAsk"),
    ),
    loadModule<typeof import("../server/checkLookReasonTemplates")>(
      import("../server/checkLookReasonTemplates"),
    ),
  ]);

  for (const rule of NON_R60_FLOOR_RULES) floor._testOverrides[rule] = true;
  for (const name of R60_SWITCHES) {
    if (name.startsWith("CHECK_LOOK_FLOOR_")) {
      const rule = name
        .replace("CHECK_LOOK_FLOOR_", "")
        .replace("_ENABLED", "")
        .replaceAll("_", "-");
      floor._testOverrides[rule as keyof typeof floor._testOverrides] = false;
    }
  }
}

type ItemRow = {
  wardrobe: string;
  itemKey: string;
  category: string;
  subtype: string;
  colour: string;
  fabric: string;
  pattern: string;
  fit: string;
  neckline: string;
  sleeve: string;
};

type Usage = {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
};

type AuditRow = Record<string, string | number | boolean>;

const result = {
  modelCalls: 0,
  estimatedCostUsd: 0,
  promptTokens: 0,
  outputTokens: 0,
  costBasis: new Set<string>(),
  modelVersions: new Set<string>(),
  suppressedRetries: 0,
};

type ActiveCall = {
  calls: number;
  upperBoundCost: number;
  usage?: Usage;
  status?: number;
  modelVersion?: string;
};
let activeCall: ActiveCall | undefined;

const providerPost: JudgePost = async (url, body, config) => {
  if (!activeCall) throw new Error("Unexpected provider request");
  if (activeCall.calls > 0) {
    result.suppressedRetries++;
    throw new Error("A second provider request was suppressed");
  }
  if (result.modelCalls >= MAX_CALLS) throw new Error("Model-call cap reached");
  activeCall.calls++;
  result.modelCalls++;
  try {
    const response = await axios.post(url, body, {
      ...config,
      validateStatus: () => true,
    });
    activeCall.status = response.status;
    const data = response.data as {
      modelVersion?: unknown;
      usageMetadata?: Usage;
    };
    if (typeof data?.modelVersion === "string") {
      activeCall.modelVersion = data.modelVersion;
      result.modelVersions.add(data.modelVersion);
    }
    if (data?.usageMetadata) activeCall.usage = data.usageMetadata;
    return { status: response.status, data: response.data };
  } catch {
    throw new Error("Provider request failed");
  }
};

function parseRows(source: string): ItemRow[] {
  const marker = "wardrobe,item_id,category,subtype,colour,fabric,pattern,fit,neckline,sleeve";
  const start = source.indexOf(marker);
  if (start < 0) throw new Error("The authored wardrobe table is missing.");
  return source.slice(start + marker.length).split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => /^[A-E]-/.test(line))
    .map(line => {
      const [wardrobe, itemKey, category, subtype, colour, fabric, pattern, fit, neckline, sleeve] =
        line.split(",");
      return { wardrobe, itemKey, category, subtype, colour, fabric, pattern, fit, neckline, sleeve };
    });
}

function validateRows(rows: ItemRow[]): void {
  const invalid: Array<{ wardrobe: string; item: string; field: string; value: string }> = [];
  const checks: Array<[keyof ItemRow, readonly string[]]> = [
    ["category", Object.keys(vocabulary.PICKER_SUBTYPES_BY_CATEGORY)],
    ["colour", vocabulary.PICKER_COLOURS],
    ["fabric", vocabulary.FABRIC_OPTIONS],
    ["pattern", vocabulary.PATTERNS],
    ["fit", vocabulary.FITS],
    ["neckline", vocabulary.NECKLINES],
    ["sleeve", vocabulary.SLEEVE_LENGTHS],
  ];
  for (const row of rows) {
    for (const [field, choices] of checks) {
      const value = row[field];
      if (value && !choices.includes(value)) {
        invalid.push({ wardrobe: row.wardrobe, item: row.itemKey, field, value });
      }
    }
    if (row.subtype &&
        !(vocabulary.PICKER_SUBTYPES_BY_CATEGORY as Record<string, readonly string[]>)[row.category]
          ?.includes(row.subtype)) {
      invalid.push({ wardrobe: row.wardrobe, item: row.itemKey, field: "subtype", value: row.subtype });
    }
  }
  if (rows.length !== 136 || invalid.length) {
    console.error(JSON.stringify({ rows: rows.length, invalid }, null, 2));
    throw new Error("Wardrobe validation failed; no model calls were made.");
  }
}

function makeWardrobes(rows: ItemRow[]) {
  const wardrobeNames = [...new Set(rows.map(row => row.wardrobe))];
  return new Map(wardrobeNames.map(name => {
    const items = rows.filter(row => row.wardrobe === name).map(row => ({
      id: `00000000-0000-4000-8000-${String(rows.indexOf(row) + 1).padStart(12, "0")}`,
      photoUri: "",
      category: row.category,
      subType: row.subtype,
      colorFamily: row.colour,
      ...(row.fabric ? { fabric: row.fabric } : {}),
      ...(row.pattern ? { pattern: row.pattern } : {}),
      ...(row.fit ? { fit: row.fit } : {}),
      ...(row.neckline ? { neckline: row.neckline } : {}),
      ...(row.sleeve ? { sleeveLength: row.sleeve } : {}),
      occasionTags: [],
      seasonTags: [],
      createdAt: "1970-01-01T00:00:00.000Z",
      auditKey: row.itemKey,
    })) as Array<WardrobeItem & { auditKey: string }>;
    return [name, items] as const;
  }));
}

function nigerianContext(scenario: string): "work" | "casual" | "event" | "traditional" {
  if (scenario === "work" || scenario === "interview") return "work";
  if (["event", "date-dressy", "wedding", "night-out"].includes(scenario)) return "event";
  if (scenario === "traditional-event") return "traditional";
  return "casual";
}

function itemSummary(
  outfit: { components: Array<{ matchedItemId?: string | null; subType: string; colorFamily: string }> },
  items: Array<WardrobeItem & { auditKey: string }>,
): string {
  return outfit.components.map(component => {
    const item = items.find(value => value.id === component.matchedItemId);
    if (!item) return `${component.subType} | ${component.colorFamily} | fabric unknown | pattern unknown`;
    return [
      item.auditKey,
      item.subType,
      item.colorFamily,
      item.fabric ?? "fabric unknown",
      item.pattern ?? "pattern unknown",
    ].join(" | ");
  }).join("; ");
}

function sameItemSet(a: { components: Array<{ matchedItemId?: string | null }> },
  b: { components: Array<{ matchedItemId?: string | null }> }): boolean {
  const left = a.components.map(item => item.matchedItemId).sort().join("|");
  const right = b.components.map(item => item.matchedItemId).sort().join("|");
  return left === right;
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell.length === 0) {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell.length || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

function classifyCause(row: Record<string, string>): string {
  const verdict = row.final_verdict;
  const context = row.context;
  const reason = row.reason.toLowerCase();
  if (verdict === "Works") return "";
  if (verdict === "no recommendation") return "No daily-engine recommendation";
  if (row.floor_rule_ids && row.judge_model_verdict !== verdict) {
    return `Floor changed verdict (${row.floor_rule_ids})`;
  }
  if (context === "church" && reason.includes("denomination")) {
    return "Church denomination unspecified";
  }
  if (context === "owambe" && /(add|missing|complete).*(headwrap|gele)/.test(reason)) {
    return "Traditional headwear missing";
  }
  if (context === "owambe") return "Traditional occasion styling mismatch";
  if (context === "interview") return "Interview register or formality mismatch";
  if (context === "date") return "Date outfit mismatch";
  if (context === "work" || context === "casual") return "Work or casual register mismatch";
  return `Judge returned ${verdict}`;
}

function reclassifyExistingCauses(): void {
  if (!existsSync(OUTPUT_PATH)) throw new Error("The audit.csv to update does not exist.");
  const parsed = parseCsv(readFileSync(OUTPUT_PATH, "utf8"));
  const headers = parsed.shift();
  if (!headers?.length) throw new Error("The audit.csv header is missing.");
  const causeIndex = headers.indexOf("cause");
  const verdictIndex = headers.indexOf("final_verdict");
  const contextIndex = headers.indexOf("context");
  const reasonIndex = headers.indexOf("reason");
  const floorIndex = headers.indexOf("floor_rule_ids");
  const modelVerdictIndex = headers.indexOf("judge_model_verdict");
  if ([causeIndex, verdictIndex, contextIndex, reasonIndex, floorIndex, modelVerdictIndex].some(i => i < 0)) {
    throw new Error("The audit.csv schema is incomplete.");
  }
  for (const row of parsed) {
    while (row.length < headers.length) row.push("");
    row[causeIndex] = classifyCause({
      context: row[contextIndex],
      final_verdict: row[verdictIndex],
      reason: row[reasonIndex],
      floor_rule_ids: row[floorIndex],
      judge_model_verdict: row[modelVerdictIndex],
    });
  }
  const output = [headers, ...parsed]
    .map(row => row.map(csvCell).join(","))
    .join("\n") + "\n";
  writeFileSync(OUTPUT_PATH, output);
}

function estimateCallCost(body: unknown): number {
  const inputTokens = Math.ceil(JSON.stringify(body).length / 3);
  return (inputTokens * INPUT_PRICE_PER_MILLION + 1024 * OUTPUT_PRICE_PER_MILLION) / 1_000_000;
}

function usageCost(call: ActiveCall): { cost: number; input: number; output: number; basis: string } {
  if (call.status !== 200) {
    return call.status === undefined
      ? { cost: call.upperBoundCost, input: 0, output: 0, basis: "conservative request upper bound" }
      : { cost: 0, input: 0, output: 0, basis: "provider non-200 response" };
  }
  const usage = call.usage;
  if (usage?.promptTokenCount !== undefined) {
    const input = usage.promptTokenCount;
    const output = usage.candidatesTokenCount !== undefined
      ? usage.candidatesTokenCount + (usage.thoughtsTokenCount ?? 0)
      : Math.max(0, (usage.totalTokenCount ?? input) - input);
    return {
      cost: (input * INPUT_PRICE_PER_MILLION + output * OUTPUT_PRICE_PER_MILLION) / 1_000_000,
      input, output, basis: "provider token usage",
    };
  }
  return { cost: call.upperBoundCost, input: 0, output: 0, basis: "conservative request upper bound" };
}

function makeBrief(context: string, timeOfDay?: "daytime" | "evening"): CheckLookBrief {
  if (context === "church") return { context: "church", denomination: "not-sure" };
  if (context === "owambe") return { context: "owambe", role: "guest", asoEbiGroupId: "none" };
  if (context === "date") return { context: "date", timeOfDay };
  if (context === "work" || context === "interview" || context === "casual") return { context };
  throw new Error(`Unsupported audit context: ${context}`);
}

async function main(): Promise<void> {
  await loadProjectModules();
  if (process.argv.includes("--reclassify-causes")) {
    reclassifyExistingCauses();
    console.log(`Updated cause labels in ${OUTPUT_PATH}; no model calls were made.`);
    return;
  }
  if (!judge.judgeEnabled() || process.env.JUDGE_ROLLOUT_PERCENT !== "100") {
    throw new Error("The judge is not enabled for the full rollout.");
  }

  const rows = parseRows(readFileSync(SPEC_PATH, "utf8"));
  validateRows(rows);
  if (existsSync(OUTPUT_PATH)) throw new Error("Refusing to overwrite an existing audit.csv.");
  const wardrobes = makeWardrobes(rows);
  const profile = profileModule.defaultProfile;
  const today = rotation.todayString();
  const affinity = EMPTY_AFFINITY;
  const constraints = judgeInput.profileJudgeConstraints(profile.constraints);
  const requestedModel = judge.judgeModel();
  const rowsOut: AuditRow[] = [];
  const switchValues: Record<string, boolean | string | number> = {
    CHECK_LOOK_JUDGE_ENABLED: true,
    JUDGE_ROLLOUT_PERCENT: 100,
    ...CLOSED_TEST_PROCESS_SWITCHES,
    ...Object.fromEntries(NON_R60_FLOOR_RULES.map(rule => [`CHECK_LOOK_FLOOR_${rule}_ENABLED`, true])),
    ...Object.fromEntries(R60_SWITCHES.map(name => [name, false])),
    CHECK_LOOK_REASON_TEMPLATES_ENABLED: false,
    CHECK_LOOK_REASON_AUDIT_ENABLED: false,
    CHECK_LOOK_ASK_FUNERAL_NEUTRAL_MAIN_COLOUR_ENABLED:
      process.env.CHECK_LOOK_ASK_FUNERAL_NEUTRAL_MAIN_COLOUR_ENABLED === "true",
    CHECK_LOOK_ASK_ASO_EBI_EVIDENCE_ENABLED:
      process.env.CHECK_LOOK_ASK_ASO_EBI_EVIDENCE_ENABLED === "true",
  };
  const switchCell = JSON.stringify(switchValues);
  const contexts = [
    { context: "work", scenario: "work" },
    { context: "church", scenario: "event" },
    { context: "owambe", scenario: "traditional-event" },
    { context: "casual", scenario: "casual" },
    { context: "date", scenario: "date-casual", timeOfDay: "daytime" as const },
    { context: "date", scenario: "date-dressy", timeOfDay: "evening" as const },
    { context: "interview", scenario: "interview" },
  ];

  for (const [wardrobeName, items] of wardrobes) {
    const plainItems = items as WardrobeItem[];
    const pool = rotation.generateOutfitPool(
      plainItems, profile, null, [], today, [], affinity, null, true,
    );
    const daily = rotation.applyDailyRotation(
      pool, { ...rotation.INITIAL_ROTATION_STATE }, today, new Set(), true, false,
    ).outfits;

    const traditionalBase = stylingWardrobe.projectWardrobeForStyling(plainItems, []);
    const traditionalInput = stylingRelationships.projectRelationshipsForStyling(traditionalBase);
    const traditional = traditionalStyling.buildStylingContextCandidates(
      traditionalInput, "traditional", profile, null, [], today, [], affinity, null, true,
    );
    const traditionalDaily = rotation.applyDailyRotation(
      traditional.pool, { ...rotation.INITIAL_ROTATION_STATE }, today, new Set(), true, false,
    ).outfits.filter(outfit => outfit.scenario === traditional.sourceScenario);
    const traditionalOutfits = traditionalStyling.asTraditionalOutfits(traditionalDaily);

    for (const entry of contexts) {
      const isTraditional = entry.context === "owambe";
      const candidates = isTraditional
        ? traditionalOutfits
        : daily.filter(outfit => outfit.scenario === entry.scenario);
      const styled = nigerianStyling.applyNigerianStylingV1(candidates, {
        wardrobe: plainItems,
        relationships: [],
        context: isTraditional ? "traditional" : nigerianContext(entry.scenario),
        headCoveringPreference: profile.constraints.headCoveringPreference,
      });
      const outfit = styled.outfits[0];
      const generatedTop = candidates[0];
      const filterApplied = Boolean(generatedTop && (
        !outfit || !sameItemSet(generatedTop, outfit)
      ));
      const engineScenario = isTraditional
        ? `traditional-event (source: ${traditional.sourceScenario ?? "wedding"})`
        : entry.context === "church" ? "event (reused)" : entry.scenario;

      if (!outfit) {
        rowsOut.push({
          wardrobe: wardrobeName,
          context: entry.context,
          engine_scenario: engineScenario,
          temperature_c: 24,
          dress_code: "",
          items: "",
          engine_explanation: "",
          judge_model_verdict: "not called",
          final_verdict: "no recommendation",
          reason: candidates.length
            ? "Nigerian Styling V1 removed or rejected all rotated candidates."
            : "The daily engine returned no candidate for this scenario.",
          floor_rule_ids: "",
          cause: candidates.length
            ? "Nigerian Styling V1 removed all candidates"
            : "No daily-engine recommendation",
          traditional_filter_applied: filterApplied,
          model_name: requestedModel,
          model_version: "not called",
          model_calls: 0,
          estimated_cost_usd: 0,
          switches_during_run: switchCell,
        });
        continue;
      }

      const itemIds = outfit.components.flatMap(component =>
        component.matchedItemId ? [component.matchedItemId] : [],
      );
      const brief = makeBrief(entry.context, entry.timeOfDay);
      const request = judgeInput.judgeRequestSchema.parse({
        selection: { itemIds, occasion: entry.scenario, temperatureC: 24 },
        brief,
      });
      const selected = plainItems.filter(item => itemIds.includes(item.id));
      const guard = judgeInput.judgeGuard(request, plainItems, [], constraints, true);
      const floorFacts = { request, items: plainItems, guard, constraints };
      const firedRules = floor.getCheckLookFloorRules(floorFacts);
      const printConditions = printColours.CHECK_LOOK_PRINT_COLOURS_CANT_JUDGE_ENABLED
        ? printColours.printColoursCantJudgeConditions(request, plainItems, [])
        : [];
    let modelAnswer: JudgeAnswer | undefined;
      let modelVerdict = "not called";
      let finalVerdict = "not judged";
      let reason = "";
      let callsForRow = 0;
      let costForRow = 0;
      let inputTokensForRow = 0;
      let outputTokensForRow = 0;

      if (printConditions.length) {
        reason = reasonTemplates.CHECK_LOOK_REASON_TEMPLATES_ENABLED
          ? reasonTemplates.templatedCheckLookReason("R37", brief, selected)
          : "We can't judge this without the print's colours.";
        finalVerdict = "Can't judge";
      } else {
        const exported = judgeInput.exportJudgeText(
          request, plainItems, [], constraints, guard, true,
        );
        const missingFacts = judge.missingFactsFromGuard(guard.missing);
        const body = judge.buildJudgeBody(
          exported + (missingFacts.length ? "" :
            "\nJudge the stated facts with your best non-Ask verdict; missing_fact must be null."),
          missingFacts.length > 0,
          missingFacts,
        );
        const upperBoundCost = estimateCallCost(body);
        if (result.modelCalls >= MAX_CALLS ||
            result.estimatedCostUsd + upperBoundCost > MAX_COST_USD) {
          reason = "Stopped before the provider request to stay within the call or cost cap.";
          finalVerdict = "not judged: cap reached";
        } else {
          const active: ActiveCall = { calls: 0, upperBoundCost };
          activeCall = active;
          try {
            modelAnswer = await judge.callCheckLookJudge(exported, {
              post: providerPost,
              model: requestedModel,
              timeoutMs: 30_000,
              missingFacts,
              context: entry.context,
              record: () => undefined,
            });
          } catch {
            reason = "The judge request failed; no automatic retry was sent.";
            finalVerdict = "not judged: provider error";
          } finally {
            activeCall = undefined;
            callsForRow = active.calls;
          }
          if (active.calls > 0) {
            const priced = usageCost(active);
            result.estimatedCostUsd += priced.cost;
            result.promptTokens += priced.input;
            result.outputTokens += priced.output;
            result.costBasis.add(priced.basis);
            costForRow = priced.cost;
            inputTokensForRow = priced.input;
            outputTokensForRow = priced.output;
          }
          if (modelAnswer) {
            modelVerdict = modelAnswer.result.verdict;
            const floored = floor.floorJudgeAnswer(modelAnswer, floorFacts);
            let finalAnswer = floored.answer;
            const decisive = decisiveAsk.decisiveMissingAsk(
              finalAnswer.result.verdict, brief, guard.missing,
              decisiveAsk.CHECK_LOOK_DECISIVE_MISSING_ASK_ENABLED, selected,
            );
            if (decisive) {
              finalAnswer = {
                ...finalAnswer,
                result: {
                  verdict: "Ask",
                  reason: reasonTemplates.CHECK_LOOK_REASON_TEMPLATES_ENABLED
                    ? reasonTemplates.templatedCheckLookReason("R40-ASO-EBI", brief, selected)
                    : decisiveAsk.DECISIVE_MISSING_ASK_REASON,
                  missing_fact: decisive.missingFact,
                },
              };
            }
            finalVerdict = finalAnswer.result.verdict;
            reason = finalAnswer.result.reason;
            const changedByFloor = floored.floored &&
              floored.answer.result.verdict !== modelAnswer.result.verdict;
            rowsOut.push({
              wardrobe: wardrobeName,
              context: entry.context,
              engine_scenario: engineScenario,
              temperature_c: 24,
              dress_code: "",
              items: itemSummary(outfit, items),
              engine_explanation: outfit.rationale ?? "",
              judge_model_verdict: modelVerdict,
              final_verdict: finalVerdict,
              reason,
              floor_rule_ids: floored.firedRules.join("|"),
              cause: classifyCause({
                context: entry.context,
                final_verdict: finalVerdict,
                reason,
                floor_rule_ids: floored.firedRules.join("|"),
                judge_model_verdict: modelVerdict,
              }),
              traditional_filter_applied: filterApplied,
              model_name: requestedModel,
              model_version: modelAnswer.modelVersion,
              model_calls: callsForRow,
              prompt_tokens: inputTokensForRow,
              output_tokens: outputTokensForRow,
              estimated_cost_usd: costForRow.toFixed(8),
              switches_during_run: switchCell,
            });
            continue;
          }
        }
      }

      rowsOut.push({
        wardrobe: wardrobeName,
        context: entry.context,
        engine_scenario: engineScenario,
        temperature_c: 24,
        dress_code: "",
        items: itemSummary(outfit, items),
        engine_explanation: outfit.rationale ?? "",
        judge_model_verdict: modelVerdict,
        final_verdict: finalVerdict,
        reason,
        floor_rule_ids: firedRules.join("|"),
        cause: printConditions.length
          ? `R37 print-colour preflight: ${printConditions.join("|")}`
          : classifyCause({
            context: entry.context,
            final_verdict: finalVerdict,
            reason,
            floor_rule_ids: firedRules.join("|"),
            judge_model_verdict: modelVerdict,
          }),
        traditional_filter_applied: filterApplied,
        model_name: requestedModel,
        model_version: "not returned",
        model_calls: callsForRow,
        prompt_tokens: inputTokensForRow,
        output_tokens: outputTokensForRow,
        estimated_cost_usd: costForRow.toFixed(8),
        switches_during_run: switchCell,
      });
    }
  }

  if (result.modelCalls > MAX_CALLS || result.estimatedCostUsd > MAX_COST_USD) {
    throw new Error("A model-call or cost cap was exceeded; refusing to write the report.");
  }
  const headers = [
    "wardrobe", "context", "engine_scenario", "temperature_c", "dress_code", "items",
    "engine_explanation", "judge_model_verdict", "final_verdict", "reason", "floor_rule_ids",
    "cause", "traditional_filter_applied", "model_name", "model_version", "model_calls",
    "prompt_tokens", "output_tokens",
    "estimated_cost_usd", "switches_during_run",
  ];
  const csv = [
    headers.join(","),
    ...rowsOut.map(row => headers.map(header => csvCell(row[header])).join(",")),
  ].join("\n") + "\n";
  mkdirSync("docs/reports/r61-coherence", { recursive: true });
  writeFileSync(OUTPUT_PATH, csv, { flag: "wx" });

  const verdictMix = Object.fromEntries(
    [...new Set(rowsOut.map(row => String(row.context)))].map(context => [
      context,
      Object.fromEntries(["Works", "Almost", "Rethink", "Ask", "Can't judge", "no recommendation",
        "not judged: provider error", "not judged: cap reached"].map(verdict => [
        verdict, rowsOut.filter(row => row.context === context && row.final_verdict === verdict).length,
      ]).filter(([, count]) => Number(count) > 0)),
    ]),
  );
  const causes = new Map<string, number>();
  for (const row of rowsOut) {
    const key = String(row.cause);
    if (!key) continue;
    causes.set(key, (causes.get(key) ?? 0) + 1);
  }
  console.log(JSON.stringify({
    output: OUTPUT_PATH,
    wardrobeItems: rows.length,
    rows: rowsOut.length,
    modelCalls: result.modelCalls,
    estimatedCostUsd: Number(result.estimatedCostUsd.toFixed(8)),
    pricingProxy: PRICING_PROXY,
    priceSource: "https://ai.google.dev/pricing?hl=en",
    promptTokens: result.promptTokens,
    outputTokens: result.outputTokens,
    costBasis: [...result.costBasis],
    modelVersions: [...result.modelVersions],
    suppressedRetries: result.suppressedRetries,
    verdictMix,
    commonCauses: [...causes].sort((a, b) => b[1] - a[1]).slice(0, 5),
    switches: switchValues,
    defaults: {
      formality: "effectiveFormality: subtype map, then recorded value, then 5",
      weight: "effectiveWeight: recorded value, then subtype map, then mid",
      warmth: "warmthBand left unset; no weather snapshot supplied to generation",
      rise: "left unset",
      accentColour: "left unset",
      metalTone: "left unset",
      occasionAndSeasonTags: "empty because the source table supplies neither",
    },
  }, null, 2));
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : "Audit failed.");
  process.exitCode = 1;
});
