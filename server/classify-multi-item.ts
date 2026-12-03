import type { Request, Response } from "express";
import {
  CLASSIFIER_COLOURS, CLASSIFIER_FABRIC_PROMPT_OPTIONS, FITS, GARMENT_CATEGORIES,
  NECKLINES, PATTERNS, PATTERN_SCALES, RISES, SLEEVE_LENGTHS, WARMTH_BANDS,
} from "../shared/garmentVocabulary";
import axios from "axios";
import {
  processGeminiResult,
  resolveClassifierColor,
  recordClassifierColorResolution,
  VALID_CATEGORIES,
  VALID_COLOR_FAMILIES,
  VALID_SUBTYPES_BY_CATEGORY,
  type ClassificationResult,
} from "./classify-garment";
import {
  CLASSIFIER_TOTAL_DEADLINE_MS,
  getClassifierModelOrder,
  runGeminiClassifier,
  startClassifierTrace,
} from "./classifierReliability";

export interface ProviderRegion { x: number; y: number; width: number; height: number }
export type GarmentRelationshipType = "coordinated_set" | "multi_item" | "layered";
export interface ProviderItem {
  detectionId: string;
  region: ProviderRegion;
  classification: Record<string, unknown>;
}
export interface ProviderRelationship {
  type: GarmentRelationshipType;
  confidence: number;
  memberDetectionIds: string[];
  sharedAttributes?: Record<string, string>;
}
export interface ProviderEnvelope {
  items: ProviderItem[];
  relationship?: ProviderRelationship;
}

export interface MultiItemResult {
  schemaVersion: "b1b2-v1";
  source: { ref: "source-0" };
  items: Array<{
    detectionId: string;
    source: { region: ProviderRegion };
    classification: ClassificationResult;
  }>;
  validation: { count: number; max: 6; order: "region-y-x-height-width-detection-id" };
  relationship: {
    type: GarmentRelationshipType;
    confidence: number;
    memberDetectionIds: string[];
    sharedAttributes?: Record<string, string>;
  };
}
export type MultiItemClassificationResult = MultiItemResult;

const RELATIONSHIPS = new Set<GarmentRelationshipType>(["coordinated_set", "multi_item", "layered"]);
const SHARED_ATTRIBUTES = new Set(["colorFamily", "pattern", "fabric", "occasion"]);
const MAX_ITEMS = 6 as const;
const fabricPromptChoices = CLASSIFIER_FABRIC_PROMPT_OPTIONS
  .map(value => `"${value}"`).join(" | ");
