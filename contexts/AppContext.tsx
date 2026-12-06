import { createContext, useContext, useState, useEffect, useMemo, ReactNode, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { WardrobeSlot, initializeSlots, updateSlotsAfterAdd, getFirstNeededByCategory, getProfileBlueprint, BLUEPRINT_SUBTYPES_BY_CATEGORY, getLifestyleGatedSlots, LifestyleSlotGroup } from '@/constants/wardrobeBlueprint';
import {
  BodyType, EyeColor, SkinTone, Undertone, StyleGoal, ItemCategory, OccasionTag, SeasonTag,
  Constraints, UserProfile, WardrobeItem, OutfitComponent, OutfitSet, WearEntry, GarmentGroup,
  MoodGoal, OutfitReaction, ReactionType, MoodOfDay, SavedLook, WeatherSnapshot, GarmentRelationshipType,
} from '@/constants/types';
import { generateOutfitsForItem } from '@/constants/outfitGenerator';
import { loadWeather, getCachedWeather, clearCachedWeather } from '@/constants/weather';
import {
  getGuestPhotoRelativePath,
  parsePendingPhotoCleanups,
  retryPhotoCleanups,
  runGuestRemoval,
  type PendingPhotoCleanup,
} from '@/constants/guestPhotoCleanup';
import { clearAccountDeviceData } from '@/constants/accountDeletionCleanup';
import {
  detectNoPhotoOrphans,
  isGuestPhotoUri,
  detectFileOrphans,
  applyOrphanResolution,
} from '@/constants/orphanDetection';
import { centroidHsl, hslToLab } from '@/constants/colorPerceptual';
import { COLOR_FAMILY_OPTIONS } from '@/constants/colorFamilyOptions';
import { authenticatedApiRequest } from '@/lib/query-client';
import { fetchAuthoritativeEntitlement, readCurrentEntitlement } from '@/lib/entitlements';
import { setRevenueCatIdentity } from '@/lib/revenuecat';
import {
  upsertUserProfile, getUserProfile, getWardrobeItems, getSelectedWardrobeItems, getFreeWardrobeSelection,
  getWardrobePhotoCleanupReceipts, acknowledgeWardrobePhotoCleanup,
  getSlotStatuses, getWearLogs, getRotationCursors,
  getAffinitySignals, getPairAffinitySignals,
  getGarmentGroups,
  insertWardrobeItem, insertWardrobeItems, insertWardrobeGroupItems, replaceWardrobeItem as replaceWardrobeItemInDB, deleteWardrobeItem, setFreeWardrobeSelection as persistFreeWardrobeSelection, insertWearLog, deleteWearLog,
  updateWardrobeItemSemantics,
  insertAffinitySignal, insertPairAffinitySignal,
  getSavedLooks, upsertSavedLook, deleteSavedLook,
} from '../lib/database';
import { mapDbRowToWardrobeItem } from '../lib/wardrobeMapper';
import {
  serializeRecommendationSemantics, saveWardrobeCorrection, toWardrobeCorrectionError,
  WardrobeCorrectionError,
} from '../lib/wardrobeSemantics';
import { projectWardrobeForStyling } from '../lib/stylingWardrobe';
import { buildStylingContextCandidates, asTraditionalOutfits } from '../lib/traditionalStyling';
import { annotateStylingRelationships, projectRelationshipsForStyling } from '../lib/stylingRelationships';
import { applyNigerianStylingV1, type NigerianStylingContext } from '../lib/nigerianStyling/v1';
import { supabase } from '../lib/supabase';
import { guestWardrobeSync } from '../lib/guestWardrobeSync';
import {
  getReclaimableGuestPhotoSources, isGuestMigrationEntry,
  type GuestMigrationEntry,
} from '../lib/guestWardrobeMigration';
import { selectPendingGuestWardrobeItems, type PendingGuestWardrobeItem } from '../lib/guestWardrobePresentation';
import { decideGuestDataDisposition } from '../shared/guest-account-disposition';
import {
  getActiveManagedPhotoReferences,
  subscribeToManagedPhotoReferenceRelease,
} from '../lib/managedPhotoReferences';
import { deleteWardrobeImage, recoverWardrobeImageUrl, isStoragePath, resolveWardrobeImageUrl, getSignedWardrobeUrl, clearSignedWardrobeUrlCache } from '../lib/storage';
import { hydrateWardrobePhoto } from '../lib/wardrobePhotoHydration';
import { reportError } from '@/shared/observability';
import { runWearLogUndo } from '@/lib/wearLogUndo';
import {
  canCommitStartupHydration,
  isCurrentStartupGeneration,
  shouldClaimStartupHydration,
} from '@/shared/reliability-guards';
import { rebaseGuestPhotoUri } from '../lib/rebaseGuestPhotoUri';
import {
  RotationState, INITIAL_ROTATION_STATE,
  generateOutfitPool, applyDailyRotation, computePoolHash, todayString,
} from '@/constants/outfitRotation';
import {
  AffinityState, computeAffinity, MIN_SIGNALS_TO_APPLY,
  topAffinityItems, topAffinityPairs,
} from '@/constants/affinity';

export type {
  BodyType, EyeColor, SkinTone, Undertone, StyleGoal, ItemCategory, OccasionTag, SeasonTag,
  Constraints, UserProfile, WardrobeItem, OutfitComponent, OutfitSet, WearEntry,
  MoodGoal, OutfitReaction, ReactionType,
} from '@/constants/types';

export interface AddedLooksPrompt {
  count: number;
  anchorItemId: string;
  itemName?: string;
  photoUri?: string;
}

function nigerianContextForScenario(scenario: OccasionTag): NigerianStylingContext {
  switch (scenario) {
    case 'work':
    case 'interview':
      return 'work';
    case 'event':
    case 'date-dressy':
    case 'wedding':
    case 'night-out':
      return 'event';
    case 'traditional-event':
      return 'traditional';
    default:
      return 'casual';
  }
}

type WardrobeItemReplacement = Omit<WardrobeItem, 'id' | 'createdAt'> & {
  cleanedImageUrl?: string | null;
};

interface AppContextValue {
  profile: UserProfile;
  updateProfile: (updates: Partial<UserProfile>) => void;
  wardrobeItems: WardrobeItem[];
  activeWardrobeItems: WardrobeItem[];
  wardrobeTotalCount: number;
  wardrobeHasMore: boolean;
  freeSelectedItemIds: string[];
  loadMoreWardrobeItems: () => Promise<void>;
  loadAllWardrobeItems: () => Promise<void>;
  setFreeWardrobeSelection: (ids: string[]) => Promise<void>;
  addWardrobeItem: (item: Omit<WardrobeItem, 'createdAt'> & { id?: string }) => Promise<void>;
  addWardrobeItems: (items: (Omit<WardrobeItem, 'createdAt'> & { id?: string })[]) => Promise<void>;
  addWardrobeGroupItems: (
    items: (Omit<WardrobeItem, 'createdAt'> & { id?: string })[],
    relationship: {
      relationshipType: GarmentRelationshipType;
      relationshipConfidence?: number;
      sharedAttributes?: Record<string, unknown>;
    },
  ) => Promise<void>;
  replaceWardrobeItem: (existingId: string, replacement: WardrobeItemReplacement) => Promise<void>;
  removeWardrobeItem: (id: string, photoUriHint?: string, expectedUserId?: string | null) => Promise<boolean>;
  hasPendingPhotoCleanup: () => Promise<boolean>;
  retryPendingPhotoCleanup: () => Promise<boolean>;
  clearDeletedAccountLocalData: () => Promise<boolean>;
  updateWardrobeItem: (id: string, updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>>) => Promise<void>;
  isPremium: boolean;
  outfitSets: OutfitSet[];
  outfitStylingGapNotes: Array<{ scenario: OccasionTag; message: string }>;
  lastAddedSuggestions: OutfitSet[];
  lastAddedAnchorId: string | null;
  activeLastAddedAnchorId: string | null;
  addedLooksPrompt: AddedLooksPrompt | null;
  queueAddedLooksPrompt: (prompt: AddedLooksPrompt) => void;
  dismissAddedLooksPrompt: () => void;
  activateLastAddedSuggestions: (anchorItemId: string) => void;
  getStylingRecommendations: (context: 'traditional') => Promise<{ outfits: OutfitSet[]; notice?: string }>;
  getEventStylingRecommendations: (
    asoEbiSetIds: string[],
    knownGroups?: GarmentGroup[],
  ) => Promise<{ outfits: OutfitSet[]; gapNotes: string[]; groups: GarmentGroup[] }>;
  clearLastAddedSuggestions: () => void;
  isLoading: boolean;
  appReady: boolean;
  startupError: boolean;
  retryInitialization: () => void;
  dataUnavailable: boolean;
  guestWardrobeSyncState: {
    syncing: boolean; pending: number; capacity: boolean; failed: number;
    failureMessage: string | null; notice: string | null;
  };
  guestPendingWardrobeItems: PendingGuestWardrobeItem[];
  dismissGuestWardrobeNotice: () => void;
  retryGuestWardrobeSync: () => Promise<void>;
  entitlementUnavailable: boolean;
  refreshPremiumEntitlement: (rejectUnavailable?: boolean) => Promise<boolean>;
  isAuthenticated: boolean;
  authenticatedUserId: string | null;
  authSessionEnded: boolean;
  canAddItem: boolean;
  itemCap: number;
  recommendationSlots: WardrobeSlot[];
  starterRecommendations: Record<string, WardrobeSlot | undefined>;
  lifestyleSlotGroups: LifestyleSlotGroup[];
  wearHistory: WearEntry[];
  todaysWear: WearEntry[];
  logWear: (outfit: OutfitSet) => void;
  undoWear: (entryId: string) => void;
  getItemWearCount: (itemId: string) => number;
  isWornToday: (outfit: OutfitSet) => boolean;
  // Sophisticated stylist additions
  todayMood: MoodGoal | null;
  setTodayMood: (mood: MoodGoal | null) => void;
  reactions: OutfitReaction[];
  reactToOutfit: (outfit: OutfitSet, type: ReactionType) => void;
  clearOutfitReaction: (fingerprint: string) => void;
  getOutfitReaction: (outfit: OutfitSet) => ReactionType | null;
  profileCompleteness: number; // 0..1
  missingDimensions: string[];
  dismissProfileNudge: () => void;
  shouldShowProfileNudge: boolean;
  // Saved looks
  savedLooks: SavedLook[];
  toggleSavedLook: (lookId: string) => void;
  isLookSaved: (lookId: string) => boolean;
  renameSavedLook: (lookId: string, name: string) => void;
  getSavedLookName: (lookId: string, fallback: string) => string;
  // Perceptual-colour migration progress (one-shot legacy backfill)
  // Personal calibration loop — affinity learned from reactions + wear
  affinityState: AffinityState;
  affinityActive: boolean;        // true once N≥5 signals have accumulated
  affinitySignalCount: number;    // for "X reactions logged" UI copy
  topAffinityItems: ReturnType<typeof topAffinityItems>;
  topAffinityPairs: ReturnType<typeof topAffinityPairs>;
  // Weather-aware outerwear (Open-Meteo, no API key)
  weather: WeatherSnapshot | null;
  weatherLoading: boolean;
  refreshWeather: () => Promise<void>;
  setWeatherEnabled: (enabled: boolean) => void;
  isGuest: boolean;
  // Ghost-item recovery — items detected on cold start with a missing or
  // unrecoverable photo (e.g. interrupted mid-save upload).
  orphanedItems: WardrobeItem[];
  resolveOrphan: (id: string, action: 'remove' | 'dismiss') => void;
}

import {
  defaultProfile, mergeProfile, mergeProfileConstraints, hydrateAccountProfile,
  hasMigratableGuestProfile, profileConstraints,
} from '../shared/profile-personalization';

const FREE_ITEM_CAP = 30;
const GUEST_ITEM_CAP = 8;
const PREMIUM_ITEM_CAP = 2000;

const AppContext = createContext<AppContextValue | null>(null);

const STORAGE_KEYS = {
  profile: '@amodka_profile',
  wardrobe: '@amodka_wardrobe',
  slots: '@amodka_slots',
  rotation: '@amodka_rotation',
  wearHistory: '@amodka_wear_history',
  reactions: '@amodka_reactions',
  mood: '@amodka_mood',
  savedLooks: '@amodka_saved_looks',
  pendingPhotoCleanups: '@amodka_pending_photo_cleanups',
};

// Sub-type chips are derived from the curated blueprints (single source
// of truth) so every blueprint slot is guaranteed to be selectable from
// Add Item / Item Detail under the strict matcher.
const subTypes: Record<ItemCategory, string[]> = BLUEPRINT_SUBTYPES_BY_CATEGORY;

const colorFamilies: string[] = [...COLOR_FAMILY_OPTIONS];

export { subTypes, colorFamilies };
export type { WardrobeSlot } from '@/constants/wardrobeBlueprint';

// Each profile dimension that materially feeds scoring. Each entry declares
// which scoring dimensions it unlocks so the nudge can be dimension-aware.
type ProfileDimension = { key: keyof UserProfile; unlocks: readonly string[] };
const PROFILE_DIMENSIONS: readonly ProfileDimension[] = [
  { key: 'name',             unlocks: ['personalization'] },
  { key: 'bodyType',         unlocks: ['proportion-balance'] },
  { key: 'eyeColor',         unlocks: ['color-harmony'] },
  { key: 'skinTone',         unlocks: ['color-harmony'] },
  { key: 'undertone',        unlocks: ['metal-cohesion', 'color-harmony'] },
  { key: 'styleGoalPrimary', unlocks: ['mood'] },
  { key: 'hairColor',        unlocks: ['hair-color-interaction'] },
  { key: 'heightBand',       unlocks: ['proportion-balance'] },
  { key: 'contrastLevel',    unlocks: ['contrast-match'] },
  { key: 'metalPreference',  unlocks: ['metal-cohesion'] },
] as const;

function isFilled(v: unknown): boolean {
  return v !== null && v !== undefined && v !== '';
}

function computeProfileCompleteness(p: UserProfile): number {
  const filled = PROFILE_DIMENSIONS.filter(d => isFilled(p[d.key])).length;
  return filled / PROFILE_DIMENSIONS.length;
}

function missingScoringDimensions(p: UserProfile): string[] {
  const missing = new Set<string>();
  for (const d of PROFILE_DIMENSIONS) {
    if (!isFilled(p[d.key])) d.unlocks.forEach(u => missing.add(u));
  }
  return Array.from(missing);
}

function selectActiveWardrobeItems(
  items: WardrobeItem[],
  isPremium: boolean,
  isGuest: boolean,
  selectedIds: string[],
): WardrobeItem[] {
  if (isPremium) return items;
  if (isGuest) return items.slice(0, GUEST_ITEM_CAP);
  const selected = new Set(selectedIds);
  return items.filter(item => selected.has(item.id));
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<UserProfile>(defaultProfile);
  const [wardrobeItems, setWardrobeItems] = useState<WardrobeItem[]>([]);
  const [guestWardrobeSyncState, setGuestWardrobeSyncState] = useState<{
    syncing: boolean; pending: number; capacity: boolean; failed: number;
    failureMessage: string | null; notice: string | null;
  }>({ syncing: false, pending: 0, capacity: false, failed: 0, failureMessage: null, notice: null });
  const [guestPendingWardrobeItems, setGuestPendingWardrobeItems] = useState<PendingGuestWardrobeItem[]>([]);
  const [guestSyncRetryAttempt, setGuestSyncRetryAttempt] = useState(0);
  const guestSyncRunningRef = useRef<symbol | null>(null);
  const dismissGuestWardrobeNotice = useCallback(() =>
    setGuestWardrobeSyncState(prev => ({ ...prev, notice: null })), []);
  const retryGuestWardrobeSync = useCallback(async () => {
    const userId = currentUserIdRef.current;
    if (!userId || guestSyncRunningRef.current) return;
    try {
      await guestWardrobeSync.clearPermanentFailures(userId);
    } catch {
      if (currentUserIdRef.current === userId) setGuestWardrobeSyncState(prev => ({
        ...prev, failureMessage: 'The retry could not be prepared. Your local photos remain safe.',
      }));
      return;
    }
    if (currentUserIdRef.current !== userId) return;
    setGuestWardrobeSyncState(prev => ({ ...prev, syncing: true, failed: 0, failureMessage: null, notice: null }));
    setGuestSyncRetryAttempt(value => value + 1);
  }, []);
  const wardrobeItemsRef = useRef(wardrobeItems);
  const wardrobeCorrectionPendingRef = useRef(false);
  const wardrobeCorrectionRevisionRef = useRef(0);
  wardrobeItemsRef.current = wardrobeItems;
  const [wardrobeTotalCount, setWardrobeTotalCount] = useState(0);
  const [wardrobeLoadedCount, setWardrobeLoadedCount] = useState(0);
  const [freeSelectedItemIds, setFreeSelectedItemIds] = useState<string[]>([]);
  const [isPremium, setIsPremium] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [appReady, setAppReady] = useState(false);
  const [startupError, setStartupError] = useState(false);
  const [startupAttempt, setStartupAttempt] = useState(0);
  const [dataUnavailable, setDataUnavailable] = useState(false);
  const [entitlementUnavailable, setEntitlementUnavailable] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authenticatedUserId, setAuthenticatedUserId] = useState<string | null>(null);
  const [authSessionEnded, setAuthSessionEnded] = useState(false);
  const [recommendationSlots, setRecommendationSlots] = useState<WardrobeSlot[]>([]);
  const [slotsInitialized, setSlotsInitialized] = useState(false);
  const [lastAddedSuggestions, setLastAddedSuggestions] = useState<OutfitSet[]>([]);
  const [lastAddedAnchorId, setLastAddedAnchorId] = useState<string | null>(null);
  const [activeLastAddedAnchorId, setActiveLastAddedAnchorId] = useState<string | null>(null);
  const [addedLooksPrompt, setAddedLooksPrompt] = useState<AddedLooksPrompt | null>(null);
  const [rotationState, setRotationState] = useState<RotationState>(INITIAL_ROTATION_STATE);
  const [wearHistory, setWearHistory] = useState<WearEntry[]>([]);
  const [reactions, setReactions] = useState<OutfitReaction[]>([]);
  const [moodOfDay, setMoodOfDay] = useState<MoodOfDay | null>(null);
  const [savedLooks, setSavedLooks] = useState<SavedLook[]>([]);
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [orphanedItems, setOrphanedItems] = useState<WardrobeItem[]>([]);

  const currentUserIdRef = useRef<string | null>(null);
  const isPremiumRef = useRef(false);
  const accountGenerationRef = useRef(0);
  const currentUserGenerationRef = useRef<number | null>(null);
  const startupGenerationRef = useRef(0);
  const wardrobeLoadPromiseRef = useRef<Promise<void> | null>(null);
  const pendingPhotoCleanupsRef = useRef<PendingPhotoCleanup[] | null>(null);
  const pendingPhotoCleanupQueueRef = useRef<Promise<void>>(Promise.resolve());
  const wardrobeLoadedCountRef = useRef(0);
  const wardrobeTotalCountRef = useRef(0);
  const updateWardrobePagination = (total: number, loaded: number) => {
    wardrobeTotalCountRef.current = total;
    wardrobeLoadedCountRef.current = loaded;
    setWardrobeTotalCount(total);
    setWardrobeLoadedCount(loaded);
  };
  const isCurrentAccountRequest = (userId: string, accountGeneration: number, startupGeneration?: number) =>
    currentUserIdRef.current === userId &&
    accountGenerationRef.current === accountGeneration &&
    (startupGeneration === undefined ||
      isCurrentStartupGeneration(startupGeneration, startupGenerationRef.current));

  const hydrateWardrobePhotos = async (items: WardrobeItem[], isCurrent: () => boolean) => {
    const missing: WardrobeItem[] = [];
    const resolved: string[] = [];
    await Promise.all(items.filter(item => item.storagePath).map(async item => {
      try {
        if (await hydrateWardrobePhoto(item, resolveWardrobeImageUrl)) missing.push(item);
        else resolved.push(item.id);
      } catch (error) {
        console.warn(`[Amodka] Could not resolve signed URL for item id=${item.id}`, error);
      }
    }));
    if (!isCurrent() || (missing.length === 0 && resolved.length === 0)) return;
    setOrphanedItems(previous => {
      if (!isCurrent()) return previous;
      const missingIds = new Set(missing.map(item => item.id));
      const resolvedIds = new Set(resolved.filter(id => !missingIds.has(id)));
      const retained = previous.filter(item => !resolvedIds.has(item.id));
      const existing = new Set(retained.map(item => item.id));
      const additions = missing.filter(item => !existing.has(item.id));
      return retained.length !== previous.length || additions.length > 0
        ? [...retained, ...additions]
        : previous;
    });
  };

  const readPendingPhotoCleanups = useCallback(async () => {
    await pendingPhotoCleanupQueueRef.current.catch(() => undefined);
    if (pendingPhotoCleanupsRef.current) return pendingPhotoCleanupsRef.current;
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.pendingPhotoCleanups);
    const pending = parsePendingPhotoCleanups(raw);
    pendingPhotoCleanupsRef.current = pending;
    return pending;
  }, []);

  const updatePendingPhotoCleanups = useCallback(async (
    update: (current: PendingPhotoCleanup[]) => PendingPhotoCleanup[],
  ) => {
    const operation = pendingPhotoCleanupQueueRef.current.catch(() => undefined).then(async () => {
      const current = pendingPhotoCleanupsRef.current ??
        parsePendingPhotoCleanups(await AsyncStorage.getItem(STORAGE_KEYS.pendingPhotoCleanups));
      const next = update(current);
      pendingPhotoCleanupsRef.current = next;
      await AsyncStorage.setItem(STORAGE_KEYS.pendingPhotoCleanups, JSON.stringify(next));
    });
    pendingPhotoCleanupQueueRef.current = operation.then(() => undefined, () => undefined);
    await operation;
  }, []);

  const rememberPhotoCleanup = useCallback(async (cleanup: PendingPhotoCleanup) => {
    await updatePendingPhotoCleanups(current => [
      ...current.filter(entry =>
        entry.ownerKey !== cleanup.ownerKey || entry.itemId !== cleanup.itemId ||
        entry.guestPath !== cleanup.guestPath || entry.managedPath !== cleanup.managedPath ||
        entry.storagePath !== cleanup.storagePath,
      ),
      cleanup,
    ]);
  }, [updatePendingPhotoCleanups]);

  const hasPendingPhotoCleanup = useCallback(async () => {
    const userId = currentUserIdRef.current;
    const ownerKey = userId ?? (profile.isGuest ? 'guest' : null);
    if (!ownerKey) return false;
    if ((await readPendingPhotoCleanups()).some(cleanup => cleanup.ownerKey === ownerKey)) return true;
    if (!userId) return false;
    return (await getWardrobePhotoCleanupReceipts(userId)).length > 0;
  }, [profile.isGuest, readPendingPhotoCleanups, getWardrobePhotoCleanupReceipts]);

  const retryPendingPhotoCleanup = useCallback(async () => {
    const userId = currentUserIdRef.current;
    const ownerKey = userId ?? (profile.isGuest ? 'guest' : null);
    if (!ownerKey) return false;
    const isConnectivityFailure = (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return /network request failed|failed to fetch|fetch failed|network error|unable to resolve host|unknownhostexception|no address associated with hostname|name or service not known|temporary failure in name resolution|eai_again|enotfound|network is unreachable|ehostunreach|econnreset|connection reset|socket hang up|sockettimeoutexception|etimedout|timed out/i
        .test(message);
    };
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    if (userId) {
      try {
        const entries = await guestWardrobeSync.list();
        for (const entry of getReclaimableGuestPhotoSources(entries, userId)) {
          const uri = rebaseGuestPhotoUri(entry.item.photoUri, FileSystem.documentDirectory ?? '');
          const managedPath = getGuestPhotoRelativePath(uri, FileSystem.documentDirectory);
          if (!managedPath || (
            managedPath !== `wardrobe_${entry.item.id}.jpg` &&
            managedPath !== `wardrobe_${entry.item.id}.png`
          )) continue;
          await rememberPhotoCleanup({ ownerKey: userId, itemId: entry.migrationId, managedPath });
        }
      } catch (error) {
        console.warn('[wardrobe] Confirmed guest photo cleanup could not be queued', error);
      }
    }
    const pending = await readPendingPhotoCleanups();
    const matching = pending.filter(cleanup => cleanup.ownerKey === ownerKey);
    let receipts: Awaited<ReturnType<typeof getWardrobePhotoCleanupReceipts>> = [];
    let receiptLoadFailed = false;
    if (userId) {
      try {
        receipts = await getWardrobePhotoCleanupReceipts(userId);
      } catch (error) {
        receiptLoadFailed = true;
        if (!isConnectivityFailure(error)) {
          console.warn('[wardrobe] Durable photo cleanup receipts could not be loaded', error);
        }
      }
    }
    if (matching.length === 0 && receipts.length === 0 && !receiptLoadFailed) return false;

    let cleanupComplete = false;
    const operation = pendingPhotoCleanupQueueRef.current.catch(() => undefined).then(async () => {
      const current = pendingPhotoCleanupsRef.current ??
        parsePendingPhotoCleanups(await AsyncStorage.getItem(STORAGE_KEYS.pendingPhotoCleanups));
      const receiptMatchesCleanup = (cleanup: PendingPhotoCleanup) =>
        Boolean(userId && cleanup.ownerKey === userId && receipts.some(receipt =>
          receipt.item_id === cleanup.itemId &&
          (cleanup.storagePath === undefined || cleanup.storagePath === receipt.image_url),
        ));
      const receiptBackedCleanups = current.filter(receiptMatchesCleanup);
      const remainingFromLocalRetry = await retryPhotoCleanups(
        current.filter(cleanup => !receiptMatchesCleanup(cleanup)),
        ownerKey,
        FileSystem.documentDirectory,
        async (uri, options) => {
          if (currentUserIdRef.current !== userId ||
              accountGenerationRef.current !== accountGeneration ||
              startupGenerationRef.current !== startupGeneration ||
              (ownerKey === 'guest' && !profile.isGuest)) {
            throw new Error('Account changed before photo cleanup retry');
          }
          await FileSystem.deleteAsync(uri, options);
        },
        async (cleanupUserId, itemId, storagePath) => {
          if (cleanupUserId !== userId || !userId ||
              !isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) {
            throw new Error('Account changed before photo cleanup retry');
          }
          await deleteWardrobeImage(cleanupUserId, itemId, storagePath);
        },
        getActiveManagedPhotoReferences(),
      );
      if (currentUserIdRef.current !== userId ||
          accountGenerationRef.current !== accountGeneration ||
          startupGenerationRef.current !== startupGeneration ||
          (ownerKey === 'guest' && !profile.isGuest)) {
        throw new Error('Account changed during photo cleanup retry');
      }
      let receiptsComplete = !receiptLoadFailed;
      const storageRemovedReceipts = new Set<string>();
      for (const receipt of receipts) {
        try {
          if (!userId || !isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) {
            throw new Error('Account changed before durable photo cleanup retry');
          }
          await deleteWardrobeImage(userId, receipt.item_id, receipt.image_url);
          storageRemovedReceipts.add(JSON.stringify([receipt.item_id, receipt.image_url]));
          if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) {
            throw new Error('Account changed during durable photo cleanup retry');
          }
          await acknowledgeWardrobePhotoCleanup(receipt.item_id, receipt.image_url);
        } catch (error) {
          receiptsComplete = false;
          if (!isConnectivityFailure(error)) {
            console.warn('[wardrobe] Durable photo cleanup did not complete', error);
          }
        }
      }
      const remaining = [
        ...remainingFromLocalRetry,
        ...receiptBackedCleanups.filter(cleanup => !receipts.some(receipt =>
          storageRemovedReceipts.has(JSON.stringify([receipt.item_id, receipt.image_url])) &&
          receiptMatchesCleanup(cleanup),
        )),
      ];
      pendingPhotoCleanupsRef.current = remaining;
      await AsyncStorage.setItem(STORAGE_KEYS.pendingPhotoCleanups, JSON.stringify(remaining));
      if (userId) {
        for (const cleanup of current) {
          if (cleanup.ownerKey === userId && cleanup.managedPath &&
              !remaining.some(entry =>
                entry.ownerKey === cleanup.ownerKey &&
                entry.itemId === cleanup.itemId &&
                entry.managedPath === cleanup.managedPath,
              )) {
            await guestWardrobeSync.markSourceReclaimed(userId, cleanup.itemId);
          }
        }
      }
      cleanupComplete = receiptsComplete && !remaining.some(cleanup => cleanup.ownerKey === ownerKey);
    });
    pendingPhotoCleanupQueueRef.current = operation.then(() => undefined, () => undefined);
    await operation;
    return cleanupComplete;
  }, [
    profile.isGuest,
    readPendingPhotoCleanups,
    rememberPhotoCleanup,
    getWardrobePhotoCleanupReceipts,
    acknowledgeWardrobePhotoCleanup,
  ]);

  useEffect(
    () => subscribeToManagedPhotoReferenceRelease(() => {
      void retryPendingPhotoCleanup().catch(error =>
        console.warn('[wardrobe] Deferred photo cleanup did not complete', error),
      );
    }),
    [retryPendingPhotoCleanup],
  );

  useEffect(() => {
    if (!appReady || isLoading || (!authenticatedUserId && !profile.isGuest)) return;
    void retryPendingPhotoCleanup().catch(error =>
      console.warn('[wardrobe] Deferred photo cleanup did not complete', error),
    );
  }, [appReady, isLoading, authenticatedUserId, profile.isGuest, retryPendingPhotoCleanup]);

  useEffect(() => { loadData(); }, [startupAttempt]);

  // A7 — Foreground refresh: when the app returns from background the in-memory
  // signed URL cache may contain near-expired or expired tokens.  Re-resolve any
  // items that have a durable storagePath so they always display correctly.
  useEffect(() => {
    const sub = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        setWardrobeItems(prev => {
          const needsRefresh = prev.filter(it => it.storagePath);
          if (needsRefresh.length === 0) return prev;
          // Fire async resolution and update state when done; return prev synchronously
          Promise.all(
            needsRefresh.map(async it => ({
              id: it.id,
              photoUri: await getSignedWardrobeUrl(it.storagePath!).catch(() => it.photoUri),
            })),
          ).then(resolved => {
            const map = new Map(resolved.map(r => [r.id, r.photoUri]));
            setWardrobeItems(curr =>
              curr.map(i => {
                const next = map.get(i.id);
                return next && next !== i.photoUri ? { ...i, photoUri: next } : i;
              }),
            );
          });
          return prev;
        });
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    let active = true;
    const pendingEntitlementTimers = new Set<ReturnType<typeof setTimeout>>();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (event === 'SIGNED_IN' && session?.user) {
          setAuthSessionEnded(false);
          // INITIAL_SESSION is intentionally excluded: loadData() calls getSession()
          // internally and awaits loadUserDataFromDB before setAppReady(true), so the
          // initial session is fully settled before routing fires. Handling INITIAL_SESSION
          // here as well would create a race where setAppReady(true) could fire before
          // the DB load started by this listener has completed.
          const userId = session.user.id;
          const mayMigrateGuest = currentUserIdRef.current === null;
          void setRevenueCatIdentity(userId).catch(error =>
            reportError(error, 'revenuecat_identity', { dependency: 'revenuecat' }),
          );
          if (currentUserIdRef.current !== userId) {
            setIsAuthenticated(false);
            setAuthenticatedUserId(null);
          }
          // Tie listener hydration to the startup attempt that observed the
          // event. A retry may begin while this async work is in flight; the
          // generation guard in loadUserDataFromDB must then reject its
          // completion rather than allowing stale account data to commit.
          const generation = startupGenerationRef.current;
          // Dedup: loadData() may have already loaded this user's data.
          if (!shouldClaimStartupHydration(
            currentUserIdRef.current,
            currentUserGenerationRef.current,
            userId,
            generation,
          )) return;
          if (currentUserIdRef.current !== userId) {
            accountGenerationRef.current += 1;
            setGuestWardrobeSyncState({
              syncing: false, pending: 0, capacity: false, failed: 0, failureMessage: null, notice: null,
            });
            setWardrobeItems([]);
            setFreeSelectedItemIds([]);
            updateWardrobePagination(0, 0);
            setIsPremium(false);
            isPremiumRef.current = false;
            setOrphanedItems([]);
            setRecommendationSlots([]);
            setSlotsInitialized(false);
            setLastAddedSuggestions([]);
            setLastAddedAnchorId(null);
            setActiveLastAddedAnchorId(null);
            setAddedLooksPrompt(null);
            setGuestPendingWardrobeItems([]);
          }
          currentUserIdRef.current = userId;
          currentUserGenerationRef.current = generation;
          const authName: string =
            session.user.user_metadata?.full_name ||
            session.user.user_metadata?.name ||
            '';
          // Snapshot local (potentially guest) profile before any DB operations
          const localRaw = await AsyncStorage.getItem(STORAGE_KEYS.profile).catch(() => null);
          const localSnap: UserProfile | null = mayMigrateGuest && localRaw
            ? mergeProfile(JSON.parse(localRaw)) : null;
          await loadUserDataFromDB(userId, authName, localSnap, generation);
          // The hydration may have completed after a retry advanced the
          // startup generation. Never publish auth state from that stale
          // listener callback.
          if (!canCommitStartupHydration(
            userId,
            generation,
            currentUserIdRef.current,
            currentUserGenerationRef.current,
            startupGenerationRef.current,
          )) return;
          setIsAuthenticated(true);
          setAuthenticatedUserId(userId);
        }

        if (event === 'SIGNED_OUT') {
          setAuthSessionEnded(true);
          void setRevenueCatIdentity(null).catch(error =>
            reportError(error, 'revenuecat_identity_clear', { dependency: 'revenuecat' }),
          );
          // Invalidate any in-flight hydration before clearing account state.
          // Its generation checks must fail rather than repopulating the
          // signed-out provider after this event.
          ++startupGenerationRef.current;
          accountGenerationRef.current += 1;
          currentUserIdRef.current = null;
          currentUserGenerationRef.current = null;
          setIsAuthenticated(false);
          setAuthenticatedUserId(null);
          setGuestWardrobeSyncState({
            syncing: false, pending: 0, capacity: false, failed: 0, failureMessage: null, notice: null,
          });
          setGuestPendingWardrobeItems([]);
          setProfile(defaultProfile);
          setWardrobeItems([]);
          updateWardrobePagination(0, 0);
          setFreeSelectedItemIds([]);
          setIsPremium(false);
          isPremiumRef.current = false;
          setRotationState(INITIAL_ROTATION_STATE);
          setWearHistory([]);
          setReactions([]);
          setMoodOfDay(null);
          setSavedLooks([]);
          setOrphanedItems([]);
          setRecommendationSlots([]);
          setSlotsInitialized(false);
        }

        // Re-read premium status after a token refresh so subscription changes
        // made on another device (e.g. upgrading via the web) take effect without
        // requiring a full sign-out / sign-in cycle.
        if (event === 'TOKEN_REFRESHED' && session?.user) {
          const userId = session.user.id;
          // Only update if this is still the active user (guard against stale events)
          if (currentUserIdRef.current !== userId) return;
          const accountGeneration = accountGenerationRef.current;
          const startupGeneration = startupGenerationRef.current;
          // Do not call authenticatedApiRequest/getSession while Supabase is
          // dispatching an auth event; defer until its internal auth lock is released.
          const timer = setTimeout(() => {
            pendingEntitlementTimers.delete(timer);
            if (!active) return;
            void (async () => {
              const isCurrent = () =>
                active && isCurrentAccountRequest(userId, accountGeneration, startupGeneration);
              try {
                if (!isCurrent()) return;
                const entitlement = await fetchAuthoritativeEntitlement();
                if (!isCurrent()) return;
                setEntitlementUnavailable(false);
                if (isPremiumRef.current !== entitlement.isPremium) {
                  const [page, selection] = await Promise.all([
                    getWardrobeItems(userId),
                    getFreeWardrobeSelection(userId),
                  ]);
                  if (!isCurrent()) return;
                  const rows = [...page.items];
                  if (!entitlement.isPremium) {
                    const pageIds = new Set(rows.map(row => row.id));
                    const missingSelectionIds = selection.filter(id => !pageIds.has(id));
                    const selectedRows = await getSelectedWardrobeItems(userId, missingSelectionIds);
                    if (!isCurrent()) return;
                    rows.push(...selectedRows);
                  }
                  const mapped = rows.map(mapDbRowToWardrobeItem);
                  await hydrateWardrobePhotos(mapped, isCurrent);
                  if (!isCurrent()) return;
                  setWardrobeItems(mapped);
                  updateWardrobePagination(page.totalCount, page.items.length);
                  setFreeSelectedItemIds(selection);
                  isPremiumRef.current = entitlement.isPremium;
                }
                setIsPremium(entitlement.isPremium);
                isPremiumRef.current = entitlement.isPremium;
              } catch (error) {
                if (!isCurrent()) return;
                setEntitlementUnavailable(true);
                setIsPremium(false);
                isPremiumRef.current = false;
                reportError(error, 'entitlement_refresh', { dependency: 'supabase' });
              }
            })();
          }, 0);
          pendingEntitlementTimers.add(timer);
        }
      }
    );
    return () => {
      active = false;
      pendingEntitlementTimers.forEach(clearTimeout);
      subscription.unsubscribe();
    };
  }, []);

  const profileBlueprintKey = `${profile.styleGoalPrimary || ''}-${profile.styleGoalSecondary || ''}-${profile.bodyType || ''}-${profile.lifestyleWork}-${profile.lifestyleCasual}-${profile.lifestyleEvents}-${profile.lifestyleActive ?? 0}-${profile.lifestyleBrunch ?? 0}-${profile.constraints.noSleeveless}-${profile.constraints.noShortSkirts}-${profile.constraints.maxHeelHeight}`;

  useEffect(() => {
    if (!isLoading && !slotsInitialized) {
      const blueprint = getProfileBlueprint(profile);
      const active = selectActiveWardrobeItems(wardrobeItems, isPremium, profile.isGuest === true, freeSelectedItemIds);
      const slots = initializeSlots(active, blueprint);
      setRecommendationSlots(slots);
      setSlotsInitialized(true);
      if (currentUserIdRef.current === null) {
        AsyncStorage.setItem(STORAGE_KEYS.slots, JSON.stringify(
          slots.map(s => ({ id: s.id, status: s.status, matchedItemId: s.matchedItemId }))
        ));
      }
    }
  }, [isLoading, slotsInitialized, wardrobeItems, isPremium, profile.isGuest, freeSelectedItemIds]);

  useEffect(() => {
    if (slotsInitialized) {
      const blueprint = getProfileBlueprint(profile);
      const active = selectActiveWardrobeItems(wardrobeItems, isPremium, profile.isGuest === true, freeSelectedItemIds);
      const slots = initializeSlots(active, blueprint);
      setRecommendationSlots(slots);
      if (currentUserIdRef.current === null) {
        AsyncStorage.setItem(STORAGE_KEYS.slots, JSON.stringify(
          slots.map(s => ({ id: s.id, status: s.status, matchedItemId: s.matchedItemId }))
        ));
      }
    }
  }, [profileBlueprintKey, isPremium, wardrobeItems, slotsInitialized, profile.isGuest, freeSelectedItemIds]);

  const loadData = async () => {
    const generation = ++startupGenerationRef.current;
    setStartupError(false);
    setDataUnavailable(false);
    setEntitlementUnavailable(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('startup initialization timeout')), 15000);
    });
    try {
      await Promise.race([loadDataInner(generation), timeout]);
    } catch (error) {
      if (isCurrentStartupGeneration(generation, startupGenerationRef.current)) {
        if (!(error instanceof Error && error.message === 'stale account hydration')) {
          setStartupError(true);
          reportError(error, 'startup_initialization', { dependency: 'app_bootstrap' });
        }
      }
    } finally {
      if (timer) clearTimeout(timer);
      if (isCurrentStartupGeneration(generation, startupGenerationRef.current)) {
        setIsLoading(false);
        setAppReady(true);
      }
    }
  };

  const loadDataInner = async (generation: number) => {
    let startingUserId = currentUserIdRef.current;
    let startingAccountGeneration = accountGenerationRef.current;
    const assertCurrent = () => {
      if (!isCurrentStartupGeneration(generation, startupGenerationRef.current)) throw new Error('stale startup attempt');
      if (startingAccountGeneration !== accountGenerationRef.current || startingUserId !== currentUserIdRef.current) {
        throw new Error('stale account hydration');
      }
    };
    try {
      const [profileData, slotsData, rotationData, wearData, reactionsData, moodData, savedLooksData] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.profile),
        AsyncStorage.getItem(STORAGE_KEYS.slots),
        AsyncStorage.getItem(STORAGE_KEYS.rotation),
        AsyncStorage.getItem(STORAGE_KEYS.wearHistory),
        AsyncStorage.getItem(STORAGE_KEYS.reactions),
        AsyncStorage.getItem(STORAGE_KEYS.mood),
        AsyncStorage.getItem(STORAGE_KEYS.savedLooks),
      ]);
      assertCurrent();
      const loadedProfile: UserProfile = profileData ? mergeProfile(JSON.parse(profileData)) : defaultProfile;
      if (profileData) setProfile(loadedProfile);
      const { data: { session: initSession }, error: sessionError } = await supabase.auth.getSession();
      assertCurrent();
      if (sessionError) throw sessionError;
      const mayLoadGuestCache = !initSession?.user && !currentUserIdRef.current && loadedProfile.isGuest === true;
      const wardrobeData = mayLoadGuestCache ? await AsyncStorage.getItem(STORAGE_KEYS.wardrobe) : null;
      assertCurrent();
      const rawItems: WardrobeItem[] = wardrobeData
        ? (JSON.parse(wardrobeData) as WardrobeItem[]).slice(0, GUEST_ITEM_CAP)
        : [];
      // ── Guest photo path normalisation ────────────────────────────────────
      // On Android, FileSystem.documentDirectory can change between app
      // updates. Guest items were saved as absolute paths
      // (`${documentDirectory}wardrobe_<uuid>.jpg`). If the directory
      // portion has shifted we silently rebase to the current value so
      // thumbnails keep rendering. Paths that don't match the
      // `wardrobe_*.jpg|png` guest naming convention are left untouched.
      const currentDocDir = FileSystem.documentDirectory ?? '';
      // ── Startup data migrations ────────────────────────────────────────────
      // Items missing dominantHsl/Lab are seeded from the colour-family centroid
      // (cheap pure math) so the scorer never sees null values on first load.
      // Texture and path migrations are also applied here before first render.
      const rebasedPathIds = new Set<string>();
      const seededItems = rawItems.map((it) => {
        // Rebase guest photo paths if documentDirectory has changed
        if (it.photoUri) {
          const rebased = rebaseGuestPhotoUri(it.photoUri, currentDocDir);
          if (rebased !== it.photoUri) {
            it = { ...it, photoUri: rebased };
            rebasedPathIds.add(it.id);
          }
        }
        // One-shot occasion migration (April 2026): the legacy `'date'` tag
        // was split into `'date-casual'` / `'date-dressy'`. Default forward
        // to `'date-dressy'` since the historical scorer band [3,7] sat
        // closer to the new dressy band than the casual one. Users can
        // re-tag explicitly if they prefer the casual variant.
        const occasionTags = (it.occasionTags ?? []).map(t =>
          (t as string) === 'date' ? 'date-dressy' : t,
        ) as typeof it.occasionTags;
        const withTags = occasionTags === it.occasionTags ? it : { ...it, occasionTags };
        // Unknown material/weight stay unknown in canonical guest data too.
        // The frozen scorer may interpret subtype fallbacks without storing them.
        const withTexture = withTags;
        if (withTexture.dominantHsl && withTexture.dominantLab) return withTexture;
        const hsl = withTexture.dominantHsl ?? centroidHsl(withTexture.colorFamily);
        const lab = withTexture.dominantLab ?? hslToLab(hsl.h, hsl.s, hsl.l);
        return { ...withTexture, dominantHsl: hsl, dominantLab: lab };
      });
      // A7 — resolve any storage paths from the AsyncStorage cache before
      // setting state.  Items saved during a previous session may have their
      // photoUri set to a raw storage path (e.g. "userId/itemId.jpg") which
      // needs a fresh signed URL on every cold start.
      const cachedPathItems = seededItems.filter(it => isStoragePath(it.photoUri));
      if (cachedPathItems.length > 0) {
        await Promise.all(
          cachedPathItems.map(async it => {
            try {
              it.photoUri = await resolveWardrobeImageUrl(it.photoUri);
            } catch {
              // signed URL will be resolved once the DB load completes
            }
          }),
        );
        assertCurrent();
      }
      if (mayLoadGuestCache && wardrobeData) {
        setWardrobeItems(seededItems);
        updateWardrobePagination(seededItems.length, seededItems.length);
      } else if (!mayLoadGuestCache) {
        setWardrobeItems([]);
        setFreeSelectedItemIds([]);
        updateWardrobePagination(0, 0);
      }
      if (mayLoadGuestCache && rebasedPathIds.size > 0) {
        AsyncStorage.setItem(STORAGE_KEYS.wardrobe, JSON.stringify(seededItems));
      }
      // ── Temp-cache URI integrity check ────────────────────────────────────
      // Authenticated-user items reference their Supabase Storage URL (https://)
      // or, briefly, the ephemeral local URI that was used before the upload
      // completed. If the app is backgrounded during an upload iOS may purge
      // the temp cache, leaving a stale file:// URI that will never resolve.
      // We detect this at load time and warn so developers can observe it in
      // logs / Sentry before users report broken thumbnails. Guest photos use
      // the `wardrobe_*` naming convention and are already handled by the
      // rebase logic above — skip them here.
      const nonGuestFileUris = mayLoadGuestCache
        ? seededItems.filter(it => it.photoUri?.startsWith('file://') && !isGuestPhotoUri(it.photoUri))
        : [];
      // Immediately surface items with a completely absent photoUri — these
      // indicate a save that was interrupted before the URI was ever written.
      const noPhotoUriItems = detectNoPhotoOrphans(seededItems);
      if (mayLoadGuestCache && noPhotoUriItems.length > 0) {
        setOrphanedItems(prev => {
          const existing = new Set(prev.map(o => o.id));
          const toAdd = noPhotoUriItems.filter(it => !existing.has(it.id));
          return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
        });
      }
      if (nonGuestFileUris.length > 0) {
        const recoveryAccountGeneration = accountGenerationRef.current;
        const recoveryUserId = currentUserIdRef.current;
        setTimeout(async () => {
          try {
            if (
              !isCurrentStartupGeneration(generation, startupGenerationRef.current) ||
              accountGenerationRef.current !== recoveryAccountGeneration ||
              currentUserIdRef.current !== recoveryUserId
            ) return;
            const { orphans: unreachableItems, recovered: recoveredUpdates } =
            await detectFileOrphans(
              nonGuestFileUris,
              uri => FileSystem.getInfoAsync(uri),
              (uid, itemId) => recoverWardrobeImageUrl(uid, itemId).then(u => u ?? null),
              currentUserIdRef.current,
              // Guard against Android post-update documentDirectory shifts:
              // if the item's file:// path used a prefix that changed between
              // app versions, compute the candidate path under the current
              // documentDirectory and let detectFileOrphans verify existence
              // before falling through to cloud recovery or orphan status.
              (uri: string) => {
                if (!currentDocDir || !uri.startsWith('file://')) return uri;
                const filename = uri.split('/').pop() ?? '';
                return filename ? `${currentDocDir}${filename}` : uri;
              },
            );
          if (
            !isCurrentStartupGeneration(generation, startupGenerationRef.current) ||
            accountGenerationRef.current !== recoveryAccountGeneration ||
            currentUserIdRef.current !== recoveryUserId
          ) return;
          if (Object.keys(recoveredUpdates).length > 0) {
            console.log(
              `[Amodka] Recovered ${Object.keys(recoveredUpdates).length} wardrobe photo(s) from Storage`,
            );
            setWardrobeItems(prev => {
              if (
                !isCurrentStartupGeneration(generation, startupGenerationRef.current) ||
                accountGenerationRef.current !== recoveryAccountGeneration ||
                currentUserIdRef.current !== recoveryUserId
              ) return prev;
              const next = prev.map(it =>
                recoveredUpdates[it.id] ? { ...it, photoUri: recoveredUpdates[it.id] } : it,
              );
              if (recoveryUserId === null) AsyncStorage.setItem(STORAGE_KEYS.wardrobe, JSON.stringify(next));
              return next;
            });
          }
          for (const item of unreachableItems) {
            console.warn(
              `[Amodka] Wardrobe photo missing and not found in Storage — ` +
              `item id=${item.id} subType=${item.subType} uri=${item.photoUri}`,
            );
          }
          // Surface items whose photo could not be recovered so the user can
          // choose to remove or re-add them.
            if (
              unreachableItems.length > 0 &&
              isCurrentStartupGeneration(generation, startupGenerationRef.current) &&
              accountGenerationRef.current === recoveryAccountGeneration &&
              currentUserIdRef.current === recoveryUserId
            ) {
              setOrphanedItems(prev => {
                const existing = new Set(prev.map(o => o.id));
                const toAdd = unreachableItems.filter(it => !existing.has(it.id));
                return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
              });
            }
          } catch (error) {
            reportError(error, 'orphan_scan', { dependency: 'local_storage' });
          }
        }, 1000);
      }
      // Phase 2 image refinement only runs if there is genuine legacy work to
      // do (some item lacked perceptual fields). Items added through the
      // current upload flow already carry precise per-pixel values and are
      // never reprocessed — that would burn API calls and risk overwriting
      // good values with marginally different ones.
      if (rotationData) setRotationState(JSON.parse(rotationData));
      // Migrate persisted wear history + reactions from the legacy single
      // `'date'` scenario to `'date-dressy'` so labels/lookups don't blank
      // out for users with existing logs.
      if (wearData) {
        const parsed: WearEntry[] = JSON.parse(wearData);
        let mutated = false;
        const migrated = parsed.map(e => {
          if ((e.occasion as string) === 'date') {
            mutated = true;
            return { ...e, occasion: 'date-dressy' as const };
          }
          return e;
        });
        setWearHistory(migrated);
        if (mutated && mayLoadGuestCache) AsyncStorage.setItem(STORAGE_KEYS.wearHistory, JSON.stringify(migrated));
      }
      if (reactionsData) {
        const parsed: OutfitReaction[] = JSON.parse(reactionsData);
        let mutated = false;
        const migrated = parsed.map(r => {
          if ((r.scenario as string) === 'date') {
            mutated = true;
            return { ...r, scenario: 'date-dressy' as const };
          }
          return r;
        });
        setReactions(migrated);
        if (mutated && mayLoadGuestCache) AsyncStorage.setItem(STORAGE_KEYS.reactions, JSON.stringify(migrated));
      }
      if (moodData) setMoodOfDay(JSON.parse(moodData));
      if (savedLooksData) setSavedLooks(JSON.parse(savedLooksData));
      if (slotsData && mayLoadGuestCache) {
        // Always trust strict matcher recomputation against current items and
        // current blueprint — guarantees that legacy persisted statuses from a
        // looser matcher are corrected on load. Persisted status is no longer
        // honoured because slot ownership is fully derivable from items.
        const blueprint = getProfileBlueprint(loadedProfile);
        const fullSlots = initializeSlots(seededItems, blueprint);
        setRecommendationSlots(fullSlots);
        AsyncStorage.setItem(STORAGE_KEYS.slots, JSON.stringify(
          fullSlots.map(s => ({ id: s.id, status: s.status, matchedItemId: s.matchedItemId }))
        ));
        setSlotsInitialized(true);
      }
      // Check for an existing Supabase session and load DB data before
      // signalling ready — eliminates the race with onAuthStateChange.
      if (initSession?.user) {
        const initUserId = initSession.user.id;
        const initAuthName: string =
          initSession.user.user_metadata?.full_name ||
          initSession.user.user_metadata?.name ||
          '';
        if (shouldClaimStartupHydration(
          currentUserIdRef.current,
          currentUserGenerationRef.current,
          initUserId,
          generation,
        )) {
          if (currentUserIdRef.current !== initUserId) {
            accountGenerationRef.current += 1;
            setWardrobeItems([]);
            setFreeSelectedItemIds([]);
            updateWardrobePagination(0, 0);
            setIsPremium(false);
            isPremiumRef.current = false;
            setOrphanedItems([]);
            setRecommendationSlots([]);
            setSlotsInitialized(false);
            setLastAddedSuggestions([]);
            setLastAddedAnchorId(null);
            setActiveLastAddedAnchorId(null);
            setAddedLooksPrompt(null);
            setGuestPendingWardrobeItems([]);
          }
          currentUserIdRef.current = initUserId;
          await setRevenueCatIdentity(initUserId).catch(error =>
            reportError(error, 'revenuecat_identity', { dependency: 'revenuecat' }),
          );
          currentUserGenerationRef.current = generation;
          startingUserId = initUserId;
          startingAccountGeneration = accountGenerationRef.current;
          await loadUserDataFromDB(initUserId, initAuthName, loadedProfile, generation);
          assertCurrent();
        }
        setIsAuthenticated(true);
        setAuthenticatedUserId(initUserId);
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'stale account hydration') return;
      reportError(error, 'startup_hydration', { dependency: 'app_context' });
      throw error;
    }
  };

  // ── Load all user data from Supabase DB ───────────────────────────────────
  // Called from loadData() on initial mount (when a session already exists in
  // SecureStore) and from onAuthStateChange for subsequent SIGNED_IN events.
  // The dedup guard in both call sites (currentUserIdRef) prevents double-loads.
  const loadUserDataFromDB = async (
    userId: string,
    authName: string,
    localSnap: UserProfile | null,
    startupGeneration?: number,
  ) => {
    const accountGeneration = accountGenerationRef.current;
    const assertCurrent = () => {
      if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) {
        throw new Error('stale account hydration');
      }
      if (startupGeneration !== undefined && !isCurrentStartupGeneration(startupGeneration, startupGenerationRef.current)) {
        throw new Error('stale startup attempt');
      }
    };
    assertCurrent();
    let guestProfileSnapshot = localSnap;
    // Hide cached/previous-account preferences while the authoritative read runs.
    // The explicit guest snapshot remains available only to the migration below.
    setProfile({ ...defaultProfile, isGuest: false });

    try {
      const [
        dbProfile, wardrobePage, freeSelection, _slots, logs,
        _cursors, _affinitySignals, _pairSignals,
      ] = await Promise.all([
        getUserProfile(userId),
        getWardrobeItems(userId),
        getFreeWardrobeSelection(userId),
        getSlotStatuses(userId),
        getWearLogs(userId),
        getRotationCursors(userId),
        getAffinitySignals(userId),
        getPairAffinitySignals(userId),
      ]);
      assertCurrent();

      // Resolve the guest-data rule only from the authenticated account's
      // server snapshot, and durably record it before claiming or writing any
      // guest rows/profile. A read failure exits with the guest cache intact.
      const journal = await guestWardrobeSync.list();
      assertCurrent();
      const hasPendingOwnerClaim = journal.some((record): record is GuestMigrationEntry =>
        isGuestMigrationEntry(record) && record.ownerId === userId && !record.synced,
      );
      let cachedGuestItems: WardrobeItem[] | null = null;
      if (guestProfileSnapshot?.isGuest === true) {
        const rawGuestItems = await AsyncStorage.getItem(STORAGE_KEYS.wardrobe);
        assertCurrent();
        cachedGuestItems = rawGuestItems ? JSON.parse(rawGuestItems) as WardrobeItem[] : [];
      }
      const needsGuestDisposition = guestProfileSnapshot?.isGuest === true || hasPendingOwnerClaim;
      let guestDisposition: 'absorb' | 'discard' | null = null;
      if (needsGuestDisposition) {
        guestDisposition = await guestWardrobeSync.getDecision(userId);
        if (!guestDisposition) {
          const decision = decideGuestDataDisposition(dbProfile, wardrobePage.totalCount);
          guestDisposition = await guestWardrobeSync.decide(userId, decision);
        }
        assertCurrent();

        if (guestDisposition === 'absorb') {
          if (guestProfileSnapshot?.isGuest === true) {
            await guestWardrobeSync.claim(userId, cachedGuestItems ?? []);
            assertCurrent();
          }
        } else {
          const discardGuestCache = guestProfileSnapshot?.isGuest === true;
          const journalPhotoUris = await guestWardrobeSync.discardOwner(userId);
          assertCurrent();
          const photoUris = [
            ...(cachedGuestItems ?? []).map(item => item.photoUri),
            ...journalPhotoUris,
          ].map(uri => uri ? rebaseGuestPhotoUri(uri, FileSystem.documentDirectory ?? '') : uri);
          const cleanupComplete = await clearAccountDeviceData({
            removeStorageKeys: async keys => {
              if (discardGuestCache) await AsyncStorage.multiRemove([...keys]);
            },
            photoUris,
            documentDirectory: FileSystem.documentDirectory,
            deleteAsync: FileSystem.deleteAsync,
            clearSignedPhotoCache: clearSignedWardrobeUrlCache,
          });
          assertCurrent();
          if (!cleanupComplete) {
            console.warn('[guest-migration] Some confirmed guest photo cleanup remains on this device');
          }
          if (discardGuestCache) guestProfileSnapshot = null;
        }
      }

      const pageIds = new Set(wardrobePage.items.map(item => item.id));
      const missingSelectionIds = freeSelection.filter(id => !pageIds.has(id));
      const selectedRows = await getSelectedWardrobeItems(userId, missingSelectionIds);
      assertCurrent();
      const wardrobeRows = [
        ...wardrobePage.items,
        ...selectedRows,
      ];
      updateWardrobePagination(wardrobePage.totalCount, wardrobePage.items.length);
      setFreeSelectedItemIds(freeSelection);

      // Load saved looks separately — table may not exist yet for some users
      const dbSavedLooks = await getSavedLooks(userId).catch(() => []);
      assertCurrent();

      // A "blank" account has never completed onboarding on this or any device
      // The local snapshot has onboarding data if the guest completed the quiz
      const guestHasData = hasMigratableGuestProfile(guestProfileSnapshot);

      let hydratedProfile: UserProfile;
      if (guestDisposition === 'absorb' && guestHasData && guestProfileSnapshot) {
        // Guest created a new account — carry their onboarding preferences forward
        await upsertUserProfile({
          id: userId,
          name: guestProfileSnapshot.name || authName || undefined,
          body_type: guestProfileSnapshot.bodyType ?? undefined,
          eye_color: guestProfileSnapshot.eyeColor ?? undefined,
          skin_tone: guestProfileSnapshot.skinTone ?? undefined,
          undertone: guestProfileSnapshot.undertone ?? undefined,
          style_goals: [guestProfileSnapshot.styleGoalPrimary, guestProfileSnapshot.styleGoalSecondary].filter(Boolean) as string[],
          secondary_goal: guestProfileSnapshot.styleGoalSecondary ?? undefined,
          lifestyle: {
            work: guestProfileSnapshot.lifestyleWork,
            casual: guestProfileSnapshot.lifestyleCasual,
            events: guestProfileSnapshot.lifestyleEvents,
            active: guestProfileSnapshot.lifestyleActive ?? 0,
            brunch: guestProfileSnapshot.lifestyleBrunch ?? 0,
          },
          constraints: profileConstraints(guestProfileSnapshot),
          onboarding_complete: guestProfileSnapshot.onboardingComplete ?? false,
        });
        assertCurrent();
        hydratedProfile = mergeProfile({
          ...guestProfileSnapshot, isGuest: false,
          name: guestProfileSnapshot.name || authName || '',
        });
      } else {
        // Do not overwrite an existing account profile with provider metadata.
        if (!dbProfile) {
          await upsertUserProfile({ id: userId, name: authName || undefined });
          assertCurrent();
        }
        hydratedProfile = hydrateAccountProfile(dbProfile, authName);
      }
      // Consume the guest marker only after a successful migration/read, so a
      // later account cannot import an already-migrated guest's preferences.
      await AsyncStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(hydratedProfile));
      assertCurrent();
      setProfile(hydratedProfile);

      {
        const mapped: WardrobeItem[] = wardrobeRows.map(mapDbRowToWardrobeItem);
        // ── Stale file:// URI recovery (DB path) ──────────────────────────────
        // If the DB row's image_url is a file:// URI (upload was interrupted
        // before the cleaned_image_url was written back), silently swap it for
        // the Supabase Storage public URL so thumbnails render immediately.
        const staleDbItems = mapped.filter(it => it.photoUri.startsWith('file://'));
        if (staleDbItems.length > 0) {
          const recoveryMap: Record<string, string> = {};
          await Promise.all(
            staleDbItems.map(async it => {
              try {
                const remoteUrl = await recoverWardrobeImageUrl(userId, it.id);
                if (remoteUrl) {
                  recoveryMap[it.id] = remoteUrl;
                  console.log(
                    `[Amodka] Recovered DB wardrobe photo from Storage — ` +
                    `item id=${it.id} subType=${it.subType}`,
                  );
                } else {
                  console.warn(
                    `[Amodka] DB wardrobe photo missing and not found in Storage — ` +
                    `item id=${it.id} subType=${it.subType}`,
                  );
                }
              } catch (err) {
                console.warn(`[Amodka] Could not recover DB wardrobe photo — item id=${it.id}`, err);
              }
            }),
          );
          assertCurrent();
          if (Object.keys(recoveryMap).length > 0) {
            for (const item of mapped) {
              if (recoveryMap[item.id]) item.photoUri = recoveryMap[item.id];
            }
          }
          // Surface items whose DB photo could not be recovered so the user
          // can choose to remove or re-add them.
          const unrecoverableDb = staleDbItems.filter(it => !recoveryMap[it.id]);
          if (unrecoverableDb.length > 0) {
            setOrphanedItems(prev => {
              const existing = new Set(prev.map(o => o.id));
              const toAdd = unrecoverableDb.filter(it => !existing.has(it.id));
              return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
            });
          }
        }
        // Resolve storage paths (new items stored with path instead of public URL)
        // to short-lived signed URLs for display. Must run after file:// recovery
        // so the two passes do not overlap.
        const storagePathItems = mapped.filter(it => it.storagePath);
        await hydrateWardrobePhotos(
          storagePathItems,
          () => isCurrentAccountRequest(userId, accountGeneration, startupGeneration),
        );
        // URL recovery can outlive the startup attempt that began hydration.
        // Do not let a stale listener completion publish its item snapshot.
        assertCurrent();
        setWardrobeItems(mapped);
        updateWardrobePagination(wardrobePage.totalCount, wardrobePage.items.length);
      }

      try {
        const entitlement = await fetchAuthoritativeEntitlement();
        assertCurrent();
        setEntitlementUnavailable(false);
        setIsPremium(entitlement.isPremium);
        isPremiumRef.current = entitlement.isPremium;
      } catch (error) {
        if (startupGeneration !== undefined && !isCurrentStartupGeneration(startupGeneration, startupGenerationRef.current)) {
          throw error;
        }
        setEntitlementUnavailable(true);
        setIsPremium(false);
        isPremiumRef.current = false;
        reportError(error, 'entitlement_retrieval', { dependency: 'supabase' });
      }

      if (logs && logs.length > 0) {
        const mappedLogs: WearEntry[] = logs.map((l: any) => ({
          id: l.id,
          date: l.logged_at?.slice(0, 10) ?? '',
          occasion: l.occasion ?? 'casual',
          outfitFingerprint: l.outfit_fingerprint ?? '',
          itemIds: l.item_ids ?? [],
          loggedAt: l.logged_at ?? new Date().toISOString(),
        }));
        setWearHistory(mappedLogs);
      }

      if (dbSavedLooks.length > 0) {
        const mappedLooks: SavedLook[] = dbSavedLooks.map((l: any) => ({
          id: l.id,
          customName: l.custom_name || undefined,
          savedAt: l.saved_at,
        }));
        setSavedLooks(mappedLooks);
      }
      if (guestDisposition) {
        assertCurrent();
        await guestWardrobeSync.completeDecision(userId);
        assertCurrent();
      }
    } catch (err: any) {
      if (err instanceof Error && err.message === 'stale account hydration') return;
      if (startupGeneration !== undefined && startupGeneration !== startupGenerationRef.current) {
        throw err;
      }
      setDataUnavailable(true);
      reportError(err, 'profile_wardrobe_hydration', { dependency: 'supabase' });
    }
  };

  const refreshPremiumEntitlement = useCallback(async (rejectUnavailable = false): Promise<boolean> => {
    // Concierge needs a confirmed false, not a failed/superseded read.
    // Existing callers retain the fail-closed boolean contract by default.
    const unavailable = () => {
      if (rejectUnavailable) throw new Error('Premium verification is unavailable or superseded');
      return false;
    };
    const userId = currentUserIdRef.current;
    if (!userId) return unavailable();
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    const isCurrent = () =>
      currentUserIdRef.current === userId &&
      accountGenerationRef.current === accountGeneration &&
      isCurrentStartupGeneration(startupGeneration, startupGenerationRef.current);
    const entitlement = await readCurrentEntitlement(
      fetchAuthoritativeEntitlement,
      isCurrent,
      rejectUnavailable,
      error => {
        setEntitlementUnavailable(true);
        isPremiumRef.current = false;
        setIsPremium(false);
        reportError(error, 'entitlement_refresh', { dependency: 'supabase' });
      },
    );
    if (!entitlement) return false;
    try {
      if (isPremiumRef.current && !entitlement.isPremium) {
        const selection = await getFreeWardrobeSelection(userId);
        if (!isCurrent()) return unavailable();
        const pageIds = new Set(wardrobeItemsRef.current.map(item => item.id));
        const missingIds = selection.filter(id => !pageIds.has(id));
        const selectedRows = await getSelectedWardrobeItems(userId, missingIds);
        if (!isCurrent()) return unavailable();
        const selectedItems = selectedRows.map(mapDbRowToWardrobeItem);
        await hydrateWardrobePhotos(selectedItems, isCurrent);
        if (!isCurrent()) return unavailable();
        setWardrobeItems(previous => {
          const existing = new Set(previous.map(item => item.id));
          return [...previous, ...selectedItems.filter(item => !existing.has(item.id))];
        });
        setFreeSelectedItemIds(selection);
      }
      if (!isCurrent()) return unavailable();
      setEntitlementUnavailable(false);
      isPremiumRef.current = entitlement.isPremium;
      setIsPremium(entitlement.isPremium);
      return entitlement.isPremium;
    } catch (error) {
      if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return unavailable();
      setEntitlementUnavailable(true);
      isPremiumRef.current = false;
      setIsPremium(false);
      reportError(error, 'entitlement_refresh', { dependency: 'supabase' });
      if (rejectUnavailable) throw error;
      return false;
    }
  }, []);


  const updateProfile = useCallback((updates: Partial<UserProfile>) => {
    setProfile(prev => {
      const updated = {
        ...prev,
        ...updates,
        constraints: mergeProfileConstraints(prev.constraints, updates.constraints ?? {}),
      };
      AsyncStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(updated));
      if (currentUserIdRef.current) {
        upsertUserProfile({
          id: currentUserIdRef.current,
          name: updated.name || undefined,
          body_type: updated.bodyType ?? undefined,
          eye_color: updated.eyeColor ?? undefined,
          skin_tone: updated.skinTone ?? undefined,
          undertone: updated.undertone ?? undefined,
          style_goals: [updated.styleGoalPrimary, updated.styleGoalSecondary].filter(Boolean) as string[],
          secondary_goal: updated.styleGoalSecondary ?? undefined,
          lifestyle: { work: updated.lifestyleWork, casual: updated.lifestyleCasual, events: updated.lifestyleEvents, active: updated.lifestyleActive ?? 0, brunch: updated.lifestyleBrunch ?? 0 },
          constraints: profileConstraints(updated),
          onboarding_complete: updated.onboardingComplete,
        }).catch(console.error);
      }
      return updated;
    });
  }, []);

  const queueAddedLooksPrompt = useCallback((prompt: AddedLooksPrompt) => {
    setAddedLooksPrompt({ ...prompt });
  }, []);
  const dismissAddedLooksPrompt = useCallback(() => setAddedLooksPrompt(null), []);
  const activateLastAddedSuggestions = useCallback((anchorItemId: string) => {
    setActiveLastAddedAnchorId(anchorItemId);
    setAddedLooksPrompt(null);
  }, []);
  const clearLastAddedSuggestions = useCallback(() => {
    setLastAddedSuggestions([]);
    setLastAddedAnchorId(null);
    setActiveLastAddedAnchorId(null);
  }, []);

  const clearDeletedAccountLocalData = useCallback(async () => {
    const photoUris = wardrobeItemsRef.current.map(item => item.photoUri);
    const deletingOwner = currentUserIdRef.current;
    ++startupGenerationRef.current;
    accountGenerationRef.current += 1;
    currentUserIdRef.current = null;
    currentUserGenerationRef.current = null;
    setAuthSessionEnded(true);
    setIsAuthenticated(false);
    setAuthenticatedUserId(null);
    setProfile(defaultProfile);
    setWardrobeItems([]);
    setWardrobeTotalCount(0);
    setWardrobeLoadedCount(0);
    setFreeSelectedItemIds([]);
    setIsPremium(false);
    isPremiumRef.current = false;
    setRotationState(INITIAL_ROTATION_STATE);
    setWearHistory([]);
    setReactions([]);
    setMoodOfDay(null);
    setSavedLooks([]);
    setOrphanedItems([]);
    setRecommendationSlots([]);
    setSlotsInitialized(false);
    setLastAddedSuggestions([]);
    setLastAddedAnchorId(null);
    setActiveLastAddedAnchorId(null);
    setAddedLooksPrompt(null);
    setWeather(null);
    setWeatherLoading(false);
    setGuestWardrobeSyncState({
      syncing: false, pending: 0, capacity: false, failed: 0, failureMessage: null, notice: null,
    });
    setGuestPendingWardrobeItems([]);
    wardrobeItemsRef.current = [];
    pendingPhotoCleanupsRef.current = [];

    let journalCleared = true;
    if (deletingOwner) {
      try {
        photoUris.push(...(await guestWardrobeSync.removeOwner(deletingOwner))
          .map(uri => uri ? rebaseGuestPhotoUri(uri, FileSystem.documentDirectory ?? '') : uri));
      } catch {
        journalCleared = false;
      }
    }
    await pendingPhotoCleanupQueueRef.current.catch(() => undefined);

    const cacheCleared = await clearAccountDeviceData({
      removeStorageKeys: async keys => {
        pendingPhotoCleanupsRef.current = [];
        await AsyncStorage.multiRemove([...keys]);
      },
      photoUris,
      documentDirectory: FileSystem.documentDirectory,
      deleteAsync: FileSystem.deleteAsync,
      clearSignedPhotoCache: clearSignedWardrobeUrlCache,
    });

    return cacheCleared && journalCleared;
  }, []);

  // ── Weather (Open-Meteo, no API key) ─────────────────────────────────────
  // Cached snapshot loads instantly on mount; a fresh fetch runs in the
  // background. When the user disables the toggle we drop the cache so we
  // never silently keep a stale forecast in memory.
  const refreshWeather = useCallback(async () => {
    setWeatherLoading(true);
    try {
      const fresh = await loadWeather(true);
      if (fresh) setWeather(fresh);
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    // Wait until persisted profile has hydrated — otherwise an opted-out user
    // could still get a permission prompt / network fetch on cold boot
    // because `defaultProfile.weatherEnabled` reads as undefined → "on".
    if (isLoading) return;
    if (profile.weatherEnabled === false) return;
    let cancelled = false;
    (async () => {
      const cached = await getCachedWeather();
      if (!cancelled && cached) setWeather(cached);
      // Show "Reading weather…" on the Home chip until the first forecast
      // resolves on cold boot, not just when the user manually refreshes.
      if (!cached) setWeatherLoading(true);
      try {
        const fresh = await loadWeather(false);
        if (!cancelled && fresh) setWeather(fresh);
      } finally {
        if (!cancelled) setWeatherLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isLoading, profile.weatherEnabled]);

  const setWeatherEnabled = useCallback((enabled: boolean) => {
    setProfile(prev => {
      const updated = { ...prev, weatherEnabled: enabled };
      AsyncStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(updated));
      return updated;
    });
    if (!enabled) {
      setWeather(null);
      clearCachedWeather();
    } else {
      // Kick off a fresh fetch so the chip lights up right away.
      refreshWeather();
    }
  }, [refreshWeather]);

  // ── Wear tracking ─────────────────────────────────────────────────────────────

  function outfitFingerprintOf(outfit: OutfitSet): string {
    return outfit.components.map(c => c.matchedItemId).filter(Boolean).sort().join('|');
  }

  const logWear = useCallback((outfit: OutfitSet) => {
    const fp = outfitFingerprintOf(outfit);
    const itemIds = outfit.components.map(c => c.matchedItemId).filter((id): id is string => Boolean(id));
    const entry: WearEntry = {
      id: Crypto.randomUUID(),
      date: todayString(),
      occasion: outfit.scenario,
      outfitFingerprint: fp,
      itemIds,
      loggedAt: new Date().toISOString(),
      heroId: outfit.heroId,
    };
    setWearHistory(prev => {
      const updated = [entry, ...prev];
      AsyncStorage.setItem(STORAGE_KEYS.wearHistory, JSON.stringify(updated));
      if (currentUserIdRef.current) {
        insertWearLog({
          id: entry.id,
          user_id: currentUserIdRef.current,
          outfit_fingerprint: fp,
          item_ids: itemIds,
          occasion: outfit.scenario,
        }).catch(console.error);
        itemIds.forEach(itemId => {
          insertAffinitySignal({
            user_id: currentUserIdRef.current!,
            item_id: itemId,
            signal_type: 'worn',
            weight: 1,
          }).catch(console.error);
        });
      }
      return updated;
    });
  }, []);

  const undoWear = useCallback((entryId: string) => {
    runWearLogUndo(
      entryId,
      () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
      id => setWearHistory(prev => {
        const updated = prev.filter(e => e.id !== id);
        AsyncStorage.setItem(STORAGE_KEYS.wearHistory, JSON.stringify(updated));
        if (currentUserIdRef.current) {
          deleteWearLog(currentUserIdRef.current, id).catch(console.error);
        }
        return updated;
      }),
    );
  }, []);

  const todaysWear = useMemo(() => {
    const today = todayString();
    return wearHistory.filter(e => e.date === today);
  }, [wearHistory]);

  const getItemWearCount = useCallback(
    (itemId: string) => wearHistory.filter(e => e.itemIds.includes(itemId)).length,
    [wearHistory],
  );

  const isWornToday = useCallback(
    (outfit: OutfitSet) => {
      const fp = outfitFingerprintOf(outfit);
      const today = todayString();
      return wearHistory.some(e => e.date === today && e.outfitFingerprint === fp);
    },
    [wearHistory],
  );

  // ── Reactions ────────────────────────────────────────────────────────────────

  const reactToOutfit = useCallback((outfit: OutfitSet, type: ReactionType) => {
    const fp = outfitFingerprintOf(outfit);
    if (!fp) return;
    const today = todayString();
    setReactions(prev => {
      // Replace any existing reaction of the same type+fp from today (toggle)
      const withoutSameToday = prev.filter(
        r => !(r.outfitFingerprint === fp && r.date === today && r.type === type)
      );
      if (withoutSameToday.length < prev.length) {
        AsyncStorage.setItem(STORAGE_KEYS.reactions, JSON.stringify(withoutSameToday));
        return withoutSameToday; // toggle off
      }
      // Otherwise add new (and remove opposite type for today)
      const cleaned = prev.filter(
        r => !(r.outfitFingerprint === fp && r.date === today)
      );
      const entry: OutfitReaction = {
        id: Crypto.randomUUID(),
        outfitFingerprint: fp,
        type,
        date: today,
        scenario: outfit.scenario,
      };
      const updated = [entry, ...cleaned];
      AsyncStorage.setItem(STORAGE_KEYS.reactions, JSON.stringify(updated));
      if (currentUserIdRef.current) {
        const itemIds = outfit.components.map(c => c.matchedItemId).filter((id): id is string => Boolean(id));
        const signalType = type === 'love' ? 'love' : 'not_today';
        const weight = type === 'love' ? 1 : -0.5;
        itemIds.forEach(itemId => {
          insertAffinitySignal({
            user_id: currentUserIdRef.current!,
            item_id: itemId,
            signal_type: signalType,
            weight,
          }).catch(console.error);
        });
        for (let i = 0; i < itemIds.length; i++) {
          for (let j = i + 1; j < itemIds.length; j++) {
            insertPairAffinitySignal({
              user_id: currentUserIdRef.current!,
              item_id_a: itemIds[i],
              item_id_b: itemIds[j],
              signal_type: signalType,
              weight,
            }).catch(console.error);
          }
        }
      }
      return updated;
    });
  }, []);

  const clearOutfitReaction = useCallback((fingerprint: string) => {
    setReactions(prev => {
      const updated = prev.filter(r => r.outfitFingerprint !== fingerprint);
      AsyncStorage.setItem(STORAGE_KEYS.reactions, JSON.stringify(updated));
      return updated;
    });
  }, []);

  const getOutfitReaction = useCallback((outfit: OutfitSet): ReactionType | null => {
    const fp = outfitFingerprintOf(outfit);
    if (!fp) return null;
    const today = todayString();
    const todayReaction = reactions.find(r => r.outfitFingerprint === fp && r.date === today);
    return todayReaction?.type ?? null;
  }, [reactions]);

  // ── Mood of day ──────────────────────────────────────────────────────────────

  const todayMood: MoodGoal | null = useMemo(() => {
    const today = todayString();
    if (moodOfDay && moodOfDay.date === today) return moodOfDay.mood;
    return profile.defaultMood ?? null;
  }, [moodOfDay, profile.defaultMood]);

  const setTodayMood = useCallback((mood: MoodGoal | null) => {
    const today = todayString();
    const entry: MoodOfDay = { date: today, mood };
    setMoodOfDay(entry);
    AsyncStorage.setItem(STORAGE_KEYS.mood, JSON.stringify(entry));
  }, []);

  // ── Wardrobe mutations ───────────────────────────────────────────────────────

  const loadMoreWardrobeItems = useCallback((): Promise<void> => {
    const userId = currentUserIdRef.current;
    if (!userId) return Promise.resolve();
    if (wardrobeLoadPromiseRef.current) return wardrobeLoadPromiseRef.current;
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    const request = (async () => {
      if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
      const offset = wardrobeLoadedCountRef.current;
      if (offset >= wardrobeTotalCountRef.current) return;
      const page = await getWardrobeItems(userId, offset);
      if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
      const mapped = page.items.map(mapDbRowToWardrobeItem);
      await hydrateWardrobePhotos(mapped, () =>
        isCurrentAccountRequest(userId, accountGeneration, startupGeneration));
      if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
      setWardrobeItems(prev => {
        if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return prev;
        const ids = new Set(prev.map(item => item.id));
        return [...prev, ...mapped.filter(item => !ids.has(item.id))];
      });
      if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
      updateWardrobePagination(page.totalCount, Math.min(page.totalCount, offset + page.items.length));
    })();
    wardrobeLoadPromiseRef.current = request;
    void request.then(() => {
      if (wardrobeLoadPromiseRef.current === request) wardrobeLoadPromiseRef.current = null;
    }, () => {
      if (wardrobeLoadPromiseRef.current === request) wardrobeLoadPromiseRef.current = null;
    });
    return request;
  }, []);

  const loadAllWardrobeItems = useCallback(async (): Promise<void> => {
    const userId = currentUserIdRef.current;
    if (!userId) return;
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    while (wardrobeLoadPromiseRef.current) {
      await wardrobeLoadPromiseRef.current;
      if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
    }
    if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
    const correctionRevision = wardrobeCorrectionRevisionRef.current;
    const request = (async () => {
      let offset = 0;
      let total = wardrobeTotalCountRef.current;
      const rows: any[] = [];
      while (offset < total || offset === 0) {
        if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
        const page = await getWardrobeItems(userId, offset);
        if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
        rows.push(...page.items);
        total = page.totalCount;
        if (page.items.length === 0) {
          if (offset < total) throw new Error('Wardrobe pagination returned no rows before the exact total');
          break;
        }
        offset += page.items.length;
      }
      const mapped = rows.map(mapDbRowToWardrobeItem);
      await hydrateWardrobePhotos(mapped, () =>
        isCurrentAccountRequest(userId, accountGeneration, startupGeneration) &&
        correctionRevision === wardrobeCorrectionRevisionRef.current);
      if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
      // A refresh started before/during a correction cannot restore old truth.
      if (correctionRevision !== wardrobeCorrectionRevisionRef.current) return;
      setWardrobeItems(prev =>
        isCurrentAccountRequest(userId, accountGeneration, startupGeneration) ? mapped : prev,
      );
      if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
      updateWardrobePagination(total, rows.length);
    })();
    wardrobeLoadPromiseRef.current = request;
    try {
      await request;
    } finally {
      if (wardrobeLoadPromiseRef.current === request) wardrobeLoadPromiseRef.current = null;
    }
  }, []);

  const setFreeWardrobeSelection = useCallback(async (ids: string[]) => {
    if (!currentUserIdRef.current) {
      setFreeSelectedItemIds(ids);
      return;
    }
    const userId = currentUserIdRef.current;
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    await persistFreeWardrobeSelection(ids);
    if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
    setFreeSelectedItemIds(ids);
  }, []);

  useEffect(() => {
    let active = true;
    const userId = authenticatedUserId;
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    const isCurrent = () => active && !!userId &&
      isCurrentAccountRequest(userId, accountGeneration, startupGeneration);
    if (!userId) {
      setGuestWardrobeSyncState({
        syncing: false, pending: 0, capacity: false, failed: 0, failureMessage: null, notice: null,
      });
      setGuestPendingWardrobeItems([]);
      return;
    }
    if (!appReady || isLoading) return;
    const run = async () => {
      if (!isCurrent() || guestSyncRunningRef.current) return;
      const token = Symbol('guest-sync');
      guestSyncRunningRef.current = token;
      let pending = 0;
      try {
        const entries = (await guestWardrobeSync.list()).filter(entry => entry.ownerId === userId);
        if (!isCurrent()) return;
        const syncEntries = entries.filter((entry): entry is GuestMigrationEntry => isGuestMigrationEntry(entry));
        pending = syncEntries.filter(entry => !entry.synced).length;
        setGuestPendingWardrobeItems(selectPendingGuestWardrobeItems(
          entries, userId, new Set(wardrobeItemsRef.current.map(item => item.id)),
        ));
        if (!pending && !entries.some(entry => !entry.announced)) return;
        setGuestWardrobeSyncState({
          syncing: true, pending, capacity: false, failed: 0, failureMessage: null, notice: null,
        });
        const result = await guestWardrobeSync.sync(userId, isCurrent);
        if (!isCurrent() || !result) return;
        void retryPendingPhotoCleanup().catch(error =>
          console.warn('[wardrobe] Deferred photo cleanup did not complete', error),
        );
        const changed = result.pending < pending || entries.some(entry => entry.synced && !entry.announced);
        pending = result.pending;
        // Existing full refresh preserves account/correction guards and does
        // not write rotation, wear, profile, mood, reactions or saved looks.
        if (changed) {
          await loadAllWardrobeItems();
          const selected = await getFreeWardrobeSelection(userId);
          if (!isCurrent()) return;
          setFreeSelectedItemIds(selected);
        }
        const refreshedEntries = await guestWardrobeSync.list();
        if (!isCurrent()) return;
        setGuestPendingWardrobeItems(selectPendingGuestWardrobeItems(
          refreshedEntries, userId, new Set(wardrobeItemsRef.current.map(item => item.id)),
        ));
        const count = await guestWardrobeSync.takeNotice(userId);
        if (!isCurrent()) return;
        if (result.pending === 0) await guestWardrobeSync.completeDecision(userId);
        if (!isCurrent()) return;
        setGuestWardrobeSyncState({
          syncing: false, pending, capacity: result.capacity,
          failed: result.failed,
          failureMessage: refreshedEntries.find((entry): entry is GuestMigrationEntry =>
            isGuestMigrationEntry(entry) && entry.ownerId === userId && !entry.synced && Boolean(entry.uploadError),
          )?.uploadError ?? null,
          notice: count ? `Your ${count} ${count === 1 ? 'piece is' : 'pieces are'} now in your account.` : null,
        });
      } catch {
        if (isCurrent()) setGuestWardrobeSyncState(prev => ({ ...prev, syncing: false, pending }));
      } finally {
        if (guestSyncRunningRef.current === token) guestSyncRunningRef.current = null;
        if (isCurrent()) setGuestWardrobeSyncState(prev => ({ ...prev, syncing: false }));
      }
    };
    void run();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void run();
    });
    return () => {
      active = false;
      guestSyncRunningRef.current = null;
      subscription.remove();
    };
  }, [appReady, isLoading, authenticatedUserId, guestSyncRetryAttempt, loadAllWardrobeItems, retryPendingPhotoCleanup]);

  const commitAddedWardrobeItems = useCallback((
    items: WardrobeItem[],
    userId: string | null,
    accountGeneration: number,
    startupGeneration: number,
  ) => {
    const isCurrent = () => currentUserIdRef.current === userId &&
      accountGenerationRef.current === accountGeneration &&
      startupGenerationRef.current === startupGeneration;
    if (!isCurrent()) return;
    setWardrobeItems(prev => {
      if (!isCurrent()) return prev;
      const updated = [...items, ...prev];
      if (userId === null) AsyncStorage.setItem(STORAGE_KEYS.wardrobe, JSON.stringify(updated));
      return updated;
    });
    if (userId !== null && !isPremiumRef.current) {
      setFreeSelectedItemIds(prev => [...new Set([...prev, ...items.map(item => item.id)])]);
    }
    updateWardrobePagination(
      wardrobeTotalCountRef.current + items.length,
      wardrobeLoadedCountRef.current + (userId === null ? items.length : 0),
    );
    for (const item of items) {
      setRecommendationSlots(prev => {
        if (!isCurrent()) return prev;
        const updated = updateSlotsAfterAdd(prev, item);
        if (userId === null) {
          AsyncStorage.setItem(STORAGE_KEYS.slots, JSON.stringify(
            updated.map(s => ({ id: s.id, status: s.status, matchedItemId: s.matchedItemId }))
          ));
        }
        return updated;
      });
    }
    const latest = items[items.length - 1];
    if (latest) {
      const styling = projectWardrobeForStyling([...items, ...wardrobeItems]);
      setLastAddedAnchorId(latest.id);
      setActiveLastAddedAnchorId(null);
      setLastAddedSuggestions(generateOutfitsForItem(styling.v37Items[items.length - 1], styling.v37Items, profile, weather));
    }
  }, [profile, weather, wardrobeItems]);

  const addWardrobeItem = useCallback(async (item: Omit<WardrobeItem, 'createdAt'> & { id?: string }): Promise<void> => {
    const newItem: WardrobeItem = { ...item, id: item.id ?? Crypto.randomUUID(), createdAt: new Date().toISOString() };
    const userId = currentUserIdRef.current;
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    if (userId) {
      const payload = {
        id: newItem.id,
        user_id: userId,
        garment_type: newItem.category,
        sub_type: newItem.subType,
        color_family: newItem.colorFamily,
        description: newItem.description,
        occasion: newItem.occasionTags,
        image_url: (newItem as any).storagePath ?? newItem.photoUri,
        cleaned_image_url: (newItem as any).cleanedImageUrl,
        fabric: newItem.fabric,
        fit: newItem.fit,
        pattern: newItem.pattern,
        pattern_scale: newItem.patternScale,
        recommendation_semantics: serializeRecommendationSemantics(newItem),
      };
      if (/^(file|content):\/\//i.test(payload.image_url)) {
        throw new Error('Authenticated wardrobe images must be uploaded before saving.');
      }
      const result = await insertWardrobeItem(payload);
      if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
      newItem.id = result.id;
    }
    commitAddedWardrobeItems([newItem], userId, accountGeneration, startupGeneration);
  }, [commitAddedWardrobeItems]);

  const addWardrobeItems = useCallback(async (items: (Omit<WardrobeItem, 'createdAt'> & { id?: string })[]): Promise<void> => {
    if (items.length === 0) return;
    const prepared = items.map(item => ({
      ...item,
      id: item.id ?? Crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    } as WardrobeItem));
    const userId = currentUserIdRef.current;
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    if (userId) {
      const payloads = prepared.map(item => ({
        id: item.id,
        user_id: userId,
        garment_type: item.category,
        sub_type: item.subType,
        color_family: item.colorFamily,
        description: item.description,
        occasion: item.occasionTags,
        image_url: (item as any).storagePath ?? item.photoUri,
        cleaned_image_url: (item as any).cleanedImageUrl,
        fabric: item.fabric,
        fit: item.fit,
        pattern: item.pattern,
        pattern_scale: item.patternScale,
        recommendation_semantics: serializeRecommendationSemantics(item),
      }));
      if (payloads.some(payload => /^(file|content):\/\//i.test(payload.image_url))) {
        throw new Error('Authenticated wardrobe images must be uploaded before saving.');
      }
      const ids = await insertWardrobeItems(payloads);
      if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
      prepared.forEach((item, index) => { item.id = ids[index]; });
    }
    commitAddedWardrobeItems(prepared, userId, accountGeneration, startupGeneration);
  }, [commitAddedWardrobeItems]);

  const addWardrobeGroupItems = useCallback(async (
    items: (Omit<WardrobeItem, 'createdAt'> & { id?: string })[],
    relationship: {
      relationshipType: GarmentRelationshipType;
      relationshipConfidence?: number;
      sharedAttributes?: Record<string, unknown>;
    },
  ): Promise<void> => {
    if (items.length < 2 || items.length > 6) {
      throw new Error('A wardrobe group must contain between 2 and 6 items.');
    }
    const userId = currentUserIdRef.current;
    if (!userId) throw new Error('Wardrobe groups require an authenticated account.');
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    const prepared = items.map(item => ({
      ...item,
      id: item.id ?? Crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    } as WardrobeItem));
    const payloads = prepared.map(item => ({
      id: item.id,
      user_id: userId,
      garment_type: item.category,
      sub_type: item.subType,
      color_family: item.colorFamily,
      description: item.description,
      occasion: item.occasionTags,
      image_url: item.storagePath ?? item.photoUri,
      cleaned_image_url: (item as any).cleanedImageUrl,
      fabric: item.fabric,
      fit: item.fit,
      pattern: item.pattern,
      pattern_scale: item.patternScale,
      recommendation_semantics: serializeRecommendationSemantics(item),
    }));
    if (payloads.some(payload => /^(file|content):\/\//i.test(payload.image_url))) {
      throw new Error('Authenticated wardrobe images must be uploaded before saving.');
    }
    const ids = await insertWardrobeGroupItems(payloads, relationship);
    if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return;
    prepared.forEach((item, index) => { item.id = ids[index]; });
    commitAddedWardrobeItems(prepared, userId, accountGeneration, startupGeneration);
  }, [commitAddedWardrobeItems]);

  const replaceWardrobeItem = useCallback(async (
    existingId: string,
    replacement: WardrobeItemReplacement,
  ): Promise<void> => {
    const userId = currentUserIdRef.current;
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    const isCurrent = () => currentUserIdRef.current === userId &&
      accountGenerationRef.current === accountGeneration &&
      startupGenerationRef.current === startupGeneration;
    const currentItems = wardrobeItemsRef.current;
    const existingItem = currentItems.find(item => item.id === existingId);
    if (userId === null && !existingItem) {
      throw new Error(`[replaceWardrobeItem] Local wardrobe item not found: ${existingId}`);
    }
    const { cleanedImageUrl, ...replacementItem } = replacement;
    const mergeReplacement = (item: WardrobeItem): WardrobeItem => ({
      ...item,
      ...replacementItem,
      id: item.id,
      createdAt: item.createdAt,
    });

    if (userId !== null) {
      if (/^(file|content):\/\//i.test(replacement.storagePath ?? replacement.photoUri)) {
        throw new Error('Authenticated wardrobe images must be uploaded before saving.');
      }
      await replaceWardrobeItemInDB(userId, existingId, {
        garment_type: replacement.category,
        sub_type: replacement.subType,
        color_family: replacement.colorFamily,
        description: replacement.description,
        occasion: replacement.occasionTags,
        image_url: replacement.storagePath ?? replacement.photoUri,
        cleaned_image_url: cleanedImageUrl ?? null,
        fabric: replacement.fabric ?? null,
        fit: replacement.fit ?? null,
        pattern: replacement.pattern ?? null,
        pattern_scale: replacement.patternScale ?? null,
        recommendation_semantics: serializeRecommendationSemantics(replacement),
      });
      if (!isCurrent()) return;
      setOrphanedItems(prev => prev.filter(item => item.id !== existingId));
      setWardrobeItems(prev => isCurrent()
        ? prev.map(item => item.id === existingId ? mergeReplacement(item) : item)
        : prev);
      return;
    }

    const nextItems = currentItems.map(item =>
      item.id === existingId ? mergeReplacement(item) : item,
    );
    await AsyncStorage.setItem(STORAGE_KEYS.wardrobe, JSON.stringify(nextItems));
    if (!isCurrent()) return;
    setOrphanedItems(prev => prev.filter(item => item.id !== existingId));
    setWardrobeItems(prev => isCurrent()
      ? prev.map(item => item.id === existingId ? mergeReplacement(item) : item)
      : prev);
  }, []);

  const removeWardrobeItem = useCallback(async (
    id: string,
    photoUriHint?: string,
    expectedUserId?: string | null,
  ): Promise<boolean> => {
    const userId = currentUserIdRef.current;
    if (expectedUserId !== undefined && userId !== expectedUserId) return false;
    if (expectedUserId === null && !profile.isGuest) return false;
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    const items = wardrobeItemsRef.current;
    const item = items.find(i => i.id === id);
    const photoUri = item?.photoUri ?? photoUriHint;
    let photoCleanupComplete = true;
    let selectionCleanupComplete = true;

    try {
      if (userId) {
        // Capture the persisted photo from the owner-scoped delete, not a stale
        // display URI or a row ID that recovery may no longer use for its object.
        const deleted = await deleteWardrobeItem(userId, id);
        if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return false;
        if (deleted) {
          const storagePath = deleted.image_url ?? undefined;
          try {
            await deleteWardrobeImage(userId, id, storagePath);
            if (deleted.image_url) {
              await acknowledgeWardrobePhotoCleanup(id, deleted.image_url);
            }
          }
          catch (error) {
            photoCleanupComplete = false;
            console.warn('[wardrobe] Removed item photo cleanup did not complete', error);
            await rememberPhotoCleanup({ ownerKey: userId, itemId: id, storagePath }).catch(queueError =>
              console.warn('[wardrobe] Could not retain failed photo cleanup', queueError),
            );
          }
        }
        if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return false;
        let page: Awaited<ReturnType<typeof getWardrobeItems>> | null = null;
        try { page = await getWardrobeItems(userId); }
        catch { /* The row is already deleted; keep local state in sync and report incomplete verification. */ }
        if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return false;
        const currentItems = wardrobeItemsRef.current;
        const currentItemWasLoaded = currentItems.some(loaded => loaded.id === id);
        const remaining = currentItems.filter(loaded => loaded.id !== id);
        wardrobeItemsRef.current = remaining;
        setWardrobeItems(remaining);
        setLastAddedSuggestions(prev => prev.some(suggestion => suggestion.heroId === id) ? [] : prev);
        setLastAddedAnchorId(prev => prev === id ? null : prev);
        setActiveLastAddedAnchorId(prev => prev === id ? null : prev);
        setAddedLooksPrompt(prev => prev?.anchorItemId === id ? null : prev);
        const nextLoadedCount = Math.max(
          0,
          wardrobeLoadedCountRef.current - (currentItemWasLoaded ? 1 : 0),
        );
        updateWardrobePagination(
          page?.totalCount ?? Math.max(0, wardrobeTotalCountRef.current - 1),
          Math.min(page?.totalCount ?? nextLoadedCount, nextLoadedCount),
        );
        try {
          const storedSelection = await getFreeWardrobeSelection(userId);
          if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return false;
          const selected = storedSelection.filter(itemId => itemId !== id);
          if (selected.length !== storedSelection.length) {
            await persistFreeWardrobeSelection(selected);
            if (!isCurrentAccountRequest(userId, accountGeneration, startupGeneration)) return false;
          }
          setFreeSelectedItemIds(selected);
        } catch {
          selectionCleanupComplete = false;
          setFreeSelectedItemIds(ids => ids.filter(itemId => itemId !== id));
        }
        return photoCleanupComplete && selectionCleanupComplete && page !== null;
      }

      const removalSnapshot = item ? items : [...items, { id, photoUri }];
      const documentDirectory = FileSystem.documentDirectory;
      const guestPath = getGuestPhotoRelativePath(photoUri, documentDirectory);
      if (photoUri?.startsWith('file://')) {
        if (!guestPath) {
          photoCleanupComplete = false;
        } else {
          try {
            await runGuestRemoval(id, removalSnapshot, documentDirectory, FileSystem.deleteAsync);
          } catch (error) {
            photoCleanupComplete = false;
            console.warn('[wardrobe] Removed guest item photo cleanup did not complete', error);
            await rememberPhotoCleanup({ ownerKey: 'guest', itemId: id, guestPath }).catch(queueError =>
              console.warn('[wardrobe] Could not retain failed guest photo cleanup', queueError),
            );
          }
        }
      }
      if (currentUserIdRef.current !== null ||
          accountGenerationRef.current !== accountGeneration ||
          startupGenerationRef.current !== startupGeneration) return false;
      const remaining = wardrobeItemsRef.current.filter(loaded => loaded.id !== id);
      await AsyncStorage.setItem(STORAGE_KEYS.wardrobe, JSON.stringify(remaining));
      const refreshedSlots = initializeSlots(
        selectActiveWardrobeItems(remaining, isPremium, profile.isGuest === true, freeSelectedItemIds),
        getProfileBlueprint(profile),
      );
      await AsyncStorage.setItem(STORAGE_KEYS.slots, JSON.stringify(
        refreshedSlots.map(s => ({ id: s.id, status: s.status, matchedItemId: s.matchedItemId }))
      ));
      if (currentUserIdRef.current !== null ||
          accountGenerationRef.current !== accountGeneration ||
          startupGenerationRef.current !== startupGeneration) return false;
      wardrobeItemsRef.current = remaining;
      setWardrobeItems(remaining);
      setLastAddedSuggestions(prev => prev.some(suggestion => suggestion.heroId === id) ? [] : prev);
      setLastAddedAnchorId(prev => prev === id ? null : prev);
      setActiveLastAddedAnchorId(prev => prev === id ? null : prev);
      setAddedLooksPrompt(prev => prev?.anchorItemId === id ? null : prev);
      updateWardrobePagination(
        Math.max(0, wardrobeTotalCountRef.current - 1),
        Math.max(0, wardrobeLoadedCountRef.current - 1),
      );
      setFreeSelectedItemIds(ids => ids.filter(itemId => itemId !== id));
      setRecommendationSlots(refreshedSlots);
      return photoCleanupComplete;
    } catch (error) {
      console.error('[wardrobe] Remove item did not complete', error);
      return false;
    }
  }, [profile, isPremium, freeSelectedItemIds, updateWardrobePagination, rememberPhotoCleanup]);

  const resolveOrphan = useCallback((id: string, action: 'remove' | 'dismiss') => {
    setOrphanedItems(prev => prev.filter(o => o.id !== id));
    applyOrphanResolution(id, action, removeWardrobeItem);
  }, [removeWardrobeItem]);

  const updateWardrobeItem = useCallback(async (id: string, updates: Partial<Omit<WardrobeItem, 'id' | 'createdAt'>>): Promise<void> => {
    if (wardrobeCorrectionPendingRef.current) {
      throw new WardrobeCorrectionError('unknown', undefined, 'Please wait for the current correction to save');
    }
    wardrobeCorrectionPendingRef.current = true;
    wardrobeCorrectionRevisionRef.current += 1;
    try {
    const userId = currentUserIdRef.current;
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    // Do not race an already-running cold-start/page refresh with a correction.
    if (wardrobeLoadPromiseRef.current) await wardrobeLoadPromiseRef.current;
    if (currentUserIdRef.current !== userId ||
        accountGenerationRef.current !== accountGeneration ||
        startupGenerationRef.current !== startupGeneration) throw new Error('Account changed while saving');
    const item = wardrobeItemsRef.current.find(candidate => candidate.id === id);
    if (!item) throw new Error('Wardrobe item not found');
    // Future saved-edit validation changes belong in validateWardrobeItemFields (via saveWardrobeCorrection).
    const corrected = await saveWardrobeCorrection(item, updates, async merged => {
      if (userId !== null) {
        await updateWardrobeItemSemantics(userId, merged);
      } else {
        const next = wardrobeItemsRef.current.map(candidate => candidate.id === id ? merged : candidate);
        await AsyncStorage.setItem(STORAGE_KEYS.wardrobe, JSON.stringify(next));
      }
    });
    if (currentUserIdRef.current !== userId ||
        accountGenerationRef.current !== accountGeneration ||
        startupGenerationRef.current !== startupGeneration) throw new Error('Account changed while saving');
    wardrobeItemsRef.current = wardrobeItemsRef.current.map(candidate => candidate.id === id ? corrected : candidate);
    setWardrobeItems(prev => {
      if (currentUserIdRef.current !== userId ||
          accountGenerationRef.current !== accountGeneration ||
          startupGenerationRef.current !== startupGeneration) return prev;
      const next = prev.map(item => {
        if (item.id !== id) return item;
        return corrected;
      });
      // Edits to category / sub-type / colour can change which blueprint slot
      // an item satisfies under strict matching. Recompute slot ownership so
      // Blueprint progress, Outfit Ideas, and Smart Buy stay in sync.
      const matcherFieldChanged =
        updates.category !== undefined ||
        updates.subType !== undefined ||
        updates.colorFamily !== undefined;
      if (matcherFieldChanged) {
        const blueprint = getProfileBlueprint(profile);
        const activeNext = selectActiveWardrobeItems(next, isPremium, profile.isGuest === true, freeSelectedItemIds);
        const refreshedSlots = initializeSlots(activeNext, blueprint);
        setRecommendationSlots(refreshedSlots);
        if (currentUserIdRef.current === null) {
          AsyncStorage.setItem(STORAGE_KEYS.slots, JSON.stringify(
            refreshedSlots.map(s => ({ id: s.id, status: s.status, matchedItemId: s.matchedItemId }))
          ));
        }
      }
      return next;
    });
    } catch (error) {
      throw toWardrobeCorrectionError(error);
    } finally {
      wardrobeCorrectionRevisionRef.current += 1;
      wardrobeCorrectionPendingRef.current = false;
    }
  }, [profile, isPremium, freeSelectedItemIds]);

  // ── Rotation-based outfit generation ─────────────────────────────────────────

  // The slice of wardrobeItems that is active for display and outfit/slot
  // computation. Items beyond the tier cap stay persisted but inactive.
  const activeWardrobeItems = useMemo(
    () => selectActiveWardrobeItems(wardrobeItems, isPremium, profile.isGuest === true, freeSelectedItemIds),
    [isPremium, profile.isGuest, wardrobeItems, freeSelectedItemIds],
  );

  const affinityState = useMemo(
    () => computeAffinity(reactions, wearHistory, todayString()),
    [reactions, wearHistory],
  );

  const outfitPool = useMemo(
    () => generateOutfitPool(
      projectWardrobeForStyling(activeWardrobeItems).v37Items, profile, todayMood, reactions, todayString(), wearHistory, affinityState, weather, isPremium,
    ),
    [activeWardrobeItems, profile, todayMood, reactions, wearHistory, affinityState, weather, isPremium],
  );

  const recentWornFingerprints = useMemo(() => {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const set = new Set<string>();
    for (const entry of wearHistory) {
      if (entry.date >= sevenDaysAgo && entry.outfitFingerprint) set.add(entry.outfitFingerprint);
    }
    return set;
  }, [wearHistory]);

  const rotatedOutfits = useMemo(() => {
    if (activeWardrobeItems.length === 0) return [];
    const today = todayString();
    const { outfits } = applyDailyRotation(outfitPool, rotationState, today, recentWornFingerprints, isPremium, profile.isGuest);
    return outfits;
  }, [outfitPool, rotationState, activeWardrobeItems.length, recentWornFingerprints, isPremium]);

  const outfitPresentation = useMemo(() => {
    const outfits: OutfitSet[] = [];
    const gapNotes: Array<{ scenario: OccasionTag; message: string }> = [];
    const scenarios = [...new Set(rotatedOutfits.map(outfit => outfit.scenario))];
    for (const scenario of scenarios) {
      const candidates = rotatedOutfits.filter(outfit => outfit.scenario === scenario);
      const result = applyNigerianStylingV1(candidates, {
        wardrobe: activeWardrobeItems,
        relationships: [],
        context: nigerianContextForScenario(scenario),
        headCoveringPreference: profile.constraints.headCoveringPreference,
      });
      outfits.push(...result.outfits);
      for (const message of result.gapNotes) gapNotes.push({ scenario, message });
    }
    return { outfits, gapNotes };
  }, [rotatedOutfits, activeWardrobeItems, profile.constraints.headCoveringPreference]);
  const outfitSets = outfitPresentation.outfits;
  const outfitStylingGapNotes = outfitPresentation.gapNotes;

  const getStylingRecommendations = useCallback(async (context: 'traditional') => {
    if (!isPremium) throw new Error('Traditional styling requires Premium.');
    const userId = currentUserIdRef.current;
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    // Read the existing Phase A contract on demand; no second relationship
    // cache/lifecycle and no silent "no groups" fallback on a read failure.
    const groups = userId ? await getGarmentGroups(userId) : [];
    if (!isPremiumRef.current) throw new Error('Traditional styling requires Premium.');
    if (currentUserIdRef.current !== userId ||
        accountGenerationRef.current !== accountGeneration ||
        !isCurrentStartupGeneration(startupGenerationRef.current, startupGeneration)) {
      throw new Error('Your wardrobe changed accounts. Please try again.');
    }
    const today = todayString();
    const result = buildStylingContextCandidates(
      projectRelationshipsForStyling(projectWardrobeForStyling(activeWardrobeItems, groups), userId ?? undefined), context,
      profile, todayMood, reactions, today, wearHistory, affinityState, weather, isPremium,
    );
    const rotated = applyDailyRotation(
      result.pool, rotationState, today, recentWornFingerprints, isPremium, profile.isGuest,
    );
    const traditionalCandidates = asTraditionalOutfits(
      rotated.outfits.filter(outfit => outfit.scenario === result.sourceScenario),
    );
    const styled = applyNigerianStylingV1(traditionalCandidates, {
      wardrobe: activeWardrobeItems,
      relationships: groups,
      context: 'traditional',
      headCoveringPreference: profile.constraints.headCoveringPreference,
    });
    const notices = [result.notice, ...styled.gapNotes].filter(Boolean);
    // Reuse the existing daily selector without adding Traditional to the
    // frozen rotation loop or persisting a competing cursor system.
    return {
      outfits: annotateStylingRelationships(
        styled.outfits,
        result.relationshipUnits ?? [],
      ),
      notice: notices.length > 0 ? notices.join(' ') : undefined,
    };
  }, [activeWardrobeItems, profile, todayMood, reactions, wearHistory, affinityState, weather, isPremium, rotationState, recentWornFingerprints]);

  const getEventStylingRecommendations = useCallback(async (
    asoEbiSetIds: string[],
    knownGroups?: GarmentGroup[],
  ) => {
    const userId = currentUserIdRef.current;
    const accountGeneration = accountGenerationRef.current;
    const startupGeneration = startupGenerationRef.current;
    const fetchedGroups = knownGroups ?? (userId ? await getGarmentGroups(userId) : []);
    if (currentUserIdRef.current !== userId ||
        accountGenerationRef.current !== accountGeneration ||
        !isCurrentStartupGeneration(startupGenerationRef.current, startupGeneration)) {
      throw new Error('Your wardrobe changed accounts. Please try again.');
    }
    const groups = fetchedGroups.filter(group => group.userId === userId);
    const result = applyNigerianStylingV1(
      rotatedOutfits.filter(outfit => outfit.scenario === 'event'),
      {
        wardrobe: activeWardrobeItems,
        relationships: groups,
        context: 'event',
        asoEbiSetIds,
        headCoveringPreference: profile.constraints.headCoveringPreference,
      },
    );
    return { ...result, groups };
  }, [rotatedOutfits, activeWardrobeItems, profile.constraints.headCoveringPreference]);

  useEffect(() => {
    if (isLoading || activeWardrobeItems.length === 0) return;
    const today = todayString();
    const newHash = computePoolHash(activeWardrobeItems, profile, todayMood, weather);
    const hashChanged = newHash !== rotationState.poolHash;
    const dateChanged = today !== rotationState.lastDate;
    if (!hashChanged && !dateChanged) return;

    let baseState = rotationState;
    if (hashChanged) {
      baseState = {
        ...INITIAL_ROTATION_STATE,
        poolHash: newHash,
        shuffleSeed: Math.floor(Math.random() * 9_000_000) + 1_000_000,
      };
    }
    const { newState } = applyDailyRotation(outfitPool, baseState, today, recentWornFingerprints, isPremium, profile.isGuest);
    const stateToSave: RotationState = { ...newState, poolHash: newHash };
    setRotationState(stateToSave);
    AsyncStorage.setItem(STORAGE_KEYS.rotation, JSON.stringify(stateToSave));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWardrobeItems, profile, todayMood, outfitPool, rotationState.poolHash, rotationState.lastDate, isLoading, recentWornFingerprints, weather]);

  const itemCap = isPremium ? PREMIUM_ITEM_CAP : profile.isGuest ? GUEST_ITEM_CAP : FREE_ITEM_CAP;
  const canAddItem = isPremium
    ? wardrobeTotalCount < PREMIUM_ITEM_CAP
    : profile.isGuest
      ? wardrobeTotalCount < GUEST_ITEM_CAP
      : true;
  const starterRecommendations = useMemo(() => getFirstNeededByCategory(recommendationSlots), [recommendationSlots]);
  const lifestyleSlotGroups = useMemo(
    () => getLifestyleGatedSlots(
      recommendationSlots,
      profile.lifestyleActive ?? 0,
      profile.lifestyleBrunch ?? 0,
      profile.lifestyleEvents ?? 0,
    ),
    [recommendationSlots, profile.lifestyleActive, profile.lifestyleBrunch, profile.lifestyleEvents],
  );

  // ── Profile completeness / nudge ─────────────────────────────────────────────

  const profileCompleteness = useMemo(() => computeProfileCompleteness(profile), [profile]);

  const dismissProfileNudge = useCallback(() => {
    updateProfile({ dismissedProfileNudge: todayString() });
  }, [updateProfile]);

  const missingDimensions = useMemo(() => missingScoringDimensions(profile), [profile]);

  // ── Saved looks ──────────────────────────────────────────────────────────────

  const persistSavedLooks = (looks: SavedLook[]) => {
    AsyncStorage.setItem(STORAGE_KEYS.savedLooks, JSON.stringify(looks));
  };

  const toggleSavedLook = useCallback((lookId: string) => {
    setSavedLooks(prev => {
      const exists = prev.some(l => l.id === lookId);
      const savedAt = new Date().toISOString();
      const updated = exists
        ? prev.filter(l => l.id !== lookId)
        : [{ id: lookId, savedAt }, ...prev];
      persistSavedLooks(updated);
      if (currentUserIdRef.current) {
        if (exists) {
          deleteSavedLook(currentUserIdRef.current, lookId).catch(console.warn);
        } else {
          upsertSavedLook({
            user_id: currentUserIdRef.current,
            id: lookId,
            saved_at: savedAt,
          }).catch(console.warn);
        }
      }
      return updated;
    });
  }, []);

  const isLookSaved = useCallback(
    (lookId: string) => savedLooks.some(l => l.id === lookId),
    [savedLooks],
  );

  const renameSavedLook = useCallback((lookId: string, name: string) => {
    setSavedLooks(prev => {
      const trimmed = name.trim();
      const existing = prev.find(l => l.id === lookId);
      const updated = prev.map(l =>
        l.id === lookId ? { ...l, customName: trimmed.length > 0 ? trimmed : undefined } : l,
      );
      persistSavedLooks(updated);
      if (currentUserIdRef.current && existing) {
        upsertSavedLook({
          user_id: currentUserIdRef.current,
          id: lookId,
          custom_name: trimmed.length > 0 ? trimmed : null,
          saved_at: existing.savedAt,
        }).catch(console.warn);
      }
      return updated;
    });
  }, []);

  const getSavedLookName = useCallback(
    (lookId: string, fallback: string) => {
      const entry = savedLooks.find(l => l.id === lookId);
      return entry?.customName && entry.customName.length > 0 ? entry.customName : fallback;
    },
    [savedLooks],
  );

  const shouldShowProfileNudge = useMemo(() => {
    if (profile.dismissedProfileNudge === todayString()) return false;
    // Dimension-aware: only prompt when a scoring dimension would silently
    // score zero — not just because completeness is below an arbitrary %.
    const silentlyZero = missingDimensions.filter(d => d !== 'personalization');
    return silentlyZero.length > 0;
  }, [missingDimensions, profile.dismissedProfileNudge]);

  const topItems = useMemo(() => topAffinityItems(affinityState, 5), [affinityState]);
  const topPairs = useMemo(() => topAffinityPairs(affinityState, 5), [affinityState]);
  const affinityActive = affinityState.signalCount >= MIN_SIGNALS_TO_APPLY;

  const value = useMemo(() => ({
    profile, updateProfile, wardrobeItems, activeWardrobeItems,
    wardrobeTotalCount, wardrobeHasMore: wardrobeLoadedCount < wardrobeTotalCount, freeSelectedItemIds,
    loadMoreWardrobeItems, loadAllWardrobeItems, setFreeWardrobeSelection, getStylingRecommendations,
    getEventStylingRecommendations, outfitStylingGapNotes,
    addWardrobeItem, addWardrobeItems, addWardrobeGroupItems, replaceWardrobeItem, removeWardrobeItem,
    hasPendingPhotoCleanup, retryPendingPhotoCleanup, clearDeletedAccountLocalData, updateWardrobeItem,
    isPremium, refreshPremiumEntitlement, outfitSets, lastAddedSuggestions, lastAddedAnchorId,
    activeLastAddedAnchorId, addedLooksPrompt, queueAddedLooksPrompt, dismissAddedLooksPrompt,
    activateLastAddedSuggestions, clearLastAddedSuggestions,
    isLoading, appReady, isAuthenticated, authenticatedUserId, authSessionEnded, startupError, dataUnavailable, entitlementUnavailable,
    guestWardrobeSyncState, dismissGuestWardrobeNotice, retryGuestWardrobeSync,
    guestPendingWardrobeItems,
    retryInitialization: () => {
      setStartupError(false);
      setIsLoading(true);
      setAppReady(false);
      setStartupAttempt(value => value + 1);
    },
    canAddItem, itemCap, recommendationSlots, starterRecommendations, lifestyleSlotGroups,
    wearHistory, todaysWear, logWear, undoWear, getItemWearCount, isWornToday,
    todayMood, setTodayMood, reactions, reactToOutfit, clearOutfitReaction, getOutfitReaction,
    profileCompleteness, missingDimensions, dismissProfileNudge, shouldShowProfileNudge,
    savedLooks, toggleSavedLook, isLookSaved, renameSavedLook, getSavedLookName,
    affinityState, affinityActive,
    affinitySignalCount: affinityState.signalCount,
    topAffinityItems: topItems, topAffinityPairs: topPairs,
    weather, weatherLoading, refreshWeather, setWeatherEnabled,
    isGuest: profile.isGuest === true,
    orphanedItems, resolveOrphan,
  }), [profile, updateProfile, wardrobeItems, activeWardrobeItems, wardrobeTotalCount, wardrobeLoadedCount, freeSelectedItemIds,
        loadMoreWardrobeItems, loadAllWardrobeItems, setFreeWardrobeSelection, getStylingRecommendations,
        getEventStylingRecommendations, outfitStylingGapNotes,
        addWardrobeItem, addWardrobeItems, addWardrobeGroupItems, replaceWardrobeItem, removeWardrobeItem,
        hasPendingPhotoCleanup, retryPendingPhotoCleanup, clearDeletedAccountLocalData, updateWardrobeItem,
       isPremium, refreshPremiumEntitlement, outfitSets, lastAddedSuggestions, lastAddedAnchorId,
       activeLastAddedAnchorId, addedLooksPrompt, queueAddedLooksPrompt, dismissAddedLooksPrompt,
       activateLastAddedSuggestions, clearLastAddedSuggestions,
       isLoading, appReady, isAuthenticated, authenticatedUserId, authSessionEnded, startupError, dataUnavailable, entitlementUnavailable, canAddItem, itemCap, recommendationSlots, starterRecommendations, lifestyleSlotGroups,
        guestWardrobeSyncState, dismissGuestWardrobeNotice, retryGuestWardrobeSync,
        guestPendingWardrobeItems,
       wearHistory, todaysWear, logWear, undoWear, getItemWearCount, isWornToday,
       todayMood, setTodayMood, reactions, reactToOutfit, clearOutfitReaction, getOutfitReaction,
       profileCompleteness, missingDimensions, dismissProfileNudge, shouldShowProfileNudge,
       savedLooks, toggleSavedLook, isLookSaved, renameSavedLook, getSavedLookName,
       affinityState, affinityActive, topItems, topPairs,
       weather, weatherLoading, refreshWeather, setWeatherEnabled,
       orphanedItems, resolveOrphan]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
}
