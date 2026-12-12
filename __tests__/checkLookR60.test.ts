import assert from "node:assert/strict";
import test from "node:test";
import type { WardrobeItem } from "../constants/types";
import {
  CHECK_LOOK_ASK_CHURCH_DENOMINATION_SCOPE_ENABLED,
  CHECK_LOOK_FLOOR_R60_BUSINESS_JEANS_ENABLED,
  CHECK_LOOK_FLOOR_R60_HOT_WOOL_ENABLED,
  CHECK_LOOK_FLOOR_R60_OWAMBE_WHITE_SNEAKERS_ENABLED,
  CHECK_LOOK_FLOOR_R60_WORK_JEWELLERY_COUNT_ENABLED,
  _testOverrides as floorOverrides,
  churchDenominationAskIsInScope,
  floorJudgeAnswer,
  getCheckLookFloorRules,
} from "../server/checkLookFloor";
import {
  CHECK_LOOK_R60_CHURCH_CONTEXT_ENABLED,
  CHECK_LOOK_COVERING_LAYER_GUARD_ENABLED,
  _testOverrides as guardOverrides,
  guardCheckLook,
  isChurchGuardContext,
} from "../lib/checkLookGuard";
import {
  CHECK_LOOK_ASK_ASO_EBI_EVIDENCE_ENABLED,
  CHECK_LOOK_ASK_FUNERAL_NEUTRAL_MAIN_COLOUR_ENABLED,
  _testOverrides as askOverrides,
  decisiveMissingAsk,
} from "../server/checkLookDecisiveMissingAsk";
import {
  CHECK_LOOK_REASON_TEMPLATES_ENABLED,
  CHECK_LOOK_REASON_TEMPLATES,
  checkLookDressCodeLabel,
  checkLookOccasionLabel,
  renderCheckLookReason,
  templatedCheckLookReason,
  type CheckLookReasonTemplateId,
} from "../server/checkLookReasonTemplates";
import {
  CHECK_LOOK_REASON_AUDIT_ENABLED, logCheckLookReasonAudit,
} from "../server/checkLookReasonAudit";
import type { CheckLookRequest } from "../lib/checkLookGuard";
import type { JudgeAnswer } from "../server/checkLookJudge";

const okGuard = { pass: true, failures: [], missing: [] };

function item(
  id: string,
  category: string,
  subType: string,
  extra: Record<string, unknown> = {},
): WardrobeItem {
  return {
    id, category, subType, colorFamily: "navy", fabric: "cotton",
    photoUri: "", occasionTags: [], seasonTags: [], createdAt: "",
    ...extra,
  } as WardrobeItem;
}

function request(
  context: string,
  items: readonly WardrobeItem[],
  extras: Record<string, unknown> = {},
): CheckLookRequest {
  const briefExtras = extras.brief as Record<string, unknown> | undefined;
  return {
    selection: {
      itemIds: items.map(value => value.id),
      occasion: context,
      ...(extras.temperatureC !== undefined ? { temperatureC: extras.temperatureC } : {}),
    },
    brief: { context, ...(briefExtras ?? {}) } as CheckLookRequest["brief"],
    ...(extras.garmentFacts ? { garmentFacts: extras.garmentFacts } : {}),
  } as CheckLookRequest;
}

function floorFacts(req: CheckLookRequest, items: readonly WardrobeItem[], missing: string[] = []) {
  return { request: req, items, guard: { ...okGuard, missing } };
}

function answer(): JudgeAnswer {
  return {
    result: { verdict: "Works", reason: "Looks balanced.", missing_fact: null },
    modelVersion: "test", promptHash: "test",
  };
}

function clearOverrides() {
  for (const key of Object.keys(floorOverrides) as (keyof typeof floorOverrides)[]) {
    delete floorOverrides[key];
  }
  delete guardOverrides.coveringLayerGuard;
  delete guardOverrides.churchContextNarrowing;
  delete askOverrides.funeralNeutralMainColour;
  delete askOverrides.asoEbiEvidence;
}

