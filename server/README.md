# Amodka Backend — Garment Classification API

## Setup

### 1. Set the Gemini API Key

In Replit, go to **Tools > Secrets** and add:

- **Key**: `GEMINI_API_KEY`
- **Value**: Your Google Gemini API key (must have access to the configured primary and fallback models)

Optional model settings: `GEMINI_PRIMARY_MODEL` and `GEMINI_FALLBACK_MODEL`. When unset, the concrete defaults are `gemini-3.5-flash-lite` and `gemini-3.5-flash`. The `gemini-3.5-flash` ID resolved to provider model version `gemini-3.6-flash` during a generation probe; it is not a fixed version.

Run `npx tsx scripts/check-gemini-models.mjs` to verify that both configured model IDs actually generate valid JSON using a synthetic image. Metadata availability alone does not prove generation.

### 2. Start the Backend

The backend starts automatically via the **Start Backend** workflow, which runs `npm run server:dev`. It listens on port 5000.

---

## API: POST /api/classify-garment

Classifies a garment image using Google Gemini AI and maps the result to Amodka's internal schema.

**Model strategy:** Single-item and multi-item classification share the same configured model order. A primary HTTP 429 skips the primary retry and goes directly to the fallback. On HTTP 500/502/503/504, timeout, network failure or malformed JSON, the primary is retried once after short jitter, then the fallback is tried once. HTTP 404 is a model configuration error; HTTP 401/403 and guardrail refusals are not retried or sent to the fallback. A `MAX_TOKENS` response is retried once with twice the output-token budget. The provider sequence is capped at 39 seconds. Startup logs the configured model order and checks metadata availability; metadata does not prove generation. Each classification request produces one structured summary linked to the route request ID, containing attempted models, provider statuses, finish reasons, outcome code and durations; it excludes user IDs, image data/hashes and prompt content/hashes.

### Request

```
POST /api/classify-garment
Content-Type: application/json
```

#### Body

```json
{
  "imageBase64": "string (optional — base64 JPEG/PNG without data: prefix)",
  "imageUrl": "string (optional — HTTPS URL of the image)",
  "userId": "string (optional — for logging)"
}
```

**Validation**: Exactly one of `imageBase64` or `imageUrl` must be provided. If both or neither are present, the endpoint returns `400`.

**Body size limit**: 10 MB (to accommodate base64-encoded images).

### Successful Response (200)

```json
{
  "category": "top",
  "subType": "knit-top",
  "colorFamily": "cream",
  "description": "Cream knit top",
  "occasionTags": ["casual", "work", "date-casual"],
  "seasonTags": ["fall", "winter"],
  "pattern": "solid",
  "fit": "regular",
  "neckline": "crew",
  "sleeveLength": "long",
  "warmthBand": "mild",
  "fabric": "knit",
  "weight": "mid",
  "dominantHsl": { "h": 45, "s": 0.18, "l": 0.91 },
  "dominantLab": { "L": 91.2, "a": -0.4, "b": 5.1 },
  "modelConfidence": 0.93,
  "source": "gemini"
}
```

#### Field descriptions

| Field | Type | Description |
|---|---|---|
| `category` | string | Top-level garment category: `top`, `bottom`, `dress`, `outerwear`, `shoes`, `bag`, or `jewelry` |
| `subType` | string or null | Specific garment subtype within the category (see Supported Subtypes below). `null` when Gemini cannot determine a valid subtype. |
| `colorFamily` | string or null | Dominant colour bucket (see Supported Colour Families below), or `null` |
| `accentColor` | string or omitted | Secondary accent colour from the same colour family list, when the item has a distinct two-tone palette. Field is omitted entirely when not detected. |
| `description` | string | Server-derived summary combining colour and display name (e.g. `"Cream knit top"`). Note: Gemini also generates a `displayName` (e.g. `"Cream ribbed knit top"`) which is used server-side to build this field and to infer occasion tags, but `displayName` is not included in the response payload. |
| `occasionTags` | string[] | Occasion suitability tags derived from subtype and display name: one or more of `casual`, `work`, `date-casual`, `date-dressy`, `event`, `brunch`, `active`, `resort`, `night-out`, `interview`, `wedding`, `travel`. Defaults to `["casual"]` when the subtype is unrecognised. |
| `seasonTags` | string[] | Season suitability derived from subtype and fabric: one or more of `spring`, `summer`, `fall`, `winter`, `all-season`. Defaults to `["all-season"]` when neither subtype nor fabric has strong seasonal signal. |
| `pattern` | string or omitted | Surface pattern: `solid`, `stripe`, `floral`, `check`, `print`, `wax-print`, `color-block`, `geometric`, `animal`. Field is omitted when not confidently detected. |
| `patternScale` | string or omitted | Scale of the pattern: `small`, `medium`, `large`. Field is omitted when not present. |
| `fit` | string or omitted | Silhouette: `slim`, `regular`, `loose`, `oversized`, `tailored`. Field is omitted when not confidently detected. |
| `neckline` | string or omitted | Neckline shape: `crew`, `v-neck`, `scoop`, `turtleneck`, `boat`, `square`, `halter`, `off-shoulder`, `collared`. Field is omitted when not applicable or not detected. |
| `sleeveLength` | string or omitted | Sleeve length: `sleeveless`, `short`, `three-quarter`, `long`. Field is omitted when not applicable (e.g. bottoms, bags). |
| `rise` | string or omitted | Waistband rise for bottoms: `low`, `mid`, `high`. Field is omitted for all non-bottom categories. |
| `warmthBand` | string or omitted | Thermal weight band from Gemini: `cold`, `cool`, `mild`, `warm`, `hot`. Field is omitted when not applicable. |
| `fabric` | string or omitted | Primary fabric: `chiffon`, `silk`, `satin`, `linen`, `lace`, `cotton`, `jersey`, `synthetic`, `knit`, `denim`, `tweed`, `wool`, `cashmere`, `suede`, `leather`, `velvet`, `corduroy`, `george`, `swiss voile`, `aso-oke`, `akwete`, `hollandais`, `cord lace`, `french lace`, `beaded lace`, `ankara/wax print`, `adire`, `brocade`, `sequin`, `crepe`, `wool blend`, `polyester blend`, `viscose`, `canvas`. Field is omitted when not detected. Shoes and bags may carry a visually supported fabric value; the manual controls are deferred to R-55. |
| `weight` | string or omitted | Derived thermal weight from fabric: `light` (silk / satin / linen / chiffon), `heavy` (wool / cashmere / leather / velvet / tweed / suede), `mid` (all other fabrics). Field is omitted when `fabric` is absent. |
| `dominantHsl` | object or undefined | Perceptual HSL values `{ h, s, l }` derived from the representative RGB Gemini reported. Used by the outfit scoring engine for colour harmony. Omitted when no RGB is available. |
| `dominantLab` | object or undefined | Perceptual CIE Lab values `{ L, a, b }` derived from the same representative RGB. Used by the outfit scoring engine. Omitted when no RGB is available. |
| `modelConfidence` | number | Gemini's self-reported confidence for the classification (0–1) |
| `source` | string | Always `"gemini"` |

