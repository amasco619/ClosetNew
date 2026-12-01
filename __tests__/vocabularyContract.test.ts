import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  ADDITIONAL_FABRICS, CLASSIFIER_COLOURS, CLASSIFIER_FABRIC_PROMPT_OPTIONS,
  CONSUMER_VOCABULARY_EXCEPTIONS,
  CLASSIFIER_COLOR_ALIASES, CLASSIFIER_FABRIC_ALIASES, CLASSIFIER_PATTERN_ALIASES,
  CLASSIFIER_PROMPT_SUBTYPE_EXCEPTIONS, CLASSIFIER_SUBTYPE_ALIASES,
  CLASSIFIER_PROMPT_SUBTYPES_BY_CATEGORY, CLASSIFIER_SUBTYPES_BY_CATEGORY,
  CONDITIONAL_FIELD_APPLICABILITY, CORE_GARMENT_CATEGORIES, FABRIC_OPTIONS,
  FABRIC_WEIGHTS, FIELD_CATEGORY_APPLICABILITY, FIXTURE_SUBTYPE_CATEGORY_EXCEPTIONS,
  FIELD_VALIDATION_EXCEPTIONS, FITS, FORMALITY_RANGE, GARMENT_CATEGORIES,
  JUDGE_COLOURS, JUDGE_FABRIC_DISPLAY_EXCEPTIONS, JUDGE_FABRIC_OPTIONS,
  JUDGE_ONLY_COLOURS, JUDGE_ONLY_FITS, JUDGE_ONLY_NECKLINES,
  JUDGE_COLOUR_ALIASES, JUDGE_ONLY_SUBTYPES, JUDGE_SUBTYPE_ALLOWLIST, MANUAL_ONLY_SUBTYPES, METAL_TONES, NECKLINES,
  MAX_PRINT_COLOURS, OCCASION_PICKER_OPTIONS, OCCASION_TAGS, ORIGINAL_FABRICS, PATTERNS,
  PATTERN_SCALES, PICKER_CLASSIFIER_SUBTYPE_EXCEPTIONS, PICKER_COLOURS,
  PICKER_SUBTYPES_BY_CATEGORY, RISES,
  SEASON_PICKER_OPTIONS, SEASON_TAGS, SEMANTIC_JSON_LAYOUT_EXCEPTIONS,
  SLEEVE_LENGTHS, TEXTILE_IDENTITIES,
  WARMTH_BANDS,
} from '../shared/garmentVocabulary';
import {
  ADDITIONAL_FABRICS as exportedAdditionalFabrics,
  FABRIC_OPTIONS as exportedFabricOptions,
  JUDGE_FABRIC_OPTIONS as exportedJudgeFabrics,
} from '../constants/fabricOptions';
import { COLOR_FAMILY_OPTIONS } from '../constants/colorFamilyOptions';
import { manualSubtypeOptions } from '../constants/manualSubtypeOptions';
import {
  ALL_FABRICS, ALL_FITS, ALL_FABRIC_WEIGHTS, ALL_NECKLINES, ALL_PATTERNS,
  ALL_PATTERN_SCALES, ALL_RISES, ALL_SEASONS, ALL_SLEEVES, ALL_WARMTHS,
} from '../constants/types';
import {
  GEMINI_PROMPT, VALID_CATEGORIES, VALID_COLOR_FAMILIES, VALID_FABRICS,
  VALID_FITS, VALID_NECKLINES, VALID_PATTERNS, VALID_PATTERN_SCALES, VALID_RISES,
  VALID_SLEEVE_LENGTHS, VALID_SUBTYPES_BY_CATEGORY, VALID_WARMTH_BANDS,
  isClassificationResponse,
} from '../server/classify-garment';
import { MULTI_ITEM_PROMPT } from '../server/classify-multi-item';
import {
  SAFE_JUDGE_COLOURS, SAFE_JUDGE_FABRICS, SAFE_JUDGE_FITS,
  SAFE_JUDGE_NECKLINES, SAFE_JUDGE_PATTERNS, SAFE_JUDGE_SLEEVES,
  SAFE_JUDGE_SUBTYPES,
} from '../server/checkLookJudgeInput';
import {
  recommendationSemanticsSchema, SEMANTIC_FIELDS, serializeRecommendationSemantics,
} from '../lib/wardrobeSemantics';
import type { Fabric, WardrobeItem } from '../constants/types';

type SameMembers<A, B> = [A] extends [B] ? [B] extends [A] ? true : false : false;
const fabricTypeIsCanonical: SameMembers<Fabric, (typeof FABRIC_OPTIONS)[number]> = true;
void fabricTypeIsCanonical;

assert.deepEqual(exportedFabricOptions, FABRIC_OPTIONS);
assert.deepEqual(exportedAdditionalFabrics, ADDITIONAL_FABRICS);
assert.deepEqual(exportedJudgeFabrics, JUDGE_FABRIC_OPTIONS);
assert.deepEqual(COLOR_FAMILY_OPTIONS, PICKER_COLOURS);
assert.deepEqual(JUDGE_COLOURS.filter(value => !(PICKER_COLOURS as readonly string[]).includes(value)), JUDGE_ONLY_COLOURS);
assert.deepEqual(
  new Set(JUDGE_FABRIC_OPTIONS.map(value => value.toLowerCase())),
  new Set(FABRIC_OPTIONS),
);
assert.ok(JUDGE_FABRIC_DISPLAY_EXCEPTIONS[0].values.every(value =>
  (JUDGE_FABRIC_OPTIONS as readonly string[]).includes(value)));
