import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { transform } from 'esbuild';
import { serializeRecommendationSemantics, validateWardrobeItemFields } from '../lib/wardrobeSemantics';
import { selectedSingleAsset } from '../lib/imagePickerSelection';
import { StorageStageError } from '../lib/storageUploadBounds';
import {
  isRetryablePhotoUploadError,
  readSaveOnlineStatus,
  singleItemSaveFailureCopy,
  uploadErrorCode,
  uploadErrorName,
} from '../lib/uploadErrors';
import { base64ByteLength, storageUploadStage, storageUploadStatus } from '../lib/storageUploadBounds';
import type { WardrobeItem } from '../constants/types';
import { PICKER_COLOURS } from '../shared/garmentVocabulary';
import { preserveStoredHiddenFields } from '../lib/preserveStoredHiddenFields';

const source = readFileSync('app/add-item.tsx', 'utf8');

assert.match(source, /const \{[^}]*addWardrobeItem,[^}]*replaceWardrobeItem,[^}]*isPremium,[^}]*isGuest,[^}]*wardrobeItems,[^}]*\} = useApp\(\);/);
assert.match(source, /<SwipeToDismiss scrollTopRef=\{sheetScrollTopRef\} onDismiss=\{handleDismiss\}>/);
assert.match(source, /await cleanupStagedSelection\(\)/);
assert.match(
  source,
  /if \(replaceItemId\) \{\s*await replaceWardrobeItem\(replaceItemId, wardrobeItem\);\s*\} else \{\s*await addWardrobeItem\(\{ id: itemId, \.\.\.wardrobeItem \}\);\s*\}/,
);
assert.match(source, /removeWardrobeItem\(itemId, finalUri, expectedUserId\)/);

// Execute the real screen callbacks with controlled I/O, not a copied save
// algorithm. These are fixture checks, not native camera or live DB evidence.
const original: WardrobeItem = {
  id: 'owned-garment', createdAt: '2026-01-01T00:00:00Z', photoUri: '',
  category: 'top', subType: 'blouse', colorFamily: 'navy', description: 'Saved blouse',
  occasionTags: ['work'], seasonTags: ['fall'], fabric: 'cotton', fit: 'regular',
  pattern: 'solid', patternScale: 'small', weight: 'mid', neckline: 'collared',
  sleeveLength: 'long', warmthBand: 'mild', accentColor: 'white', metalTone: 'none', rise: 'high',
  formalityLevel: 6, purchasePrice: 75, confirmedFields: ['fabric'],
  dominantHsl: { h: 220, s: 0.4, l: 0.3 }, dominantLab: { L: 30, a: 5, b: -20 },
};
const noop = () => {};
const ref = <T>(current: T) => ({ current });
async function execute(code: string, env: Record<string, unknown>) {
  const compiled = await transform(code, { loader: 'ts', target: 'es2022' });
  return runInNewContext(compiled.code, { setTimeout, PICKER_COLOURS, ...env });
}
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