const promptChoices = (values: readonly string[]) => values.map(value => `"${value}"`).join(" | ");
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const own = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const MULTI_ITEM_PROMPT = `You are a fashion classification AI for a wardrobe styling app.

CONTENT GUARDRAILS — check these FIRST before classifying:
If the image is blurry, too dark, unreadable, has no clothing visible, is mainly a selfie or portrait, contains explicit/inappropriate/sexually suggestive content, or shows animals/pets/non-fashion subjects, return ONLY:
{"refused":true,"reason":"A brief plain-English reason"}

Otherwise detect 2 to ${MAX_ITEMS} distinct garment instances. Return ONLY valid JSON with this exact shape:
{"items":[{"detectionId":"provider-local unique string","region":{"x":0,"y":0,"width":0,"height":0},"classification":{...}}],"relationship":{"type":"multi_item","confidence":0.0,"memberDetectionIds":["provider-local unique string"],"sharedAttributes":{}}}

Rules:
- Region coordinates are normalized decimals from 0 to 1, with positive width/height and no overflow.
- relationship.type is exactly one of: "coordinated_set" | "multi_item" | "layered".
- relationship.memberDetectionIds contains every item detectionId exactly once.
- sharedAttributes is optional and may contain only colorFamily, pattern, fabric, or occasion when the value is genuinely shared by every item.
- Each classification uses the scalar wardrobe contract below.
- category is exactly one of: ${JSON.stringify(GARMENT_CATEGORIES)}.
- subType must match its category exactly: ${JSON.stringify(VALID_SUBTYPES_BY_CATEGORY)}.
- displayName is a concise title-case garment name.
- colorFamily and optional accentColor are exactly one of: ${JSON.stringify(CLASSIFIER_COLOURS)}.
- Colour distinctions: ivory is a warm off-white distinct from cream; stone is a muted grey-beige neutral; tan is a warm medium brown distinct from beige and camel; wine is a deep red distinct from burgundy and maroon; emerald is a saturated green; royal blue is a vivid blue distinct from navy. Purple is deeper than lavender; teal is distinct from blue and green; mint is pale green; mustard is earthy yellow; gold and silver have a metallic sheen unlike yellow and grey; khaki is distinct from beige and olive; maroon is darker and browner than burgundy.
- Optional fabric: ${fabricPromptChoices}.
- For shoes and bags, include fabric only when the material is visually supported. Do not infer culturally specific textiles from a plain garment, wearer, setting, or Nigerian styling context.
- Optional pattern: ${promptChoices(PATTERNS)}.
- Optional patternScale: ${promptChoices(PATTERN_SCALES)}.
- Optional fit: ${promptChoices(FITS)}.
- neckline for tops/dresses: ${promptChoices(NECKLINES)}.
- sleeveLength for tops/dresses: ${promptChoices(SLEEVE_LENGTHS)}.
- Optional bottom rise: ${promptChoices(RISES)}.
- Optional outerwear warmthBand: ${promptChoices(WARMTH_BANDS)}.
- dominantRgb is the representative [R,G,B], each integer 0-255, matching colorFamily.
- modelConfidence is a decimal from 0 to 1.
- Ankara/African wax print uses pattern "wax-print"; classify gele/head tie as jewelry/gele.
- Cardigan, hoodie and sports-hoodie are outerwear layers, not tops. Classify abaya as a dress and ichafu as jewelry. The canonical subtype is "pea-coat"; accept "peacoat" only as an input alias.
- Classify a clearly identifiable shoulder/neck stole as jewelry/stole and set wearPosition "shoulder-neck" on that member; refuse a loose/decorative Kente textile instead of making it a member. Never map Kente to wax-print or infer cotton/silk solely from its motif. Keep waist sashes, neck scarves, lower-body wrappers and gele/headwrap distinct.
No markdown, code fences, commentary, URLs, tokens, image bytes, or provider metadata.`;

/**
 * The only boundary between provider output and the application.  In
 * particular, this function intentionally returns a newly-built allowlist.
 */