assert.deepEqual(ALL_FABRICS, ORIGINAL_FABRICS);
assert.deepEqual(ALL_FITS, FITS);
assert.deepEqual(ALL_PATTERNS, PATTERNS);
assert.deepEqual(ALL_PATTERN_SCALES, PATTERN_SCALES);
assert.deepEqual(ALL_FABRIC_WEIGHTS, FABRIC_WEIGHTS);
assert.deepEqual(ALL_NECKLINES, NECKLINES);
assert.deepEqual(ALL_SLEEVES, SLEEVE_LENGTHS);
assert.deepEqual(ALL_RISES, RISES);
assert.deepEqual(ALL_WARMTHS, WARMTH_BANDS);
assert.deepEqual(ALL_SEASONS, SEASON_TAGS);
assert.deepEqual(new Set(OCCASION_PICKER_OPTIONS), new Set(OCCASION_TAGS));
assert.deepEqual(new Set(SEASON_PICKER_OPTIONS), new Set(SEASON_TAGS));
assert.deepEqual(CONSUMER_VOCABULARY_EXCEPTIONS.map(exception => exception.consumer), [
  'classifier-colour-order', 'classifier-fabric-prompt-order', 'judge-colours',
  'judge-fabric-display', 'occasion-picker-order', 'season-picker-order',
]);
assert.equal(CLASSIFIER_PATTERN_ALIASES.ankara, 'wax-print');
for (const value of Object.values(CLASSIFIER_COLOR_ALIASES)) assert.ok((CLASSIFIER_COLOURS as readonly string[]).includes(value));
for (const value of Object.values(CLASSIFIER_FABRIC_ALIASES)) assert.ok((FABRIC_OPTIONS as readonly string[]).includes(value));
for (const value of Object.values(CLASSIFIER_PATTERN_ALIASES)) assert.ok((PATTERNS as readonly string[]).includes(value));
for (const value of Object.values(CLASSIFIER_SUBTYPE_ALIASES)) {
  assert.ok(Object.values(CLASSIFIER_SUBTYPES_BY_CATEGORY).flat().includes(value as never));
}
for (const value of Object.values(JUDGE_COLOUR_ALIASES)) {
  assert.ok((JUDGE_COLOURS as readonly string[]).includes(value));
}
assert.deepEqual(manualSubtypeOptions('jewelry', []), MANUAL_ONLY_SUBTYPES.jewelry);

assert.deepEqual([...VALID_CATEGORIES], GARMENT_CATEGORIES);
assert.deepEqual([...VALID_COLOR_FAMILIES], CLASSIFIER_COLOURS);
assert.deepEqual([...VALID_FABRICS], FABRIC_OPTIONS);
assert.deepEqual([...VALID_PATTERNS], PATTERNS);
assert.deepEqual([...VALID_PATTERN_SCALES], PATTERN_SCALES);
assert.deepEqual([...VALID_FITS], FITS);
assert.deepEqual([...VALID_NECKLINES], NECKLINES);
assert.deepEqual([...VALID_SLEEVE_LENGTHS], SLEEVE_LENGTHS);
assert.deepEqual([...VALID_RISES], RISES);
assert.deepEqual([...VALID_WARMTH_BANDS], WARMTH_BANDS);
for (const category of GARMENT_CATEGORIES) {
  assert.deepEqual(VALID_SUBTYPES_BY_CATEGORY[category], CLASSIFIER_SUBTYPES_BY_CATEGORY[category]);
  assert.ok(CLASSIFIER_PROMPT_SUBTYPES_BY_CATEGORY[category].every(value =>
    GEMINI_PROMPT.includes(`"${value}"`)), `single classifier prompt must list ${category} subtypes`);
  assert.ok(PICKER_SUBTYPES_BY_CATEGORY[category].every(value =>
    value.length > 0), `picker subtypes for ${category} must be non-empty`);
}
const pickerClassifierExceptions = new Map(
  PICKER_CLASSIFIER_SUBTYPE_EXCEPTIONS.map(exception => [exception.category, exception]),
);
for (const category of GARMENT_CATEGORIES) {
  const picker = PICKER_SUBTYPES_BY_CATEGORY[category] as readonly string[];
  const classifier = CLASSIFIER_SUBTYPES_BY_CATEGORY[category] as readonly string[];
  const declared = pickerClassifierExceptions.get(category as never);
  assert.deepEqual(picker.filter(value => !classifier.includes(value)), declared?.pickerOnly ?? [],
    `${category} picker-only subtypes must be explicitly declared`);
  assert.deepEqual(classifier.filter(value => !picker.includes(value)), declared?.classifierOnly ?? [],
    `${category} classifier-only subtypes must be explicitly declared`);
}
for (const category of GARMENT_CATEGORIES) {
  const prompt = CLASSIFIER_PROMPT_SUBTYPES_BY_CATEGORY[category] as readonly string[];
  const validator = CLASSIFIER_SUBTYPES_BY_CATEGORY[category] as readonly string[];
  const exception = CLASSIFIER_PROMPT_SUBTYPE_EXCEPTIONS.find(value =>
    value.promptCategory === category || value.validatorCategory === category);
  const promptOnly = prompt.filter(value => !validator.includes(value));
  const validatorOnly = validator.filter(value => !prompt.includes(value));
  assert.deepEqual(promptOnly, exception?.promptCategory === category ? [exception.value] : [],
    `${category} prompt-only subtypes must be explicitly declared`);
  assert.deepEqual(validatorOnly, exception?.validatorCategory === category ? [exception.value] : [],
    `${category} validator-only subtypes must be explicitly declared`);
}
assert.ok(FABRIC_OPTIONS.every(value => GEMINI_PROMPT.includes(`"${value}"`)));
for (const values of [
  GARMENT_CATEGORIES, CLASSIFIER_COLOURS, PATTERNS, PATTERN_SCALES, FITS,
  NECKLINES, SLEEVE_LENGTHS, RISES, WARMTH_BANDS,
]) {
  assert.ok(values.every(value => GEMINI_PROMPT.includes(`"${value}"`)),
    'single classifier prompt must contain all central option values');
}
assert.ok(CLASSIFIER_FABRIC_PROMPT_OPTIONS.every(value => MULTI_ITEM_PROMPT.includes(`"${value}"`)));
for (const values of [GARMENT_CATEGORIES, CLASSIFIER_COLOURS, CLASSIFIER_FABRIC_PROMPT_OPTIONS]) {
  assert.ok(values.every(value => MULTI_ITEM_PROMPT.includes(`"${value}"`)),
    'multi-item classifier prompt must contain all central option values');
}
assert.ok(PATTERNS.every(value => MULTI_ITEM_PROMPT.includes(`"${value}"`)));
assert.ok(PATTERN_SCALES.every(value => MULTI_ITEM_PROMPT.includes(`"${value}"`)));
assert.ok(FITS.every(value => MULTI_ITEM_PROMPT.includes(`"${value}"`)));
assert.ok(NECKLINES.every(value => MULTI_ITEM_PROMPT.includes(`"${value}"`)));
assert.ok(SLEEVE_LENGTHS.every(value => MULTI_ITEM_PROMPT.includes(`"${value}"`)));
assert.ok(RISES.every(value => MULTI_ITEM_PROMPT.includes(`"${value}"`)));
assert.ok(WARMTH_BANDS.every(value => MULTI_ITEM_PROMPT.includes(`"${value}"`)));
assert.equal(isClassificationResponse({ category: 'top', subType: 'blouse' }), true,
  'parser continues tolerating missing neckline and sleeve length despite prompt wording');