test("each new floor switch is independently default-off", () => {
  assert.equal(CHECK_LOOK_FLOOR_R60_HOT_WOOL_ENABLED, false);
  assert.equal(CHECK_LOOK_FLOOR_R60_OWAMBE_WHITE_SNEAKERS_ENABLED, false);
  assert.equal(CHECK_LOOK_FLOOR_R60_BUSINESS_JEANS_ENABLED, false);
  assert.equal(CHECK_LOOK_FLOOR_R60_WORK_JEWELLERY_COUNT_ENABLED, false);
  assert.equal(CHECK_LOOK_COVERING_LAYER_GUARD_ENABLED, false);
  assert.equal(CHECK_LOOK_R60_CHURCH_CONTEXT_ENABLED, false);
  assert.equal(CHECK_LOOK_ASK_FUNERAL_NEUTRAL_MAIN_COLOUR_ENABLED, false);
  assert.equal(CHECK_LOOK_ASK_ASO_EBI_EVIDENCE_ENABLED, false);
  assert.equal(CHECK_LOOK_ASK_CHURCH_DENOMINATION_SCOPE_ENABLED, false);
  assert.equal(CHECK_LOOK_REASON_TEMPLATES_ENABLED, false);
  assert.equal(CHECK_LOOK_REASON_AUDIT_ENABLED, false);
  const blouse = item("wool", "top", "blouse", { fabric: "wool" });
  const req = request("work", [blouse], { temperatureC: 30 });
  assert.deepEqual(getCheckLookFloorRules(floorFacts(req, [blouse])), []);
  const original = answer();
  assert.strictEqual(floorJudgeAnswer(original, floorFacts(req, [blouse])).answer, original);
});

test("hot wool floor starts at 30°C and applies only when enabled", () => {
  clearOverrides();
  try {
    floorOverrides["R60-HOT-WOOL"] = true;
    const blouse = item("wool", "top", "blouse", { fabric: "wool" });
    const at29 = request("work", [blouse], { temperatureC: 29 });
    const at30 = request("interview", [blouse], { temperatureC: 30 });
    assert.equal(getCheckLookFloorRules(floorFacts(at29, [blouse])).includes("R60-HOT-WOOL"), false);
    assert.equal(getCheckLookFloorRules(floorFacts(at30, [blouse])).includes("R60-HOT-WOOL"), true);
    assert.equal(floorJudgeAnswer(answer(), floorFacts(at30, [blouse])).answer.result.verdict, "Almost");

    for (const fabric of ["wool blend", "tweed", "cashmere"]) {
      const nonWool = item(fabric, "top", "blouse", { fabric });
      const hotWeather = request("interview", [nonWool], { temperatureC: 30 });
      assert.equal(
        getCheckLookFloorRules(floorFacts(hotWeather, [nonWool])).includes("R60-HOT-WOOL"),
        false,
        `${fabric} must not trigger the wool-only rule`,
      );
    }
  } finally {
    clearOverrides();
  }
});

test("owambe white trainers and business jeans have separate floor switches", () => {
  clearOverrides();
  try {
    const trainers = item("trainers", "shoes", "sneakers", { colorFamily: "white" });
    const owambe = request("owambe", [trainers]);
    floorOverrides["R60-OWAMBE-WHITE-SNEAKERS"] = true;
    assert.equal(
      getCheckLookFloorRules(floorFacts(owambe, [trainers])).includes("R60-OWAMBE-WHITE-SNEAKERS"),
      true,
    );
    floorOverrides["R60-OWAMBE-WHITE-SNEAKERS"] = false;
    assert.equal(
      getCheckLookFloorRules(floorFacts(owambe, [trainers])).includes("R60-OWAMBE-WHITE-SNEAKERS"),
      false,
    );

    const jeans = item("jeans", "bottom", "jeans");
    const business = request("work", [jeans], { brief: { dressCode: "business" } });
    floorOverrides["R60-BUSINESS-JEANS"] = true;
    assert.equal(
      getCheckLookFloorRules(floorFacts(business, [jeans])).includes("R60-BUSINESS-JEANS"),
      true,
    );
  } finally {
    clearOverrides();
  }
});