export function validateMultiItemResult(value: unknown): MultiItemResult | null {
  if (!own(value) || !Array.isArray(value.items) || value.items.length < 2 || value.items.length > MAX_ITEMS) return null;
  const rawItems = value.items as unknown[];
  const ids = new Set<string>();
  const regions = new Set<string>();
  const clean: Array<{ raw: ProviderItem; classification: ClassificationResult }> = [];

  for (const raw of rawItems) {
    if (!own(raw) || typeof raw.detectionId !== "string" || !raw.detectionId ||
        !own(raw.region) || !own(raw.classification) || ids.has(raw.detectionId)) return null;
    const r = raw.region as Record<string, unknown>;
    const x = r.x, y = r.y, width = r.width, height = r.height;
    if (![x, y, width, height].every(finite) ||
        (x as number) < 0 || (x as number) > 1 || (y as number) < 0 || (y as number) > 1 ||
        (width as number) <= 0 || (height as number) <= 0 ||
        (x as number) + (width as number) > 1 || (y as number) + (height as number) > 1) return null;
    const region = {
      x: x as number,
      y: y as number,
      width: width as number,
      height: height as number,
    };
    const regionKey = [region.x, region.y, region.width, region.height]
      .map(n => Math.round(n * 10000))
      .join(",");
    if (regions.has(regionKey)) return null;
    // processGeminiResult is deliberately called once per member, including
    // all guardrail and taxonomy checks owned by the single-item classifier.
    const result = processGeminiResult(raw.classification as never);
    if ("refused" in result || !result.category || !result.subType ||
        !finite(result.modelConfidence) || result.modelConfidence < 0 || result.modelConfidence > 1) return null;
    ids.add(raw.detectionId); regions.add(regionKey);
    clean.push({
      raw: { detectionId: raw.detectionId, region, classification: raw.classification },
      classification: result,
    });
  }

  const sorted = clean.sort((a, b) => {
    const ar = a.raw.region, br = b.raw.region;
    for (const key of ["y", "x", "height", "width"] as const) {
      const d = Math.round(ar[key] * 10000) - Math.round(br[key] * 10000);
      if (d) return d;
    }
    return a.raw.detectionId.localeCompare(b.raw.detectionId);
  });
  const remap = new Map(sorted.map((item, i) => [item.raw.detectionId, `det-${String(i + 1).padStart(3, "0")}`]));
  const rel = value.relationship;
  if (!own(rel) || typeof rel.type !== "string" || !RELATIONSHIPS.has(rel.type as GarmentRelationshipType) || !finite(rel.confidence) ||
        rel.confidence < 0 || rel.confidence > 1 || !Array.isArray(rel.memberDetectionIds) ||
        rel.memberDetectionIds.length !== ids.size || new Set(rel.memberDetectionIds).size !== rel.memberDetectionIds.length ||
        rel.memberDetectionIds.some(id => typeof id !== "string" || !ids.has(id))) return null;
  const rawShared = rel.sharedAttributes;
  if (rawShared !== undefined && !own(rawShared)) return null;
  const shared: Record<string, string> = {};
  if (rawShared) {
    for (const [key, value] of Object.entries(rawShared)) {
      if (!SHARED_ATTRIBUTES.has(key)) return null;
      if (key === "colorFamily") {
        if (typeof value !== "string") continue;
        const resolved = resolveClassifierColor(value);
        if (resolved.colorFamily) shared.colorFamily = resolved.colorFamily;
        continue;
      }
      if (typeof value !== "string") return null;
      shared[key] = value;
    }
  }
  if (Object.entries(shared).some(([key, value]) => {
    if (key === "occasion") return clean.some(item => !item.classification.occasionTags.includes(value as never));
    return clean.some(item => item.classification[key as "colorFamily" | "pattern" | "fabric"] !== value);
  })) return null;
  // Relationship input order is provider-controlled; public order is not.
  const memberIds = rel.memberDetectionIds as string[];
  const mapped = sorted.map(item => remap.get(item.raw.detectionId)!)
    .filter(id => memberIds.some((member: string) => remap.get(member) === id));
  const relationship = { type: rel.type as GarmentRelationshipType, confidence: rel.confidence,
    memberDetectionIds: mapped,
    ...(Object.keys(shared).length ? { sharedAttributes: { ...shared } } : {}) };
  return {
    schemaVersion: "b1b2-v1", source: { ref: "source-0" },
    items: sorted.map((item, i) => ({ detectionId: `det-${String(i + 1).padStart(3, "0")}`,
      source: { region: { ...item.raw.region } }, classification: item.classification as ClassificationResult })),
    validation: { count: sorted.length, max: MAX_ITEMS, order: "region-y-x-height-width-detection-id" },
    relationship,
  };
}