assert.match(GEMINI_PROMPT, /neckline \(required for top and dress/);
assert.match(GEMINI_PROMPT, /sleeveLength \(required for top and dress/);
assert.deepEqual(SAFE_JUDGE_COLOURS, JUDGE_COLOURS);
assert.deepEqual(SAFE_JUDGE_FABRICS, JUDGE_FABRIC_OPTIONS);
assert.deepEqual(SAFE_JUDGE_FITS, [...FITS, ...JUDGE_ONLY_FITS]);
assert.deepEqual(SAFE_JUDGE_NECKLINES, [...NECKLINES, ...JUDGE_ONLY_NECKLINES]);
assert.deepEqual(SAFE_JUDGE_PATTERNS, PATTERNS);
assert.deepEqual(SAFE_JUDGE_SLEEVES, SLEEVE_LENGTHS);
assert.deepEqual([...new Set(SAFE_JUDGE_SUBTYPES)], JUDGE_SUBTYPE_ALLOWLIST);
assert.deepEqual(CLASSIFIER_PROMPT_SUBTYPE_EXCEPTIONS.map(value => value.value), ['windbreaker']);
for (const value of JUDGE_ONLY_SUBTYPES) {
  assert.ok(SAFE_JUDGE_SUBTYPES.includes(value));
  assert.ok(!(Object.values(PICKER_SUBTYPES_BY_CATEGORY).flat() as readonly string[]).includes(value));
}
for (const value of Object.values(MANUAL_ONLY_SUBTYPES).flat()) {
  assert.ok(SAFE_JUDGE_SUBTYPES.includes(value));
}
assert.deepEqual(FIELD_CATEGORY_APPLICABILITY.metalTone, ['jewelry', 'bag', 'shoes']);
assert.deepEqual(FIELD_CATEGORY_APPLICABILITY.textileIdentity, []);
assert.deepEqual(FIELD_CATEGORY_APPLICABILITY.fit, CORE_GARMENT_CATEGORIES);
assert.deepEqual(FIELD_CATEGORY_APPLICABILITY.weight, CORE_GARMENT_CATEGORIES);
assert.deepEqual(FIELD_CATEGORY_APPLICABILITY.fabric, [...CORE_GARMENT_CATEGORIES, 'jewelry']);
assert.deepEqual(FIELD_CATEGORY_APPLICABILITY.neckline, ['top', 'dress', 'outerwear']);
assert.deepEqual(FIELD_CATEGORY_APPLICABILITY.sleeveLength, FIELD_CATEGORY_APPLICABILITY.neckline);
assert.deepEqual(FIELD_CATEGORY_APPLICABILITY.rise, ['bottom']);
assert.deepEqual(FIELD_CATEGORY_APPLICABILITY.warmthBand, ['outerwear']);
assert.deepEqual(CONDITIONAL_FIELD_APPLICABILITY.textileAccessorySubtypes, ['stole', 'gele', 'headwrap', 'head-scarf']);
assert.deepEqual(FIXTURE_SUBTYPE_CATEGORY_EXCEPTIONS.judgeOnly, {
  abaya: 'dress', trainers: 'shoes', 'low heels': 'shoes',
});
assert.deepEqual(FIXTURE_SUBTYPE_CATEGORY_EXCEPTIONS.manualOnly, { hijab: 'jewelry' });
assert.equal(FORMALITY_RANGE.min, 1);
assert.equal(FORMALITY_RANGE.max, 10);
assert.deepEqual(FIELD_VALIDATION_EXCEPTIONS.map(value => value.field), ['accentColor']);

for (const [field, values] of Object.entries({
  weight: FABRIC_WEIGHTS, neckline: NECKLINES, sleeveLength: SLEEVE_LENGTHS, rise: RISES,
  warmthBand: WARMTH_BANDS, metalTone: METAL_TONES, textileIdentity: TEXTILE_IDENTITIES,
})) {
  for (const value of values) assert.equal(recommendationSemanticsSchema.safeParse({ [field]: value }).success, true);
}
for (const value of SEASON_TAGS) {
  assert.equal(recommendationSemanticsSchema.safeParse({ seasonTags: [value] }).success, true);
}
for (const value of PICKER_COLOURS) {
  assert.equal(recommendationSemanticsSchema.safeParse({ printColors: [value] }).success, true);
}
assert.equal(recommendationSemanticsSchema.safeParse({
  printColors: PICKER_COLOURS.slice(0, MAX_PRINT_COLOURS + 1),
}).success, false);
assert.ok(SEMANTIC_FIELDS.includes('textileIdentity'));
assert.doesNotMatch(readFileSync('app/add-item.tsx', 'utf8'), /textileIdentity/,
  'textile identity stays out of the user-facing item form');

const migrationDirectory = resolve('supabase/migrations');
const orderedMigrationFiles = readdirSync(migrationDirectory)
  .filter(file => file.endsWith('.sql')).sort();
const orderedMigrations = orderedMigrationFiles.map(file => ({
  file, sql: readFileSync(join(migrationDirectory, file), 'utf8'),
}));

function valuesFromConstraint(sql: string, constraint: string, column: string): string[] | undefined {
  const safeConstraint = constraint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const safeColumn = column.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = sql.match(new RegExp(
    `CONSTRAINT\\s+${safeConstraint}\\s+CHECK\\s*\\(\\s*${safeColumn}\\s+IN\\s*\\(([\\s\\S]*?)\\)\\s*\\)`,
  ));
  if (!match) return undefined;
  return [...match[1].matchAll(/'((?:''|[^'])*)'/g)].map(value => value[1].replaceAll("''", "'"));
}

function latestConstraintValues(constraint: string, column: string): string[] {
  let found: string[] | undefined;
  for (const migration of orderedMigrations) {
    found = valuesFromConstraint(migration.sql, constraint, column) ?? found;
  }
  assert.ok(found, `ordered SQL migrations must define ${constraint}`);
  return found;
}

const firstFabricConstraint = orderedMigrations
  .map(migration => valuesFromConstraint(migration.sql, 'wardrobe_items_fabric_check', 'fabric'))
  .find(Boolean);
assert.ok(firstFabricConstraint);
assert.deepEqual([...firstFabricConstraint].sort(), [...ORIGINAL_FABRICS].sort());
assert.deepEqual(latestConstraintValues('wardrobe_items_fabric_check', 'fabric'), FABRIC_OPTIONS);
assert.deepEqual(latestConstraintValues('wardrobe_items_fit_check', 'fit'), FITS);
assert.deepEqual(latestConstraintValues('wardrobe_items_pattern_check', 'pattern'), PATTERNS);
assert.deepEqual(latestConstraintValues('wardrobe_items_pattern_scale_check', 'pattern_scale'), PATTERN_SCALES);

function latestSemanticsValidator(): string {
  let latest = '';
  for (const migration of orderedMigrations) {
    const matches = [...migration.sql.matchAll(
      /CREATE OR REPLACE FUNCTION public\.valid_wardrobe_recommendation_semantics\(value jsonb\)[\s\S]*?\$\$;/g,
    )];
    if (matches.length) latest = matches[matches.length - 1][0];
  }
  assert.ok(latest, 'ordered migrations must define the recommendation semantics validator');
  return latest;
}

function stringArray(source: string): string[] {
  return [...source.matchAll(/'((?:''|[^'])*)'/g)].map(value => value[1].replaceAll("''", "'"));
}

