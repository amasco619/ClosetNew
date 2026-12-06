import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import { Client } from 'pg';
import type { WardrobeItem } from '../constants/types';
import * as vocabulary from '../shared/garmentVocabulary';
import * as semantics from '../lib/wardrobeSemantics';
import { mapDbRowToWardrobeItem } from '../lib/wardrobeMapper';
import { preserveStoredHiddenFields } from '../lib/preserveStoredHiddenFields';
import { isFabricOption } from '../constants/fabricOptions';
import { exportJudgeItem } from '../server/checkLookJudgeInput';

// Execute actual application functions, controlling only their I/O and React
// boundaries. PostgreSQL is a private Unix-socket cluster, never DATABASE_URL.
const source = (file: string) => readFileSync(file, 'utf8');
const contextSource = source('contexts/AppContext.tsx');
const databaseSource = source('lib/database.ts');
const addSource = source('app/add-item.tsx');
const bulkSource = source('app/bulk-review.tsx');
function between(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Cannot locate real source block: ${start}`);
  return text.slice(from, to);
}
function execute(code: string, environment: Record<string, unknown>) {
  return runInNewContext(transformSync(code, { loader: 'ts', target: 'es2022' }).code, environment);
}
const updateSource = between(contextSource, 'const updateWardrobeItem = useCallback', '  // ── Rotation-based');
const databaseUpdateSource = between(databaseSource, 'export async function updateWardrobeItemSemantics', 'function normalizeWardrobeError').replace('export ', '');
const databaseErrorSource = between(databaseSource, 'export class WardrobeDatabaseError', 'export interface WardrobeItemReplacementInput').replace('export ', '');
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const initial = (): WardrobeItem => ({
  id: 'item', photoUri: 'owner/item.jpg', storagePath: 'owner/item.jpg',
  category: 'top', subType: 'shirt', colorFamily: 'black',
  occasionTags: ['casual'], seasonTags: ['all-season'], createdAt: '2026-01-01',
  fabric: 'cotton', pattern: 'floral', patternScale: 'small', fit: 'regular',
  neckline: 'crew', sleeveLength: 'short', weight: 'mid', warmthBand: 'mild',
  formalityLevel: 4, rise: 'high', accentColor: 'red', metalTone: 'gold',
});
type Updates = Partial<Omit<WardrobeItem, 'id' | 'createdAt'>>;
const cases: { field: keyof Updates; updates: Updates; text?: string }[] = [
  // Category itself is not printed when the exporter has a known safe subtype.
  { field: 'category', updates: { category: 'dress', subType: 'midi-dress' } },
  { field: 'subType', updates: { subType: 'blouse' }, text: 'Name: blouse' },
  { field: 'colorFamily', updates: { colorFamily: 'royal blue' }, text: 'Colour: royal blue' },
  { field: 'fabric', updates: { fabric: 'viscose' }, text: 'Fabric: Viscose' },
  { field: 'pattern', updates: { pattern: 'stripe' }, text: 'Notes: stripe' },
  // Pattern scale is stored, but intentionally not printed by the exporter.
  { field: 'patternScale', updates: { patternScale: 'large' } },
  { field: 'printColors', updates: { printColors: ['ivory'], confirmedFields: ['printColors'] }, text: 'Print colours: ivory' },
  { field: 'fit', updates: { fit: 'loose' }, text: 'fit loose' },
  { field: 'neckline', updates: { neckline: 'v-neck' }, text: 'neckline v-neck' },
  { field: 'sleeveLength', updates: { sleeveLength: 'long' }, text: 'sleeves long' },
];
const pickerEnvironment = {
  PATTERNS: vocabulary.PATTERNS, PATTERN_SCALES: vocabulary.PATTERN_SCALES,
  FABRIC_WEIGHTS: vocabulary.FABRIC_WEIGHTS, FITS: vocabulary.FITS,
  NECKLINES: vocabulary.NECKLINES, SLEEVES: vocabulary.SLEEVE_LENGTHS,
  RISES: vocabulary.RISES, WARMTHS: vocabulary.WARMTH_BANDS,
  PICKER_COLOURS: vocabulary.PICKER_COLOURS, isFabricOption,
  validateWardrobeItemFields: semantics.validateWardrobeItemFields,
};

function singleAddPayload(item: WardrobeItem): WardrobeItem {
  const objectBlock = between(addSource, 'const savedHiddenFields =', "      failureStage = 'save';");
  return execute(`${between(addSource, 'const asPattern ', '// ───')}\n${objectBlock}\nwardrobeItem;`, {
    ...pickerEnvironment, description: '', modelConfidence: undefined,
    printColors: undefined, dominantHsl: undefined, dominantLab: undefined,
    ...item, replacementItem: undefined,
    preserveStoredHiddenFields, parsedPrice: NaN, finalUri: item.photoUri,
    finalStoragePath: item.storagePath, guestPhotoMetadata: {},
    occasions: item.occasionTags, seasons: item.seasonTags,
    correctedFieldsRef: { current: new Set(item.confirmedFields) },
  });
}
async function bulkReviewPayload(item: WardrobeItem): Promise<WardrobeItem> {
  let saved: WardrobeItem[] = [];
  const callback = between(bulkSource, 'addItems: async (payloads) => {', '          setItems:');
  const addItems = execute(`${between(bulkSource, 'const asPattern ', '// ───')}\n({${callback}}).addItems;`, {
    ...pickerEnvironment,
    addWardrobeItems: async (items: WardrobeItem[]) => { saved = plain(items); },
  });
  await addItems([{ id: item.id, photoUri: item.photoUri, storagePath: item.storagePath, classification: item }]);
  assert.equal(saved.length, 1);
  return saved[0];
}

const root = mkdtempSync(join(tmpdir(), 'r55b-persistence-'));
const data = join(root, 'data');
let started = false;
let client: Client;
const port = 55455;
async function main() {
  execFileSync('initdb', ['-D', data, '-U', 'r55btest', '--auth=trust', '--no-locale', '-E', 'UTF8'], { stdio: 'pipe' });
  execFileSync('pg_ctl', ['-D', data, '-l', join(root, 'postgres.log'), '-o',
    `-k ${root} -p ${port} -c listen_addresses=''`, '-w', 'start'], { stdio: 'pipe' });
  started = true;
  client = new Client({ host: root, port, user: 'r55btest', database: 'postgres' });
  await client.connect();
  await client.query(`CREATE TABLE public.wardrobe_items (
    id text PRIMARY KEY, user_id text NOT NULL, garment_type text NOT NULL,
    sub_type text, color_family text, description text, occasion text[],
    image_url text, created_at text, recommendation_semantics jsonb
  )`);
  // Reuse R-54's exact migration definitions, only inside this disposable cluster.
  await client.query(source('supabase/migrations/20260929000000_wardrobe_garment_metadata.sql').split('-- B2.8')[0]);
  await client.query(source('supabase/migrations/20261203120100_expand_wardrobe_fabric_check.sql'));
  await client.query(source('supabase/migrations/20261203120000_expand_print_colours_validator.sql'));
  await client.query(`ALTER TABLE public.wardrobe_items ADD CONSTRAINT semantics_check
    CHECK (public.valid_wardrobe_recommendation_semantics(recommendation_semantics))`);

  let persistenceFailure: Error | undefined;
  const from = (table: string) => {
    assert.equal(table, 'wardrobe_items');
    let payload: Record<string, unknown>;
    const filters: Record<string, unknown> = {};
    const builder = {
      update(value: Record<string, unknown>) { payload = value; return builder; },
      eq(key: string, value: unknown) { filters[key] = value; return builder; },
      select() { return builder; },
      async maybeSingle() {
        if (persistenceFailure) throw persistenceFailure;
        assert.deepEqual(Object.keys(filters).sort(), ['id', 'user_id']);
        assert.equal(filters.id, 'item');
        assert.equal(filters.user_id, 'owner');
        const columns = Object.keys(payload);
        assert.ok(columns.every(column => /^[a-z_]+$/.test(column)));
        try {
          const result = await client.query(`UPDATE public.wardrobe_items SET
            ${columns.map((column, index) => `${column}=$${index + 1}`).join(',')}
            WHERE id=$${columns.length + 1} AND user_id=$${columns.length + 2} RETURNING id`,
          [...columns.map(column => payload[column]), filters.id, filters.user_id]);
          return { data: result.rows[0] ?? null, error: null };
        } catch (error) {
          return { data: null, error };
        }
      },
    };
    return builder;
  };
  const persist = execute(`${databaseErrorSource}\n${databaseUpdateSource}\nupdateWardrobeItemSemantics;`, {
    supabase: { from }, serializeRecommendationSemantics: semantics.serializeRecommendationSemantics,
  });
  async function resetRow(owner = 'owner') {
    const item = initial();
    await client.query('DELETE FROM public.wardrobe_items');
    await client.query(`INSERT INTO public.wardrobe_items
      (id,user_id,garment_type,sub_type,color_family,occasion,image_url,created_at,
       fabric,pattern,pattern_scale,fit,recommendation_semantics)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [
      item.id, owner, item.category, item.subType, item.colorFamily, item.occasionTags,
      item.photoUri, item.createdAt, item.fabric, item.pattern, item.patternScale,
      item.fit, semantics.serializeRecommendationSemantics(item),
    ]);
  }
  function contextUpdate(guest: boolean) {
    const wardrobeItemsRef = { current: [initial()] };
    const localStorage = new Map<string, string>();
    const update = execute(`${updateSource}\nupdateWardrobeItem;`, {
      useCallback: (callback: unknown) => callback,
      ...semantics, updateWardrobeItemSemantics: persist,
      currentUserIdRef: { current: guest ? null : 'owner' },
      accountGenerationRef: { current: 0 }, startupGenerationRef: { current: 0 },
      wardrobeCorrectionPendingRef: { current: false }, wardrobeCorrectionRevisionRef: { current: 0 },
      wardrobeLoadPromiseRef: { current: null }, wardrobeItemsRef,
      AsyncStorage: { setItem: async (key: string, value: string) => { localStorage.set(key, value); } },
      STORAGE_KEYS: { wardrobe: '@amodka_wardrobe', slots: '@amodka_slots' },
      setWardrobeItems: (updater: (items: WardrobeItem[]) => WardrobeItem[]) => updater(wardrobeItemsRef.current),
      profile: { isGuest: guest }, isPremium: false, freeSelectedItemIds: [],
      getProfileBlueprint: () => [], selectActiveWardrobeItems: (items: unknown) => items,
      initializeSlots: () => [], setRecommendationSlots: () => {},
    });
    return { update, wardrobeItemsRef, localStorage };
  }

  for (const example of cases) {
    for (const workflow of ['single add', 'bulk review', 'saved edit guest', 'saved edit signed-in']) {
      let item: WardrobeItem;
      if (workflow === 'single add') {
        item = singleAddPayload({ ...initial(), ...example.updates });
      } else if (workflow === 'bulk review') {
        item = await bulkReviewPayload({ ...initial(), ...example.updates });
      } else {
        await resetRow();
        const guest = workflow === 'saved edit guest';
        const context = contextUpdate(guest);
        // This is the actual updateWardrobeItem callback, not a test replacement.
        await context.update('item', example.updates);
        if (guest) {
          const saved = JSON.parse(context.localStorage.get('@amodka_wardrobe')!)[0];
          // Guest data is JSON, not a DB row; assert it directly before the mapper check.
          assert.deepEqual(saved[example.field], example.updates[example.field]);
          item = mapDbRowToWardrobeItem({
            id: saved.id, garment_type: saved.category, sub_type: saved.subType,
            color_family: saved.colorFamily, occasion: saved.occasionTags, image_url: saved.photoUri,
            fabric: saved.fabric, pattern: saved.pattern, pattern_scale: saved.patternScale, fit: saved.fit,
            recommendation_semantics: semantics.serializeRecommendationSemantics(saved),
          });
        } else {
          item = mapDbRowToWardrobeItem((await client.query('SELECT * FROM public.wardrobe_items')).rows[0]);
        }
      }
      semantics.validateWardrobeItemFields(item);
      assert.deepEqual(plain(item[example.field]), plain(example.updates[example.field]), `${example.field}: ${workflow}`);
      if (example.text) assert.ok(exportJudgeItem(item, undefined, true).includes(example.text), `${workflow}: ${example.field} export`);
      console.log(`PASS per-field: ${example.field} / ${workflow}${example.text ? ' / exporter' : ' / stored (not explicitly exported)'}`);
    }
  }

  await resetRow('other-owner');
  await assert.rejects(contextUpdate(false).update('item', { colorFamily: 'wine' }),
    (error: semantics.WardrobeCorrectionError) => error.kind === 'not-found-or-not-owner');
  assert.equal((await client.query('SELECT color_family FROM public.wardrobe_items')).rows[0].color_family, 'black');
  await resetRow();
  // Prove the PostgreSQL boundary enforces real constraints, not a validation stub.
  await assert.rejects(persist('owner', { ...initial(), fabric: 'invalid' as never }),
    (error: { code?: string }) => error.code === '23514');
  persistenceFailure = new Error('Network request failed');
  const failedContext = contextUpdate(false);
  await assert.rejects(failedContext.update('item', { colorFamily: 'wine' }),
    (error: semantics.WardrobeCorrectionError) => error.kind === 'offline-or-network');
  assert.equal(failedContext.wardrobeItemsRef.current[0].colorFamily, 'black');
  assert.equal((await client.query('SELECT color_family FROM public.wardrobe_items')).rows[0].color_family, 'black');
  console.log('R-55b: 40 per-field workflow checks passed; real context callback, real PG constraints, owner conflict and network non-commit.');
}
void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  if (client) await client.end();
  if (started) execFileSync('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop'], { stdio: 'pipe' });
  rmSync(root, { recursive: true, force: true });
});