export async function classifyMultiItem(req: Request, res: Response): Promise<void> {
  const startedAt = Date.now();
  const trace = startClassifierTrace(res, "/api/classify-garments", startedAt);
  if (process.env.MULTI_ITEM_CLASSIFIER_ENABLED === "false") {
    trace.setOutcomeCode("FEATURE_DISABLED");
    res.status(404).json({ error: "feature_disabled" });
    return;
  }
  const body = req.body;
  if (!own(body) || typeof body.imageBase64 !== "string" || !body.imageBase64 ||
      Object.keys(body).some(k => k !== "imageBase64")) {
    trace.setOutcomeCode("INVALID_REQUEST");
    res.status(400).json({ error: "invalid_request" });
    return;
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    trace.setOutcomeCode("MISSING_API_KEY");
    res.status(500).json({ error: "classifier_unavailable", code: "PROVIDER_UNAVAILABLE" });
    return;
  }
  try {
    const request = {
      contents: [{
        parts: [
          { text: MULTI_ITEM_PROMPT },
          { inlineData: { mimeType: "image/jpeg", data: body.imageBase64 } },
        ],
      }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
        maxOutputTokens: 4096,
      },
    };
    const run = await runGeminiClassifier({
      models: getClassifierModelOrder(),
      apiKey,
      baseRequestBody: request,
      initialMaxOutputTokens: 4096,
      deadlineAt: startedAt + CLASSIFIER_TOTAL_DEADLINE_MS,
      trace,
      decode: (response) => {
        const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof text !== "string") return { kind: "malformed_json" };
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          return { kind: "malformed_json" };
        }
        if (own(parsed) && parsed.refused === true) return { kind: "refused" };
        const result = validateMultiItemResult(parsed);
        if (result) {
          for (const item of result.items) {
            if (item.classification.colorResolution) {
              recordClassifierColorResolution(item.classification.colorResolution);
            }
          }
          const rawSharedColour = own(parsed) && own(parsed.relationship) && own(parsed.relationship.sharedAttributes)
            ? parsed.relationship.sharedAttributes.colorFamily
            : undefined;
          if (typeof rawSharedColour === "string") {
            const resolution = resolveClassifierColor(rawSharedColour);
            if (resolution.method !== "synonym" || !VALID_COLOR_FAMILIES.has(rawSharedColour)) {
              recordClassifierColorResolution(resolution);
            }
          }
        }
        return result
          ? { kind: "success", value: result }
          : { kind: "invalid", code: "MULTI_ITEM_INVALID" };
      },
    });
    if (run.decision.kind === "malformed_json") {
      trace.setOutcomeCode("MALFORMED_RESPONSE");
      res.status(502).json({ error: "classifier_malformed_response", code: "MALFORMED_RESPONSE", retryable: false });
      return;
    }
    if (run.decision.kind === "invalid" || run.decision.kind === "refused") {
      trace.setOutcomeCode("MULTI_ITEM_INVALID");
      res.status(422).json({ error: "multi_item_invalid", code: "UNREADABLE_PHOTO" });
      return;
    }
    trace.setOutcomeCode("OK");
    const value = run.decision.value!;
    res.json({
      ...value,
      items: value.items.map(item => {
        const { colorResolution: _colorResolution, ...classification } = item.classification;
        return { ...item, classification: { ...classification, colorFamily: classification.colorFamily ?? "" } };
      }),
    });
  } catch (error) {
    const providerStatus = (error as any)?.response?.status;
    let code = "classification_failed";
    let status = 500;
    const errorCode = own(error) && typeof error.code === "string" ? error.code : undefined;
    if (providerStatus === 404) {
      code = "classifier_upstream_failure";
      status = 502;
      trace.setOutcomeCode("MODEL_NOT_FOUND");
    } else if (providerStatus === 429) {
      code = "rate_limited";
      status = 429;
      trace.setOutcomeCode("RATE_LIMITED");
    } else if (providerStatus >= 500) {
      code = "classifier_upstream_failure";
      status = 502;
      trace.setOutcomeCode("PROVIDER_SERVER_ERROR");
    } else if (errorCode === "ECONNABORTED" || errorCode === "ETIMEDOUT") {
      code = "classifier_timeout";
      status = 504;
      trace.setOutcomeCode("REQUEST_TIMEOUT");
    } else if (axios.isAxiosError(error) && !error.response) {
      code = "classifier_network_failure";
      status = 503;
      trace.setOutcomeCode("NETWORK_ERROR");
    } else {
      trace.setOutcomeCode(providerStatus === 401 || providerStatus === 403
        ? "PROVIDER_AUTH_ERROR"
        : "CLASSIFICATION_FAILED");
    }
    const stableCode = providerStatus === 429
        ? "PROVIDER_QUOTA"
        : errorCode === "ECONNABORTED" || errorCode === "ETIMEDOUT"
          ? "PROVIDER_TIMEOUT"
          : providerStatus === 404 || providerStatus >= 500 || status === 503 || status === 502
            ? "PROVIDER_UNAVAILABLE"
            : undefined;
    res.status(status).json({
      error: code,
      ...(stableCode ? { code: stableCode } : {}),
      ...(providerStatus === 404 ? { retryable: false } : {}),
    });
  }
}