const sqlSemanticsValidator = latestSemanticsValidator();
function sqlCaseArray(field: string): string[] {
  const escaped = field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = sqlSemanticsValidator.match(new RegExp(`WHEN '${escaped}' THEN ARRAY\\[([\\s\\S]*?)\\]`));
  assert.ok(match, `SQL semantics validator must define ${field}`);
  return stringArray(match[1]);
}
assert.deepEqual(sqlCaseArray('seasonTags'), SEASON_TAGS);
assert.deepEqual(sqlCaseArray('printColors'), PICKER_COLOURS);
assert.deepEqual(sqlCaseArray('weight'), FABRIC_WEIGHTS);
assert.deepEqual(sqlCaseArray('neckline'), NECKLINES);
assert.deepEqual(sqlCaseArray('sleeveLength'), SLEEVE_LENGTHS);
assert.deepEqual(sqlCaseArray('rise'), RISES);
assert.deepEqual(sqlCaseArray('warmthBand'), WARMTH_BANDS);
assert.deepEqual(sqlCaseArray('metalTone'), METAL_TONES);
assert.deepEqual(sqlCaseArray('textileIdentity'), TEXTILE_IDENTITIES);
assert.match(sqlSemanticsValidator,
  new RegExp(`number_value < ${FORMALITY_RANGE.min} OR number_value > ${FORMALITY_RANGE.max}`));
assert.match(sqlSemanticsValidator,
  new RegExp(`jsonb_array_length\\(value->field\\) > \\(CASE WHEN field = 'printColors' THEN ${MAX_PRINT_COLOURS}`));
const sqlSemanticKeys = sqlSemanticsValidator.match(/value - ARRAY\[([\s\S]*?)\]\s*<>\s*'\{\}'::jsonb/);
assert.ok(sqlSemanticKeys);
assert.deepEqual(stringArray(sqlSemanticKeys[1]).sort(), Object.keys(recommendationSemanticsSchema.shape).sort());
const sqlConfirmedFields = sqlSemanticsValidator.match(/ELSE ARRAY\[([\s\S]*?)\]\s+END;/);
assert.ok(sqlConfirmedFields);
assert.deepEqual(stringArray(sqlConfirmedFields[1]).sort(), [...SEMANTIC_FIELDS].sort());
const semanticFieldsOutsideJson = SEMANTIC_FIELDS.filter(field =>
  !Object.prototype.hasOwnProperty.call(recommendationSemanticsSchema.shape, field));
assert.deepEqual(semanticFieldsOutsideJson.sort(),
  [...SEMANTIC_JSON_LAYOUT_EXCEPTIONS[0].fields].sort());