test("work jewellery count excludes headwear and fires at four pieces", () => {
  clearOverrides();
  try {
    floorOverrides["R60-WORK-JEWELLERY-COUNT"] = true;
    const three = [
      item("earrings", "jewelry", "earrings"),
      item("ring", "jewelry", "ring"),
      item("necklace", "jewelry", "necklace"),
      item("gele", "jewelry", "gele"),
      item("watch", "jewelry", "watch"),
    ];
    const four = [...three, item("bracelet", "jewelry", "bracelet")];
    assert.equal(
      getCheckLookFloorRules(floorFacts(request("work", three), three))
        .includes("R60-WORK-JEWELLERY-COUNT"),
      false,
    );
    assert.equal(
      getCheckLookFloorRules(floorFacts(request("work", four), four))
        .includes("R60-WORK-JEWELLERY-COUNT"),
      true,
    );
  } finally {
    clearOverrides();
  }
});

test("covering layer guard accepts only sleeved selected outerwear at church", () => {
  clearOverrides();
  try {
    guardOverrides.coveringLayerGuard = true;
    const dress = item("dress", "dress", "midi-dress", { sleeveLength: "sleeveless" });
    const baseFacts = {
      [dress.id]: { hemPosition: "at-or-below-knee", backless: true, strapless: false },
    };
    const valid = item("blazer", "outerwear", "blazer", { sleeveLength: "long" });
    const validInput = {
      selection: { itemIds: [dress.id, valid.id], occasion: "church" },
      brief: { context: "church", denomination: "catholic" },
      items: [dress, valid], groups: [], garmentFacts: baseFacts,
    } as any;
    const validResult = guardCheckLook(validInput);
    assert.equal(validResult.failures.some(value => /sleeveless piece|backless piece/.test(value)), false);

    const invalid = item("invalid", "outerwear", "poncho", { sleeveLength: "long" });
    const invalidResult = guardCheckLook({
      ...validInput,
      selection: { itemIds: [dress.id, invalid.id], occasion: "church" },
      items: [dress, invalid],
    });
    assert.equal(invalidResult.failures.some(value => /sleeveless piece|backless piece/.test(value)), true);

    const unknown = item("unknown", "outerwear", "cardigan");
    const unknownResult = guardCheckLook({
      ...validInput,
      selection: { itemIds: [dress.id, unknown.id], occasion: "church" },
      items: [dress, unknown],
    });
    assert.equal(
      unknownResult.missing.includes("sleeve length for the selected covering layer"),
      true,
    );
    assert.equal(unknownResult.failures.some(value => /sleeveless piece|backless piece/.test(value)), false);

    const stole = item("stole", "jewelry", "stole");
    const stoleResult = guardCheckLook({
      ...validInput,
      selection: { itemIds: [dress.id, stole.id], occasion: "church" },
      items: [dress, stole],
    });
    assert.equal(stoleResult.failures.some(value => /sleeveless piece|backless piece/.test(value)), true);
  } finally {
    clearOverrides();
  }
});

test("the covering-layer switch leaves the funeral guard's existing cover behavior unchanged", () => {
  clearOverrides();
  try {
    guardOverrides.coveringLayerGuard = true;
    const dress = item("dress", "dress", "midi-dress", { sleeveLength: "sleeveless" });
    const stole = item("stole", "jewelry", "stole");
    const result = guardCheckLook({
      selection: { itemIds: [dress.id, stole.id], occasion: "funeral" },
      brief: {
        context: "funeral", venue: "place-of-worship", denomination: "catholic",
        announcedColours: { kind: "none" }, assignedGroupId: "none",
      },
      items: [dress, stole], groups: [],
      garmentFacts: {
        [dress.id]: { hemPosition: "at-or-below-knee", backless: true, strapless: false },
      },
    } as any);
    assert.equal(result.failures.some(value => /sleeveless piece|backless piece/.test(value)), false);
  } finally {
    clearOverrides();
  }
});