#### Supported categories and subtypes

| Category | Subtypes |
|---|---|
| `top` | `t-shirt`, `long-sleeve`, `polo-shirt`, `henley`, `rugby-shirt`, `tank-top`, `crop-top`, `shirt`, `button-down`, `blouse`, `sweater`, `turtleneck`, `knit-top`, `camisole`, `sweatshirt`, `sports-bra`, `rashguard`, `sequin-top`, `linen-set`, `buba`, `fitted-top`, `graphic-tee` |
| `bottom` | `jeans`, `trousers`, `chinos`, `wide-leg`, `joggers`, `shorts`, `leggings`, `mini-skirt`, `midi-skirt`, `maxi-skirt`, `pencil-skirt` |
| `dress` | `midi-dress`, `maxi-dress`, `mini-dress`, `wrap-dress`, `shirt-dress`, `cocktail-dress`, `knit-dress`, `bodycon-dress`, `slip-dress`, `gown`, `sundress`, `resort-dress`, `cover-up`, `kaftan`, `aso-ebi`, `iro-and-buba`, `boubou`, `abaya`, `sheath-dress` |
| `outerwear` | `blazer`, `coat`, `pea-coat`, `trench`, `jacket`, `cardigan`, `hoodie`, `sports-hoodie`, `bomber-jacket`, `leather-jacket`, `puffer`, `raincoat`, `vest`, `denim-jacket`, `windbreaker`, `varsity-jacket` |
| `shoes` | `sneakers`, `training-shoes`, `heels`, `pumps`, `stilettos`, `strappy-heels`, `block-heels`, `flats`, `boots`, `ankle-boots`, `sandals`, `espadrilles`, `loafers`, `mules`, `kitten-heels`, `slingbacks` |
| `bag` | `tote`, `crossbody`, `clutch`, `backpack`, `shoulder-bag`, `mini-bag`, `gym-bag`, `wicker-bag`, `evening-bag`, `beach-bag` |
| `jewelry` | `necklace`, `earrings`, `bracelet`, `ring`, `watch`, `brooch`, `statement-earrings`, `sunglasses`, `sunhat`, `gele`, `headwrap`, `head-scarf`, `structured-headpiece`, `stole`, `ichafu` |

#### Supported colour families

`black`, `white`, `grey`, `ivory`, `cream`, `stone`, `beige`, `tan`, `camel`, `brown`, `red`, `burgundy`, `coral`, `orange`, `yellow`, `olive`, `green`, `blue`, `navy`, `lavender`, `pink`, `purple`, `teal`, `mint`, `mustard`, `gold`, `silver`, `khaki`, `maroon`, `wine`, `emerald`, `royal blue`

### Content Guardrails

The endpoint rejects images that are not suitable for classification (e.g. selfies, blurry photos, non-clothing subjects). These return:

```
422 { "error": "content_guardrail" }
```

### Error Responses

| Status | Body | When |
|---|---|---|
| 400 | `{ "error": "imageBase64 or imageUrl required" }` | Both or neither image fields provided |
| 422 | `{ "error": "content_guardrail", "reason": "..." }` | Image rejected by Gemini content guardrails (selfie, blurry, non-clothing). `reason` is a human-readable string suitable for display to the user. |
| 429 | `{ "error": "rate_limited", "detail": "..." }` | Quota exceeded on both primary and fallback Gemini models |
| 500 | `{ "error": "missing_gemini_api_key" }` | `GEMINI_API_KEY` not set in environment |
| 500 | `{ "error": "classification_failed" }` | Gemini API error or other server error |

---

## Implementation

- **File**: `server/classify-garment.ts`
- **Registered in**: `server/routes.ts`
- **Rate limiting**: 10 requests per minute per IP (enforced by `server/middleware/rateLimiter.ts`)
- **HTTP client**: `axios` (for Gemini API calls)