const appFormSource = readFileSync('app/add-item.tsx', 'utf8');
const blueprintSource = readFileSync('constants/wardrobeBlueprint.ts', 'utf8');
const appContextSource = readFileSync('contexts/AppContext.tsx', 'utf8');
const sharedVocabularySource = readFileSync('shared/garmentVocabulary.ts', 'utf8');
assert.doesNotMatch(sharedVocabularySource, /from ['"]react(?:-native)?['"]/);
assert.doesNotMatch(sharedVocabularySource, /(?:\.png|\.jpe?g|\.webp)\b/i);
assert.match(appFormSource, /OCCASION_PICKER_OPTIONS/);
assert.match(appFormSource, /SEASON_PICKER_OPTIONS/);
assert.match(appFormSource, /METAL_TONES/);
assert.match(appFormSource, /GARMENT_CATEGORIES\.map/);
assert.match(appFormSource, /CORE_GARMENT_CATEGORIES/);
assert.match(appFormSource, /CONDITIONAL_FIELD_APPLICABILITY\.textileAccessorySubtypes/);
assert.match(appFormSource, /CONDITIONAL_FIELD_APPLICABILITY\.materialOnlyCategories/);
assert.match(appFormSource, /appliesToCategory\('neckline', category\)/);
assert.match(appFormSource, /appliesToCategory\('sleeveLength', category\)/);
assert.match(appFormSource, /appliesToCategory\('rise', category\)/);
assert.match(appFormSource, /appliesToCategory\('warmthBand', category\)/);
assert.match(appFormSource, /appliesToCategory\('metalTone', category\)/);
assert.match(blueprintSource, /PICKER_SUBTYPES_BY_CATEGORY/);
assert.match(appContextSource, /BLUEPRINT_SUBTYPES_BY_CATEGORY/);
const guestSyncSource = readFileSync('lib/guestWardrobeSync.ts', 'utf8');
assert.match(guestSyncSource, /recommendation_semantics:\s*serializeRecommendationSemantics\(item\)/);
const guestSemantic = {
  textileIdentity: 'lace-swiss-voile',
} as Partial<WardrobeItem>;
const guestSerialized = JSON.parse(JSON.stringify(serializeRecommendationSemantics(guestSemantic)));
assert.equal(guestSerialized.textileIdentity, 'lace-swiss-voile');

type FixtureSourceItem = Record<string, unknown> & { name?: string };
type FixtureLook = { id?: string; look_id?: string; items: FixtureSourceItem[] };
type FixtureException = {
  set: string;
  look: string;
  item: string;
  itemIndex: number;
  field: string;
  value: string;
  reason: string;
};

// Fixture labels map to the same category/subtype interpretation used for the
// prior Set 4–6 preflights. Generic "top", "dress" and "bag" labels intentionally
// carry only category; confirmed co-ord labels expand into their member garments.
const fixtureNameMappings: Record<string, Array<{ category: string; subType?: string }>> = {
  bag: [{ category: 'bag' }],
  blouse: [{ category: 'top', subType: 'blouse' }],
  bracelet: [{ category: 'jewelry', subType: 'bracelet' }],
  boots: [{ category: 'shoes', subType: 'boots' }],
  blazer: [{ category: 'outerwear', subType: 'blazer' }],
  clutch: [{ category: 'bag', subType: 'clutch' }],
  coat: [{ category: 'outerwear', subType: 'coat' }],
  dress: [{ category: 'dress' }],
  earrings: [{ category: 'jewelry', subType: 'earrings' }],
  flats: [{ category: 'shoes', subType: 'flats' }],
  gele: [{ category: 'jewelry', subType: 'gele' }],
  gown: [{ category: 'dress', subType: 'gown' }],
  heels: [{ category: 'shoes', subType: 'heels' }],
  jeans: [{ category: 'bottom', subType: 'jeans' }],
  'iro and buba': [{ category: 'dress', subType: 'iro-and-buba' }],
  loafers: [{ category: 'shoes', subType: 'loafers' }],
  necklace: [{ category: 'jewelry', subType: 'necklace' }],
  pumps: [{ category: 'shoes', subType: 'pumps' }],
  ring: [{ category: 'jewelry', subType: 'ring' }],
  sandals: [{ category: 'shoes', subType: 'sandals' }],
  shirt: [{ category: 'top', subType: 'shirt' }],
  skirt: [{ category: 'bottom', subType: 'midi-skirt' }],
  sneakers: [{ category: 'shoes', subType: 'sneakers' }],
  stilettos: [{ category: 'shoes', subType: 'stilettos' }],
  sweater: [{ category: 'top', subType: 'sweater' }],
  't-shirt': [{ category: 'top', subType: 't-shirt' }],
  top: [{ category: 'top' }],
  tote: [{ category: 'bag', subType: 'tote' }],
  trousers: [{ category: 'bottom', subType: 'trousers' }],
  watch: [{ category: 'jewelry', subType: 'watch' }],
  'top and skirt set': [
    { category: 'top' }, { category: 'bottom', subType: 'midi-skirt' },
  ],
  'top and trousers set': [
    { category: 'top' }, { category: 'bottom', subType: 'trousers' },
  ],
  'lace top and skirt set': [
    { category: 'top' }, { category: 'bottom', subType: 'midi-skirt' },
  ],
  abaya: [{ category: 'dress', subType: 'abaya' }],
  trainers: [{ category: 'shoes', subType: 'trainers' }],
  'low heels': [{ category: 'shoes', subType: 'low heels' }],
  hijab: [{ category: 'jewelry', subType: 'hijab' }],
};

export function lintGarmentFixtures(
  fixtures: Array<{ set: string; looks: FixtureLook[] }>,
): FixtureException[] {
  const exceptions: FixtureException[] = [];
  const add = (set: string, look: FixtureLook, item: FixtureSourceItem, itemIndex: number,
    field: string, value: string, reason: string) => {
    exceptions.push({
      set,
      look: String(look.id ?? look.look_id ?? ''),
      item: String(item.name ?? item.subType ?? item.subtype ?? itemIndex),
      itemIndex,
      field,
      value,
      reason,
    });
  };
  const pickerSubtypes = new Set<string>(Object.values(PICKER_SUBTYPES_BY_CATEGORY).flat());
  const classifierSubtypes = new Set<string>(Object.values(CLASSIFIER_SUBTYPES_BY_CATEGORY).flat());
  const manualSubtypes = new Set<string>(Object.values(MANUAL_ONLY_SUBTYPES).flat());
  const judgeSubtypes = new Set<string>(JUDGE_ONLY_SUBTYPES);
  const categoryNames = new Set<string>(GARMENT_CATEGORIES);
  const pickerColours = new Set(PICKER_COLOURS.map(value => value.toLowerCase()));
  const appFabrics = new Set(FABRIC_OPTIONS.map(value => value.toLowerCase()));
  const appPatterns = new Set<string>(PATTERNS);
  const appPatternScales = new Set<string>(PATTERN_SCALES);
  const appFits = new Set<string>(FITS);
  const appNecklines = new Set<string>(NECKLINES);
  const appSleeves = new Set<string>(SLEEVE_LENGTHS);
  const patternAliases = new Map(Object.entries(CLASSIFIER_PATTERN_ALIASES));

  for (const fixture of fixtures) {
    for (const look of fixture.looks) {
      for (const [itemIndex, item] of look.items.entries()) {
        const lookId = String(look.id ?? look.look_id ?? '');
        const name = String(item.name ?? item.subType ?? item.subtype ?? item.category ?? '').trim().toLowerCase();
        const explicitCategory = item.category;
        const mappings = fixtureNameMappings[name] ??
          (typeof explicitCategory === 'string' ? [{ category: explicitCategory }] : undefined);
        if (!mappings) throw new Error(`${fixture.set} ${lookId}: missing name/category mapping for ${name || '(empty)'}`);
        for (const mapping of mappings) {
          const category = typeof explicitCategory === 'string' ? explicitCategory : mapping.category;
          if (!categoryNames.has(category)) {
            add(fixture.set, look, item, itemIndex, 'category', category, 'outside canonical categories');
          }
          const explicitSubtype = item.subType ?? item.subtype;
          const subtype = typeof explicitSubtype === 'string' ? explicitSubtype : mapping.subType;
          if (subtype) {
            const pickerForCategory = (PICKER_SUBTYPES_BY_CATEGORY as Record<string, readonly string[]>)[category] ?? [];
            if (manualSubtypes.has(subtype)) {
              add(fixture.set, look, item, itemIndex, 'subType', subtype, 'manual-only; classifier has no matching subtype');
              const requiredCategory = (FIXTURE_SUBTYPE_CATEGORY_EXCEPTIONS.manualOnly as Record<string, string>)[subtype];
              if (requiredCategory && category !== requiredCategory) {
                add(fixture.set, look, item, itemIndex, 'subType', subtype, `manual-only subtype belongs under ${requiredCategory}`);
              }
            } else if (judgeSubtypes.has(subtype) || !pickerForCategory.includes(subtype)) {
              add(fixture.set, look, item, itemIndex, 'subType', subtype,
                judgeSubtypes.has(subtype) ? 'judge-only; not offered by the app'
                  : pickerSubtypes.has(subtype) ? 'picker subtype belongs to another category'
                    : classifierSubtypes.has(subtype) ? 'classifier-only; not offered by the app'
                      : 'not offered by the app');
              const requiredCategory = (FIXTURE_SUBTYPE_CATEGORY_EXCEPTIONS.judgeOnly as Record<string, string>)[subtype];
              if (requiredCategory && category !== requiredCategory) {
                add(fixture.set, look, item, itemIndex, 'subType', subtype, `judge-only subtype belongs under ${requiredCategory}`);
              }
            }
          }

          const rawColour = item.colour ?? item.color ?? item.colorFamily ?? item.color_family ?? item.primary_color;
          if (typeof rawColour === 'string' && !pickerColours.has(rawColour.toLowerCase())) {
            add(fixture.set, look, item, itemIndex, 'colorFamily', rawColour, 'judge-only colour; not offered by the picker');
          }
          const rawAccentColour = item.accent_colour ?? item.accentColor ?? item.accent_color;
          if (typeof rawAccentColour === 'string' && !pickerColours.has(rawAccentColour.toLowerCase())) {
            add(fixture.set, look, item, itemIndex, 'accentColor', rawAccentColour,
              'outside picker colours; accentColor schema remains bounded free text');
          }
          const rawPattern = item.pattern;
          if (typeof rawPattern === 'string') {
            const normalized = patternAliases.get(rawPattern.toLowerCase()) ?? rawPattern;
            if (!appPatterns.has(normalized)) add(fixture.set, look, item, itemIndex, 'pattern', rawPattern, 'outside canonical patterns');
          }
          const rawFabric = item.fabric;
          if (typeof rawFabric === 'string' && !appFabrics.has(rawFabric.toLowerCase())) {
            add(fixture.set, look, item, itemIndex, 'fabric', rawFabric, 'outside app FABRIC_OPTIONS');
          }
          const rawFit = item.fit;
          if (typeof rawFit === 'string' && !appFits.has(rawFit)) {
            add(fixture.set, look, item, itemIndex, 'fit', rawFit,
              JUDGE_ONLY_FITS.includes(rawFit as never) ? 'judge-only fit' : 'outside canonical fit values');
          }
          const rawNeckline = item.neckline;
          if (typeof rawNeckline === 'string' && !appNecklines.has(rawNeckline)) {
            add(fixture.set, look, item, itemIndex, 'neckline', rawNeckline,
              JUDGE_ONLY_NECKLINES.includes(rawNeckline as never) ? 'judge-only neckline' : 'outside canonical neckline values');
          }
          const rawSleeves = item.sleeves ?? item.sleeveLength;
          if (typeof rawSleeves === 'string' && !appSleeves.has(rawSleeves)) {
            add(fixture.set, look, item, itemIndex, 'sleeveLength', rawSleeves, 'outside canonical sleeve values');
          }
          const rawScale = item.pattern_scale ?? item.patternScale;
          if (typeof rawScale === 'string' && !appPatternScales.has(rawScale)) {
            add(fixture.set, look, item, itemIndex, 'patternScale', rawScale, 'outside canonical pattern scales');
          }
          const rawWeight = item.weight ?? item.fabricWeight ?? item.fabric_weight;
          if (typeof rawWeight === 'string' && !(FABRIC_WEIGHTS as readonly string[]).includes(rawWeight)) {
            add(fixture.set, look, item, itemIndex, 'weight', rawWeight, 'outside canonical weight values');
          }
          const rawRise = item.rise;
          if (typeof rawRise === 'string' && !(RISES as readonly string[]).includes(rawRise)) {
            add(fixture.set, look, item, itemIndex, 'rise', rawRise, 'outside canonical rise values');
          }
          const rawWarmth = item.warmthBand ?? item.warmth;
          if (typeof rawWarmth === 'string' && !(WARMTH_BANDS as readonly string[]).includes(rawWarmth)) {
            add(fixture.set, look, item, itemIndex, 'warmthBand', rawWarmth, 'outside canonical warmth values');
          }
          const rawMetalTone = item.metal_tone ?? item.metalTone;
          if (typeof rawMetalTone === 'string' && !(METAL_TONES as readonly string[]).includes(rawMetalTone)) {
            add(fixture.set, look, item, itemIndex, 'metalTone', rawMetalTone, 'outside canonical metal tones');
          }
          const rawTextileIdentity = item.textile_identity ?? item.textileIdentity;
          if (typeof rawTextileIdentity === 'string' &&
              !(TEXTILE_IDENTITIES as readonly string[]).includes(rawTextileIdentity)) {
            add(fixture.set, look, item, itemIndex, 'textileIdentity', rawTextileIdentity, 'outside canonical textile identities');
          }
          for (const field of ['occasionTags', 'seasonTags'] as const) {
            const rawValues = field === 'occasionTags'
              ? item.occasion_tags ?? item.occasionTags
              : item.season_tags ?? item.seasonTags;
            const validValues = field === 'occasionTags' ? OCCASION_TAGS : SEASON_TAGS;
            if (Array.isArray(rawValues)) {
              for (const value of rawValues) {
                if (typeof value === 'string' && !(validValues as readonly string[]).includes(value)) {
                  add(fixture.set, look, item, itemIndex, field, value, `outside canonical ${field}`);
                }
              }
            }
          }
          const rawFormality = item.formalityLevel ?? item.formality_level ?? item.formality;
          if (typeof rawFormality === 'number' &&
              (!Number.isInteger(rawFormality) || rawFormality < FORMALITY_RANGE.min || rawFormality > FORMALITY_RANGE.max)) {
            add(fixture.set, look, item, itemIndex, 'formalityLevel', String(rawFormality), 'outside canonical formality range');
          }
          const rawPrintColours = item.print_colours ?? item.printColors;
          if (Array.isArray(rawPrintColours)) {
            for (const colour of rawPrintColours) {
              if (typeof colour === 'string' && !pickerColours.has(colour.toLowerCase())) {
                add(fixture.set, look, item, itemIndex, 'printColors', colour, 'outside picker colour values');
              }
            }
          }
        }
      }
    }
  }
  for (const exception of exceptions) console.log(`fixture_vocabulary_exception ${JSON.stringify(exception)}`);
  return exceptions;
}

const fixtureExceptions = lintGarmentFixtures([
  {
    set: 'Set 4A',
    looks: JSON.parse(readFileSync('attached_assets/looks4a_v2_1794442011359.json', 'utf8')),
  },
  {
    set: 'Set 4B',
    looks: JSON.parse(readFileSync('attached_assets/looks4b_1794695292968.json', 'utf8')),
  },
  {
    set: 'Set 5',
    looks: JSON.parse(readFileSync('attached_assets/set5-looks-structured-v2_1795298959991.json', 'utf8')),
  },
  {
    set: 'Set 6',
    looks: JSON.parse(readFileSync('attached_assets/set6-looks-structured-v3_1795891790866.json', 'utf8')),
  },
]);
const fixtureExceptionKey = (exception: FixtureException) =>
  [exception.set, exception.look, exception.item, exception.itemIndex, exception.field, exception.value].join('|');
const KNOWN_FIXTURE_EXCEPTION_KEYS = [
  'Set 4A|W1-C|camisole|1|colorFamily|champagne',
  'Set 4A|W1-D|t-shirt|1|neckline|round',
  'Set 4A|W2-A|abaya|0|neckline|round',
  'Set 4A|W2-A|abaya|0|subType|abaya',
  'Set 4A|W2-A|hijab|1|subType|hijab',
  'Set 4A|W2-B|abaya|0|colorFamily|emerald',
  'Set 4A|W2-B|abaya|0|neckline|round',
  'Set 4A|W2-B|abaya|0|subType|abaya',
  'Set 4A|W2-C|hijab|1|colorFamily|lilac',
  'Set 4A|W2-C|hijab|1|subType|hijab',
  'Set 4A|W2-C|kaftan|0|colorFamily|lilac',
  'Set 4A|W2-C|kaftan|0|neckline|round',
  'Set 4A|W3-A|trench|3|colorFamily|stone',
  'Set 4A|W3-B|midi-dress|0|neckline|round',
  'Set 4A|W3-C|mini-dress|0|neckline|round',
  'Set 4A|W3-D|midi-dress|0|colorFamily|royal blue',
  'Set 4A|W3-D|midi-dress|0|neckline|round',
  'Set 4A|W4-A|low heels|1|subType|low heels',
  'Set 4A|W4-B|gele|1|colorFamily|lilac',
  'Set 4A|W4-B|iro-and-buba|0|colorFamily|lilac',
  'Set 4A|W4-D|flats|1|colorFamily|tan',
  'Set 4A|W5-A|linen-set|0|subType|linen-set',
  'Set 4A|W5-A|sandals|1|colorFamily|tan',
  'Set 4A|W5-B|t-shirt|2|neckline|round',
  'Set 4A|W5-C|maxi-dress|0|colorFamily|emerald',
  'Set 4A|W5-D|maxi-dress|0|colorFamily|ivory',
  'Set 4A|W5-D|trainers|1|subType|trainers',
  'Set 4A|W6-B|trainers|2|subType|trainers',
  'Set 4A|W6-C|gele|1|colorFamily|royal blue',
  'Set 4A|W6-C|maxi-dress|0|colorFamily|royal blue',
  'Set 4A|W6-C|maxi-dress|0|neckline|round',
  'Set 4A|W6-D|sandals|1|colorFamily|tan',
  'Set 4B|B01|gele|1|colorFamily|lilac',
  'Set 4B|B01|iro-and-buba|0|colorFamily|lilac',
  'Set 4B|B03|maxi-dress|0|colorFamily|emerald',
  'Set 4B|B04|midi-dress|0|neckline|round',
  'Set 4B|B05|midi-dress|0|colorFamily|royal blue',
  'Set 4B|B05|midi-dress|0|neckline|round',
  'Set 4B|B08|gele|1|colorFamily|wine',
  'Set 4B|B08|iro-and-buba|0|colorFamily|wine',
  'Set 4B|B09|blouse|1|neckline|round',
  'Set 4B|B09|gele|2|colorFamily|wine',
  'Set 4B|B09|wrapper|0|colorFamily|wine',
  'Set 4B|B10|midi-dress|0|neckline|round',
  'Set 4B|B11|mini-dress|0|neckline|round',
  'Set 4B|B12|flats|1|colorFamily|tan',
  'Set 4B|B12|midi-dress|0|neckline|round',
  'Set 4B|B13|midi-dress|0|colorFamily|emerald',
  'Set 4B|B13|midi-dress|0|neckline|round',
  'Set 4B|B14|mini-dress|0|neckline|round',
  'Set 4B|B15|kaftan|0|neckline|round',
  'Set 4B|B16|kaftan|0|neckline|round',
  'Set 4B|B17|blouse|1|colorFamily|champagne',
  'Set 4B|B18|maxi-dress|0|neckline|round',
  'Set 4B|B19|linen-set|0|subType|linen-set',
  'Set 4B|B20|slip-dress|0|colorFamily|emerald',
  'Set 4B|B21|t-shirt|1|neckline|round',
  'Set 4B|B22|crop-top|1|neckline|round',
  'Set 4B|B23|gown|0|colorFamily|emerald',
  'Set 4B|B25|bodycon-dress|0|neckline|round',
  'Set 4B|B26|sandals|1|colorFamily|tan',
  'Set 4B|B27|midi-dress|0|neckline|round',
  'Set 4B|B28|midi-dress|0|neckline|round',
  'Set 4B|B29|t-shirt|1|neckline|round',
  'Set 4B|B30|gele|1|colorFamily|lilac',
  'Set 4B|B30|iro-and-buba|0|colorFamily|lilac',
  'Set 5|L02|pumps|2|colorFamily|nude',
  'Set 5|L04|blouse|0|colorFamily|royal blue',
  'Set 5|L07|shirt|0|colorFamily|emerald',
  'Set 5|L07|pumps|2|colorFamily|nude',
  'Set 5|L07|bag|3|colorFamily|tan',
  'Set 5|L09|pumps|2|colorFamily|nude',
  'Set 5|L09|bag|3|colorFamily|tan',
  'Set 5|L12|blouse|0|colorFamily|royal blue',
  'Set 5|L13|pumps|2|colorFamily|nude',
  'Set 5|L14|skirt|1|colorFamily|wine',
  'Set 5|L15|bag|3|colorFamily|tan',
  'Set 5|L19|bag|3|colorFamily|tan',
  'Set 5|L26|heels|1|colorFamily|nude',
  'Set 5|L30|bag|2|colorFamily|tan',
  'Set 5|L35|bag|3|colorFamily|tan',
  'Set 6|L03|flats|1|colorFamily|tan',
  'Set 6|L03|bag|2|colorFamily|tan',
  'Set 6|L04|dress|0|fabric|viscose',
  'Set 6|L07|dress|0|colorFamily|emerald',
  'Set 6|L08|stilettos|1|fabric|metallic',
  'Set 6|L10|pumps|2|colorFamily|nude',
  'Set 6|L12|flats|1|colorFamily|nude',
  'Set 6|L12|bag|2|colorFamily|tan',
  'Set 6|L13|dress|0|colorFamily|emerald',
  'Set 6|L15|flats|2|colorFamily|nude',
  'Set 6|L15|bag|3|colorFamily|tan',
  'Set 6|L20|gown|0|colorFamily|wine',
  'Set 6|L20|gele|1|colorFamily|wine',
  'Set 6|L20|heels|2|fabric|metallic',
  'Set 6|L20|clutch|3|fabric|beaded',
  'Set 6|L21|gown|0|colorFamily|emerald',
  'Set 6|L21|heels|2|fabric|metallic',
  'Set 6|L21|clutch|3|fabric|beaded',
  'Set 6|L22|bag|2|colorFamily|tan',
  'Set 6|L23|flats|2|fabric|metallic',
  'Set 6|L27|pumps|2|colorFamily|nude',
  'Set 6|L27|bag|3|colorFamily|tan',
  'Set 6|L28|bag|3|colorFamily|tan',
  'Set 6|L30|pumps|2|colorFamily|neon',
  'Set 6|L33|sneakers|2|fabric|canvas',
  'Set 6|L33|bag|3|colorFamily|tan',
  'Set 6|L37|heels|1|fabric|metallic',
  'Set 6|L37|clutch|2|fabric|metallic',
  'Set 6|L41|sneakers|2|fabric|canvas',
  'Set 6|L42|heels|1|colorFamily|nude',
].sort();
assert.deepEqual(fixtureExceptions.map(fixtureExceptionKey).sort(), KNOWN_FIXTURE_EXCEPTION_KEYS,
  'fixture vocabulary exceptions must match the explicit Set 4–6 allowlist exactly');

const serverReadme = readFileSync('server/README.md', 'utf8');
for (const value of FABRIC_OPTIONS) assert.ok(serverReadme.includes(`\`${value}\``), `README must document ${value}`);
for (const value of PATTERNS) assert.ok(serverReadme.includes(`\`${value}\``), `README must document ${value}`);

function namedBlock(source: string, name: string, opening: '{' | '['): string {
  const declaration = source.search(new RegExp(`(?:const|let)\\s+${name}\\b`));
  assert.notEqual(declaration, -1, `frozen engine source must contain ${name}`);
  const start = source.indexOf(opening, declaration);
  assert.notEqual(start, -1, `${name} must have a literal block`);
  const closing = opening === '{' ? '}' : ']';
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === opening) depth += 1;
    else if (source[index] === closing && --depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`unterminated frozen engine table ${name}`);
}
const literalStrings = (source: string) =>
  [...source.matchAll(/['"]([^'"]+)['"]/g)].map(match => match[1]);
const objectKeys = (source: string, name: string) => {
  const block = namedBlock(source, name, '{').slice(1, -1);
  return [...block.matchAll(/(?:^|,)\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z][\w-]*))\s*:/g)]
    .map(match => match[1] ?? match[2] ?? match[3]);
};
const arrayValues = (source: string, name: string) =>
  literalStrings(namedBlock(source, name, '['));