test("church context narrowing is OFF-compatible and limits scope only when enabled", () => {
  clearOverrides();
  try {
    const dress = item("dress", "dress", "midi-dress", { sleeveLength: "long" });
    const workAtWorship = request("work", [dress], {
      brief: { venue: "place-of-worship" },
      garmentFacts: { [dress.id]: { backOrStrapCoverage: "exposed-no-cover", sleeveLining: "sheer" } },
    });
    const funeral = request("funeral", [dress], {
      brief: { announcedColours: { kind: "none" }, assignedGroupId: "none" },
      garmentFacts: { [dress.id]: { backOrStrapCoverage: "exposed-no-cover", sleeveLining: "sheer" } },
    });
    const funeralAtWorship = request("funeral", [dress], {
      brief: {
        venue: "place-of-worship",
        announcedColours: { kind: "none" },
        assignedGroupId: "none",
      },
      garmentFacts: { [dress.id]: { backOrStrapCoverage: "exposed-no-cover", sleeveLining: "sheer" } },
    });

    // OFF matches the pre-R-60 scope: venue alone invokes church checks, and N2/N3 cover funerals.
    assert.equal(isChurchGuardContext(workAtWorship), true);
    const legacyGuard = guardCheckLook({
      ...workAtWorship, items: [dress], groups: [],
    } as any);
    assert.ok(legacyGuard.missing.includes("church denomination"));
    assert.deepEqual(
      getCheckLookFloorRules(floorFacts(workAtWorship, [dress], ["church denomination"])),
      ["N9"],
    );
    assert.deepEqual(getCheckLookFloorRules(floorFacts(funeral, [dress])), ["N2", "N3"]);

    guardOverrides.churchContextNarrowing = true;
    assert.equal(isChurchGuardContext(workAtWorship), false);
    const narrowedGuard = guardCheckLook({
      ...workAtWorship, items: [dress], groups: [],
    } as any);
    assert.equal(narrowedGuard.missing.includes("church denomination"), false);
    assert.deepEqual(
      getCheckLookFloorRules(floorFacts(workAtWorship, [dress], ["church denomination"])),
      [],
    );
    assert.deepEqual(getCheckLookFloorRules(floorFacts(funeral, [dress])), []);
    assert.deepEqual(
      getCheckLookFloorRules(floorFacts(funeralAtWorship, [dress], ["church denomination"])),
      ["N2", "N3", "N9"],
    );

    const namingMini = item("mini", "dress", "mini-dress");
    const naming = request("naming-ceremony", [namingMini]);
    assert.equal(getCheckLookFloorRules(floorFacts(naming, [namingMini])).includes("N1"), true);
  } finally {
    clearOverrides();
  }
});

test("narrowed Ask switches suppress unsupported funeral and aso-ebi prompts", () => {
  clearOverrides();
  try {
    const blackDress = item("black", "dress", "midi-dress", { colorFamily: "black" });
    const funeral = {
      context: "funeral", announcedColours: { kind: "not-sure" }, assignedGroupId: "none",
    } as any;
    askOverrides.funeralNeutralMainColour = true;
    assert.equal(
      decisiveMissingAsk("Works", funeral, ["announced funeral colours"], true, [blackDress]),
      null,
    );
    const blueDress = { ...blackDress, colorFamily: "blue" } as WardrobeItem;
    assert.equal(
      decisiveMissingAsk("Works", funeral, ["announced funeral colours"], true, [blueDress])?.missingFact,
      "announced_colours",
    );

    const asoEbi = {
      context: "owambe", role: "guest", asoEbiGroupId: "not-sure",
    } as any;
    askOverrides.asoEbiEvidence = true;
    assert.equal(decisiveMissingAsk("Works", asoEbi, ["assigned aso-ebi"], true, [blackDress]), null);
    const boldDress = { ...blackDress, colorFamily: "red" } as WardrobeItem;
    assert.equal(
      decisiveMissingAsk("Works", asoEbi, ["assigned aso-ebi"], true, [boldDress])?.missingFact,
      "assigned_set",
    );
    const laceDress = { ...blackDress, fabric: "french lace" } as WardrobeItem;
    assert.equal(
      decisiveMissingAsk("Works", asoEbi, ["assigned aso-ebi"], true, [laceDress])?.missingFact,
      "assigned_set",
    );
  } finally {
    clearOverrides();
  }
});