async function main() {
  const home = readFileSync('app/(tabs)/index.tsx', 'utf8');
  const actionStart = home.indexOf("pathname: '/add-item',", home.indexOf('Your garment details are still saved'));
  const routeBlock = home.slice(home.lastIndexOf('router.push({', actionStart), home.indexOf('});', actionStart) + 3);
  let route: { params: Record<string, string> } | undefined;
  await execute(routeBlock, { item: original, router: { push: (value: typeof route) => { route = value; } } });
  assert.equal(route!.params.replaceItemId, original.id);
  assert.equal(route!.params.preClassified, 'true');
  assert.equal(route!.params.initialUri, undefined);
  assert.ok(!home.slice(home.lastIndexOf('onPress', actionStart), actionStart).includes('resolveOrphan'),
    'opening recovery cannot dismiss the prompt before cancellation/failure');

  const initialization = source.slice(source.indexOf('const replacementItem = replaceItemId'),
    source.indexOf('const [photoBgRemoved,'));
  const env: Record<string, unknown> = {
    ...route!.params, resolvedInitialUri: null, wardrobeItems: [original],
    useState: (value: unknown) => [typeof value === 'function' ? value() : value, noop],
    useRef: ref, subTypes: { top: ['blouse'] }, colorFamilies: ['navy', 'white'],
    bulkSelectionId: undefined, stagedBulkPhoto: undefined, missingStagedSelection: false,
    stagedSelection: undefined, manualEntry: undefined,
  };
  const initial = plain(await execute(`${initialization}
    ({category,subType,colorFamily,description,occasions,seasons,purchasePrice,step,
      pattern,patternScale,fabric,weight,accentColor,dominantHsl,dominantLab,
      modelConfidence,formalityLevel,fit,metalTone,neckline,sleeveLength,rise,warmthBand,
      confirmedFields:Array.from(correctedFieldsRef.current)});`, env));
  assert.equal(initial.step, 0, 'replacement starts at the picker even without an initial URI');
  for (const key of ['category', 'subType', 'colorFamily', 'description', 'fabric', 'weight',
    'pattern', 'patternScale', 'fit', 'accentColor', 'metalTone', 'neckline', 'sleeveLength',
    'warmthBand', 'formalityLevel', 'dominantHsl', 'dominantLab', 'confirmedFields']) {
    assert.deepEqual(initial[key], plain(original[key as keyof WardrobeItem]), `initialize ${key}`);
  }
  assert.equal(initial.purchasePrice, '75');
  assert.deepEqual(initial.occasions, original.occasionTags);
  assert.deepEqual(initial.seasons, original.seasonTags);

  const changes: Record<string, unknown> = {};
  let pickerResult = { canceled: true, assets: [] as { uri: string; width: number; height: number }[] };
  let pickerOptions: Record<string, unknown> = {};
  const pickerEnv = {
    replaceItemId: original.id, photoRequestRef: ref(0), currentPhotoUriRef: ref(null),
    retryPhotoRef: ref(null), multiplePieces: false,
    ImagePicker: {
      requestMediaLibraryPermissionsAsync: async () => ({ status: 'granted' }),
      launchImageLibraryAsync: async (options: Record<string, unknown>) => { pickerOptions = options; return pickerResult; },
    },
    selectedSingleAsset,
    setBulkStageNotice: noop, setAnalysisFailure: noop,
    resetAllFields: () => assert.fail('recovery must not clear metadata'),
    getAiProcessingPreference: () => assert.fail('recovery must not request AI'),
    setPhotoUri: (value: unknown) => { changes.photoUri = value; },
    setPhotoBgRemoved: noop, setPhotoWidth: noop, setPhotoHeight: noop,
    setStep: (value: unknown) => { changes.step = value; },
    reportUploadError: () => assert.fail('unexpected picker error'),
  };
  const pick = await execute(`${source.slice(source.indexOf('const pickImage = async'),
    source.indexOf('const allowAiForCurrentPhoto = async'))} pickImage;`, pickerEnv);
  await pick(false);
  assert.equal(changes.photoUri, undefined, 'cancelled picker has no draft photo or write');
  pickerResult = { canceled: false, assets: [{ uri: 'file:///synthetic.jpg', width: 100, height: 100 }] };
  await pick(false);
  assert.equal(pickerOptions.allowsMultipleSelection, false);
  assert.equal(pickerOptions.selectionLimit, 1);
  assert.equal(changes.photoUri, 'file:///synthetic.jpg');
  assert.equal(changes.step, 1);

  let failUpload = true;
  const replacements: { id: string; item: WardrobeItem }[] = [];
  const notices: unknown[] = [];
  let backs = 0;
  const saveEnv = {
    ...initial, replaceItemId: original.id, replacementItem: original,
    preserveStoredHiddenFields, validateWardrobeItemFields,
    rise: initial.rise, modelConfidence: initial.modelConfidence,
    photoUri: changes.photoUri, photoBgRemoved: false, photoWidth: 100, photoHeight: 100,
    printColors: undefined,
    isGuest: false, authenticatedUserId: 'disposable-owner',
    saveInFlightRef: ref(false), saveMountedRef: ref(true), stagedSaveActiveRef: ref(false),
    stagedSourceUriRef: ref(null), currentPhotoUriRef: ref(changes.photoUri),
    correctedFieldsRef: ref(new Set(original.confirmedFields)), bulkSelectionId: undefined,
    bulkPhotoIndex: undefined, returnToBulk: undefined,
    Crypto: { randomUUID: () => 'new-photo-object' },
    supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: 'disposable-owner' } } } }) } },
    NetInfo: { fetch: async () => ({ isConnected: true, isInternetReachable: true }) },
    FileSystem: { getInfoAsync: async () => ({ exists: true, size: 456 }) },
    readCachedCutout: async () => null,
    ImageManipulator: { SaveFormat: { JPEG: 'jpeg' }, manipulateAsync: async () => ({ base64: 'synthetic' }) },
    prepareStorageUploadImage: async (base64: string) => base64,
    base64ByteLength,
    storageUploadStage,
    storageUploadStatus,
    isRetryablePhotoUploadError,
    uploadErrorCode,
    uploadErrorName,
    singleItemSaveFailureCopy,
    UPLOAD_DIAGNOSTICS_ENABLED: false,
    uploadPreparedWardrobeImage: async () => {
      if (failUpload) throw new Error('injected upload failure');
      return { signedUrl: 'https://fixture/photo', storagePath: 'disposable-owner/new-photo-object.jpg' };
    },
    deleteWardrobeImage: () => assert.fail('failed upload cannot delete the old photo'),
    replaceWardrobeItem: async (id: string, item: WardrobeItem) => { replacements.push({ id, item }); },
    addWardrobeItem: () => assert.fail('replacement must never insert or consume a slot'),
    Haptics: { notificationAsync: async () => {}, NotificationFeedbackType: { Success: 'success' } },
    dialog: { notify: (value: unknown) => notices.push(value) }, toast: { show: noop },
    router: { back: () => { backs++; } }, cleanupStagedSelection: async () => {},
    reportUploadError: noop, reportSingleItemSaveFailure: noop, setSaving: noop, setSaveStage: noop,
    diagnosticNow: () => Date.now(), readSaveOnlineStatus,
    asPattern: (v: unknown) => v, asPatternScale: (v: unknown) => v,
    asFabric: (v: unknown) => v, asWeight: (v: unknown) => v, asFit: (v: unknown) => v,
    asNeckline: (v: unknown) => v, asSleeve: (v: unknown) => v,
    asRise: (v: unknown) => v, asWarmth: (v: unknown) => v, colorFamilies: ['navy', 'white'],
  };
  const saveBody = source.slice(source.indexOf('const saveConfirmed = async'),
    source.indexOf('const handleSave ='));
  const save = await execute(`${saveBody} saveConfirmed;`, saveEnv);
  await assert.rejects(save(), /injected upload failure/);
  assert.equal(replacements.length, 0, 'upload failure never starts replacement');
  assert.equal(backs, 0, 'failed upload stays retryable on screen');
  assert.equal(notices.length, 1);
  assert.equal(saveEnv.saveInFlightRef.current, false);
  failUpload = false;
  await save();
  assert.equal(replacements.length, 1);
  assert.equal(replacements[0].id, original.id);
  for (const key of ['weight', 'warmthBand', 'formalityLevel', 'rise', 'accentColor', 'metalTone']) {
    assert.equal(
      replacements[0].item[key as keyof WardrobeItem],
      original[key as keyof WardrobeItem],
      `saved edit preserves hidden ${key}`,
    );
  }
  assert.equal(backs, 1);
  assert.deepEqual(plain(serializeRecommendationSemantics(replacements[0].item)),
    plain(serializeRecommendationSemantics(original)), 'all persisted semantic metadata survives');
  for (const key of ['category', 'subType', 'colorFamily', 'description', 'occasionTags', 'fabric', 'fit', 'pattern', 'patternScale']) {
    assert.deepEqual(plain(replacements[0].item[key as keyof WardrobeItem]),
      plain(original[key as keyof WardrobeItem]), `save preserves ${key}`);
  }

  const addAttempts: string[] = [];
  const addedItems: Record<string, unknown>[] = [];
  const addEnv = {
    ...saveEnv,
    replaceItemId: undefined,
    replacementItem: undefined,
    Crypto: { randomUUID: () => 'single-add-id' },
    saveInFlightRef: ref(false),
    saveMountedRef: ref(true),
    stagedSaveActiveRef: ref(false),
    uploadPreparedWardrobeImage: async (_userId: string, itemId: string) => {
      addAttempts.push(itemId);
      if (addAttempts.length === 1) {
        throw new StorageStageError(
          'upload', Object.assign(new Error('network request failed'), { code: 'ECONNRESET', status: 503 }),
        );
      }
      return { signedUrl: 'https://fixture/photo', storagePath: 'disposable-owner/single-add-id.jpg' };
    },
    addWardrobeItem: async (item: Record<string, unknown>) => { addedItems.push(item); },
    replaceWardrobeItem: () => assert.fail('single add must not replace an item'),
    deleteWardrobeImage: async () => assert.fail('successful retry must not delete its photo'),
    queueAddedLooksPrompt: noop,
    wardrobeItemDisplayName: () => 'Fixture garment',
  };
  const add = await execute(`${saveBody} saveConfirmed;`, addEnv);
  await add();
  assert.deepEqual(addAttempts, ['single-add-id', 'single-add-id'],
    'the automatic upload retry reuses the same storage object ID');
  assert.equal(addedItems.length, 1, 'the database insert happens once after upload succeeds');
  assert.equal(addedItems[0].id, 'single-add-id');

  const failedAttempts: string[] = [];
  const cleanupPaths: string[] = [];
  const failedNotices: Record<string, unknown>[] = [];
  const failTwiceEnv = {
    ...addEnv,
    Crypto: { randomUUID: () => 'failed-upload-id' },
    saveInFlightRef: ref(false),
    uploadPreparedWardrobeImage: async (_userId: string, itemId: string) => {
      failedAttempts.push(itemId);
      throw new StorageStageError(
        'upload', Object.assign(new Error('network request failed'), { code: 'ECONNRESET', status: 503 }),
      );
    },
    addWardrobeItem: async () => assert.fail('failed upload must never reach the database'),
    deleteWardrobeImage: async (userId: string, itemId: string, path: string) => {
      cleanupPaths.push(`${userId}/${itemId}:${path}`);
    },
    dialog: { notify: (value: Record<string, unknown>) => failedNotices.push(value) },
  };
  const failTwice = await execute(`${saveBody} saveConfirmed;`, failTwiceEnv);
  await assert.rejects(failTwice(), /Storage upload failed/);
  assert.deepEqual(failedAttempts, ['failed-upload-id', 'failed-upload-id']);
  assert.deepEqual(cleanupPaths, [
    'disposable-owner/failed-upload-id:disposable-owner/failed-upload-id.jpg',
  ], 'exhausted upload attempts clean the deterministic object path before showing failure');
  assert.equal(failedNotices.length, 1, 'every failed save shows a message');
  assert.equal(failedNotices[0].title, 'Photo upload failed');
  assert.match(String(failedNotices[0].message), /Tap Save to Wardrobe to try again/);
  assert.equal(failTwiceEnv.saveInFlightRef.current, false);

  for (const status of [400, 401, 403, 413, 415, 422]) {
    let uploads = 0;
    const messages: { title: string; message: string }[] = [];
    const reports: Record<string, unknown>[] = [];
    const rejection = new StorageStageError(
      'upload', Object.assign(new Error('private message must never reach the report'), { code: 'REJECTED', status }),
    );
    const rejected = await execute(`${saveBody} saveConfirmed;`, {
      ...addEnv, saveInFlightRef: ref(false),
      uploadPreparedWardrobeImage: async () => { uploads++; throw rejection; },
      addWardrobeItem: () => assert.fail('a rejected upload cannot insert a row'),
      deleteWardrobeImage: async () => {},
      dialog: { notify: (value: typeof messages[number]) => messages.push(value) },
      reportSingleItemSaveFailure: (report: Record<string, unknown>) => reports.push(report),
    });
    await assert.rejects(rejected(), error => error === rejection);
    assert.equal(uploads, 1, `${status}: permanent/auth rejection does not retry`);
    assert.equal(messages.length, 1, `${status}: the button cannot silently reset`);
    assert.doesNotMatch(messages[0].message, /connection/i);
    assert.equal(reports[0].code, 'REJECTED');
    assert.equal(reports[0].status, status);
    assert.equal(reports[0].online, true);
    assert.equal(reports[0].retryCount, 0);
    assert.equal(reports[0].imageBytes, base64ByteLength('synthetic'));
    assert.equal(typeof reports[0].elapsedMs, 'number');
    assert(!JSON.stringify(reports).includes('private message'));
    if (status === 401 || status === 403) assert.match(messages[0].message, /not authorised/);
    if (status === 413) assert.match(messages[0].message, /too large/);
  }

  for (const failure of ['resize', 'auth', 'database', 'uncertain-database', 'guest-copy'] as const) {
    let writes = 0;
    let cleanupCount = 0;
    let sourceCleanupCount = 0;
    const messages: { title: string; message: string }[] = [];
    const reports: Record<string, unknown>[] = [];
    const error = Object.assign(new Error('synthetic failure'), {
      code: failure === 'database' ? '22023' : undefined, status: failure === 'database' ? 400 : undefined,
    });
    const failedSave = await execute(`${saveBody} saveConfirmed;`, {
      ...addEnv, saveInFlightRef: ref(false), isGuest: failure === 'guest-copy',
      NetInfo: { fetch: async () => ({ isConnected: false, isInternetReachable: false }) },
      supabase: { auth: { getSession: async () => ({ data: { session: failure === 'auth' || failure === 'guest-copy'
        ? null : { user: { id: 'disposable-owner' } } } }) } },
      prepareStorageUploadImage: async () => {
        if (failure === 'resize') throw error;
        return 'synthetic';
      },
      uploadPreparedWardrobeImage: async () =>
        ({ signedUrl: 'https://fixture/photo', storagePath: 'disposable-owner/single-add-id.jpg' }),
      saveGuestPhoto: async () => { throw error; },
      addWardrobeItem: async () => { writes++; throw error; },
      deleteWardrobeImage: async () => { cleanupCount++; },
      cleanupStagedSelection: async () => { sourceCleanupCount++; },
      dialog: { notify: (value: typeof messages[number]) => messages.push(value) },
      reportSingleItemSaveFailure: (report: Record<string, unknown>) => reports.push(report),
    });
    await assert.rejects(failedSave());
    assert.equal(messages.length, 1, `${failure}: every failure shows a message`);
    assert.equal(sourceCleanupCount, 0, `${failure}: failed saves keep the selected photo`);
    const databaseFailure = failure === 'database' || failure === 'uncertain-database';
    assert.equal(writes, databaseFailure ? 1 : 0);
    assert.equal(cleanupCount, failure === 'database' ? 1 : 0,
      `${failure}: only a confirmed database rejection permits upload cleanup`);
    assert.equal(reports[0].stage, failure === 'guest-copy' ? 'local-save' :
      failure === 'resize' ? 'resize' : 'save');
    if (failure === 'resize') assert.equal(messages[0].title, 'Could not prepare this photo');
    else if (failure === 'guest-copy') assert.equal(messages[0].title, 'Could not save this photo');
    else {
      assert.equal(messages[0].title, 'Could not save to your wardrobe');
      assert.match(messages[0].message, /Check your connection/);
    }
  }

  let resolveUpload!: (result: { signedUrl: string; storagePath: string }) => void;
  let uploadCount = 0;
  let writeCount = 0;
  const lockedSave = await execute(`${saveBody} saveConfirmed;`, {
    ...addEnv, saveInFlightRef: ref(false),
    uploadPreparedWardrobeImage: () => {
      uploadCount++;
      return new Promise(resolve => { resolveUpload = resolve; });
    },
    addWardrobeItem: async () => { writeCount++; },
  });
  const firstSave = lockedSave();
  while (!resolveUpload) await Promise.resolve();
  assert.equal(await lockedSave(), false, 'a rapid second tap is ignored while the upload is pending');
  resolveUpload({ signedUrl: 'https://fixture/photo', storagePath: 'disposable-owner/single-add-id.jpg' });
  await firstSave;
  assert.equal(uploadCount, 1);
  assert.equal(writeCount, 1);

  let signedAttempts = 0;
  let signedCommits = 0;
  const signed = await execute(`${saveBody} saveConfirmed;`, {
    ...addEnv, saveInFlightRef: ref(false),
    uploadPreparedWardrobeImage: async (
      _owner: string, _id: string, _mime: string, _base64: string, _onStage: unknown, cleanupEarly: boolean,
    ) => {
      assert.equal(cleanupEarly, false, 'the single-save caller owns cleanup across its retry');
      if (++signedAttempts === 1) throw new StorageStageError('signed-url', { status: 503 });
      return { signedUrl: 'https://fixture/photo', storagePath: 'disposable-owner/single-add-id.jpg' };
    },
    addWardrobeItem: async () => { signedCommits++; },
  });
  await signed();
  assert.equal(signedAttempts, 2, 'a transient signed-URL failure also retries once');
  assert.equal(signedCommits, 1);

  const capacityMessages: unknown[] = [];
  const capacity = await execute(`${saveBody} saveConfirmed;`, {
    ...addEnv, saveInFlightRef: ref(false),
    uploadPreparedWardrobeImage: async () =>
      ({ signedUrl: 'https://fixture/photo', storagePath: 'disposable-owner/single-add-id.jpg' }),
    addWardrobeItem: async () => {
      throw Object.assign(new Error('full'), { code: 'WARDROBE_CAPACITY_REACHED' });
    },
    deleteWardrobeImage: async () => {},
    dialog: {
      alert: (...args: unknown[]) => capacityMessages.push(args),
      notify: () => assert.fail('capacity retains its specific chooser dialog'),
    },
  });
  await assert.rejects(capacity(), /full/);
  assert.equal((capacityMessages[0] as unknown[])[0], 'Wardrobe is full');

  const cleanupMessages: unknown[] = [];
  const slowCleanup = await execute(`${saveBody} saveConfirmed;`, {
    ...failTwiceEnv, saveInFlightRef: ref(false),
    uploadPreparedWardrobeImage: async () => { throw new StorageStageError('upload', { status: 413 }); },
    deleteWardrobeImage: () => new Promise(() => {}),
    dialog: { notify: (message: unknown) => cleanupMessages.push(message) },
  });
  await assert.rejects(slowCleanup(), /Storage upload failed/);
  assert.equal(cleanupMessages.length, 1, 'stuck cleanup cannot hide the failure message');

  console.log('addItemReplacementContract: routing, initialization, picker cancellation, upload failure and retry passed (fixtures)');
}
main().catch(error => { console.error(error); process.exitCode = 1; });