const scoringEngineSource = readFileSync('constants/outfitScoring.ts', 'utf8');
const weatherEngineSource = readFileSync('constants/weatherPure.ts', 'utf8');
const colourEngineSource = readFileSync('constants/colorPerceptual.ts', 'utf8');
const explicitColourValues = new Set([
  ...objectKeys(colourEngineSource, 'FAMILY_CENTROID_HSL'),
  ...arrayValues(scoringEngineSource, 'NEUTRAL_COLORS'),
  ...literalStrings(namedBlock(scoringEngineSource, 'STYLE_PREFERRED_COLORS', '{')),
  ...arrayValues(scoringEngineSource, 'NEUTRAL_HERO_DAMPENERS'),
  ...arrayValues(scoringEngineSource, 'COOL_CLASHING'),
  ...arrayValues(scoringEngineSource, 'WARM_CLASHING'),
  ...arrayValues(scoringEngineSource, 'HIGH_CONTRAST_COLORS'),
  ...literalStrings(namedBlock(scoringEngineSource, 'MOOD_COLORS', '{')),
  ...literalStrings(namedBlock(scoringEngineSource, 'MOOD_CONTRA_COLORS', '{')),
]);
const subtypeTables = [
  ...literalStrings(namedBlock(scoringEngineSource, 'SCENARIO_AFFINITY', '{')),
  ...literalStrings(namedBlock(scoringEngineSource, 'STYLE_GOAL_SUBTYPES', '{')),
  ...objectKeys(scoringEngineSource, 'SUBTYPE_FORMALITY'),
  ...objectKeys(scoringEngineSource, 'SUBTYPE_FABRIC'),
  ...objectKeys(scoringEngineSource, 'SUBTYPE_WEIGHT'),
  ...literalStrings(namedBlock(scoringEngineSource, 'SCENARIO_HERO_SUBTYPES', '{')),
  ...arrayValues(scoringEngineSource, 'ACTIVE_HERO_COMPANION_BAGS'),
  ...objectKeys(weatherEngineSource, 'SUBTYPE_WARMTH'),
  ...arrayValues(weatherEngineSource, 'RAIN_FRIENDLY_SUBTYPES'),
  ...arrayValues(weatherEngineSource, 'RAIN_AVERSE_SUBTYPES'),
];
const explicitSubtypes = new Set(subtypeTables);
const fabricTables = [
  ...literalStrings(namedBlock(scoringEngineSource, 'SUBTYPE_FABRIC', '{')),
  ...arrayValues(scoringEngineSource, 'STATEMENT_FABRICS'),
  ...arrayValues(scoringEngineSource, 'FLAT_FABRICS'),
  ...arrayValues(scoringEngineSource, 'GLOSS_FABRICS'),
  ...literalStrings(namedBlock(scoringEngineSource, 'MOOD_FABRICS', '{')),
  ...arrayValues(weatherEngineSource, 'RAIN_AVERSE_FABRICS'),
];
const explicitFabrics = new Set(fabricTables);
console.log('v3.7 fallback audit (read-only):', JSON.stringify({
  pickerColoursWithoutExplicitTableEntry: PICKER_COLOURS.filter(value => !explicitColourValues.has(value)),
  pickerSubtypesWithoutExplicitTableEntry: Object.fromEntries(GARMENT_CATEGORIES.map(category => [
    category, PICKER_SUBTYPES_BY_CATEGORY[category].filter(value => !explicitSubtypes.has(value)),
  ])),
  pickerFabricsWithoutExplicitTableEntry: FABRIC_OPTIONS.filter(value => !explicitFabrics.has(value)),
}, null, 2));

console.log('Vocabulary contract: consumers, ordered SQL constraints, and semantic validators agree.');