test("church denomination N9 asks only when the selected dress has a listed risk", () => {
  clearOverrides();
  try {
    floorOverrides.churchDenominationScope = true;
    const dress = item("dress", "dress", "midi-dress", { sleeveLength: "long" });
    const req = request("church", [dress], {
      brief: { denomination: "not-sure" },
      garmentFacts: { [dress.id]: { hemPosition: "at-or-below-knee", backless: false } },
    });
    assert.equal(churchDenominationAskIsInScope(req, [dress]), false);
    assert.equal(
      getCheckLookFloorRules(floorFacts(req, [dress], ["church denomination"])).includes("N9"),
      false,
    );
    const sleeveless = { ...dress, sleeveLength: "sleeveless" } as WardrobeItem;
    const risky = request("church", [sleeveless], {
      brief: { denomination: "not-sure" },
      garmentFacts: { [dress.id]: { hemPosition: "at-or-below-knee", backless: false } },
    });
    assert.equal(churchDenominationAskIsInScope(risky, [sleeveless]), true);
    const result = floorJudgeAnswer(answer(), floorFacts(risky, [sleeveless], ["church denomination"]));
    assert.equal(result.answer.result.verdict, "Ask");
    assert.equal(result.answer.result.missing_fact, "denomination");
  } finally {
    clearOverrides();
  }
});

test("reason templates render and the audit logs counts without reason text", () => {
  const templateIds = Object.keys(CHECK_LOOK_REASON_TEMPLATES) as CheckLookReasonTemplateId[];
  assert.ok(templateIds.includes("R37"));
  assert.ok(templateIds.includes("R40-FUNERAL-COLOURS"));
  assert.ok(templateIds.includes("R6-CHURCH-SLEEVE"));
  assert.ok(templateIds.includes("R6-PENTECOSTAL-MODESTY"));
  assert.ok(templateIds.includes("R60-HOT-WOOL"));
  assert.equal(checkLookOccasionLabel({ context: "traditional-wedding" } as any), "a traditional wedding");
  assert.equal(checkLookDressCodeLabel("black-tie"), "black tie");
  const namedDress = item("named-dress", "dress", "midi-dress", { colorFamily: "royal blue" });
  assert.equal(
    templatedCheckLookReason("R6-CHURCH-SLEEVE", { context: "church" } as any, [namedDress]),
    "The royal blue midi-dress is sleeveless for a church service: add a layer with sleeves.",
  );
  for (const id of templateIds) {
    const reason = renderCheckLookReason(id, {
      piece: "The blouse", pieceLower: "the blouse", occasion: "work",
      dressCode: "business", fabric: "wool", temperature: 30,
      count: 4,
    });
    assert.doesNotMatch(reason, /\{[^}]+\}/);
  }
  const blouse = item("blouse", "top", "blouse", {
    colorFamily: "navy", fabric: "wool", displayName: "Navy blouse",
  });
  const captured: string[] = [];
  const counts = logCheckLookReasonAudit(
    "Navy blouse for work in wool.", [blouse], { context: "work" } as any,
    true, line => captured.push(line),
  );
  assert.deepEqual(counts, {
    item_name_count: 1, colour_count: 1, fabric_count: 1, subtype_count: 1, occasion_count: 1,
  });
  assert.equal(captured.length, 1);
  assert.doesNotMatch(captured[0], /Navy blouse for work in wool/);
  assert.match(captured[0], /"event":"check_look_reason_audit"/);
});
