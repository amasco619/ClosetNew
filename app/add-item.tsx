import { useState, useEffect, useRef, useCallback } from 'react';
import { StyleSheet, Text, View, Pressable, ScrollView, Platform, ActivityIndicator, TextInput } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import SwipeToDismiss from '@/components/SwipeToDismiss';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp, ItemCategory, OccasionTag, SeasonTag, subTypes, colorFamilies, type WardrobeItem } from '@/contexts/AppContext';
import type { Pattern, PatternScale, Fabric, FabricWeight, Fit, Neckline, SleeveLength, Rise, WarmthBand } from '@/constants/types';
import { ALL_PATTERNS as PATTERNS, ALL_PATTERN_SCALES as PATTERN_SCALES, ALL_FABRIC_WEIGHTS as FABRIC_WEIGHTS, ALL_FITS as FITS, ALL_NECKLINES as NECKLINES, ALL_SLEEVES as SLEEVES, ALL_RISES as RISES, ALL_WARMTHS as WARMTHS } from '@/constants/types';
import { CURRENT_MANUAL_FABRIC_OPTIONS as FABRICS, fabricOptionLabel, isFabricOption } from '@/constants/fabricOptions';
import { centroidHsl, centroidLab } from '@/constants/colorPerceptual';
import Colors from '@/constants/colors';
import { wardrobeCategoryLabel, wardrobeItemDisplayName, wardrobeValueLabel } from '@/constants/wardrobeLabels';
import { AppButton } from '@/components/AppButton';
import { UI_TOKENS } from '@/constants/uiTokens';
import { manualSubtypeOptions } from '@/constants/manualSubtypeOptions';
import {
  CONDITIONAL_FIELD_APPLICABILITY, CORE_GARMENT_CATEGORIES,
  FIELD_CATEGORY_APPLICABILITY, GARMENT_CATEGORIES, METAL_TONES, PICKER_COLOURS,
  OCCASION_PICKER_OPTIONS, SEASON_PICKER_OPTIONS,
} from '@/shared/garmentVocabulary';
import {
  ADD_ITEM_ACCENT_COLOR_CONTROL_ENABLED,
  ADD_ITEM_FORMALITY_CONTROL_ENABLED,
  ADD_ITEM_METAL_TONE_CONTROL_ENABLED,
  MULTI_ITEM_CLASSIFIER_UI_ENABLED,
  ADD_ITEM_RISE_CONTROL_ENABLED,
  ADD_ITEM_WARMTH_CONTROL_ENABLED,
  ADD_ITEM_WEIGHT_CONTROL_ENABLED,
} from '@/constants/featureFlags';
import { preserveStoredHiddenFields } from '@/lib/preserveStoredHiddenFields';
import * as Haptics from 'expo-haptics';
import Animated, { FadeInDown, useSharedValue, useAnimatedStyle, withTiming, withRepeat, withDelay, cancelAnimation, runOnJS, interpolateColor } from 'react-native-reanimated';
import { authenticatedApiRequest } from '@/lib/query-client';
import { removeBackground } from '@/lib/photoroom';
import { classificationImagePayload } from '@/lib/classifyPath';
import { prepareClassificationImage } from '@/lib/prepareClassificationImage';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { getGuestPhotoRelativePath } from '../constants/guestPhotoCleanup';
import { saveGuestPhoto } from '@/lib/saveGuestPhoto';
import { deleteWardrobeImage, uploadPreparedWardrobeImage } from '../lib/storage';
import { prepareStorageUploadImage } from '@/lib/storageUploadImage';
import { base64ByteLength, storageUploadStage, storageUploadStatus } from '@/lib/storageUploadBounds';
import { supabase } from '../lib/supabase';
import { rebaseGuestPhotoUri } from '../lib/rebaseGuestPhotoUri';
import { retainManagedPhotoReference } from '../lib/managedPhotoReferences';
import { rs } from '../lib/responsive';
import { selectedSingleAsset } from '../lib/imagePickerSelection';
import { AiProcessingConsent } from '@/components/AiProcessingConsent';
import { PrintColourChips } from '@/components/PrintColourChips';
import { limitGuestBulkSelection } from '@/lib/guestBulkUpload';
import { useDialog, useToast } from '@/contexts/LuxuryFeedbackContext';
import { PhotoRefusalDialog } from '@/components/PhotoRefusalNotice';
import { isContentGuardrailError, classificationFailurePresentation } from '@/lib/classificationRefusal';
import {
  UPLOAD_DIAGNOSTICS_ENABLED,
  isRetryablePhotoUploadError,
  readSaveOnlineStatus,
  reportSingleItemSaveFailure,
  reportUploadError,
  singleItemSaveFailureCopy,
  uploadErrorCode,
  uploadErrorName,
} from '@/lib/uploadErrors';
import { readCachedCutout } from '@/lib/uploadPhotoSource';
import { GarmentTile } from '@/components/GarmentTile';
import {
  getAiProcessingPreference,
  aiPreferenceErrorMessage,
  setAiProcessingPreference,
  type AiProcessingPreference,
} from '@/lib/aiProcessingPreference';
import {
  createPhotoPrepareDiagnostic,
  type PhotoPrepareDiagnostic,
} from '@/lib/bulkClassifyCore';
import {
  bulkStagingDirectoryUri,
  cleanupBulkPhotoSelection,
  deleteUnreferencedStagedPhotos,
  getBulkPhotoSelection,
  stagePickedPhotos,
  storeBulkPhotoSelection,
} from '@/lib/bulkPhotoStaging';

function stagedPhotoExtension(asset: { fileName?: string | null; uri: string; mimeType?: string | null }): string {
  const name = asset.fileName ?? asset.uri.split(/[?#]/, 1)[0];
  const fromName = name.match(/\.([a-z\d]{1,8})$/i)?.[1]?.toLowerCase();
  if (fromName) return fromName;
  const fromMime = asset.mimeType?.split('/')[1]?.replace(/^jpeg$/i, 'jpg')
    .replace(/[^a-z\d]/gi, '').toLowerCase();
  return fromMime || 'jpg';
}

// ─── Option lists ─────────────────────────────────────────────────────────────


const WARMTH_LABELS: Record<WarmthBand, string> = {
  cold: 'cold (heavy coat)',
  cool: 'cool (jacket)',
  mild: 'mild (blazer)',
  warm: 'warm (light layer)',
  hot: 'hot (vest)',
};

// ─── Categories ───────────────────────────────────────────────────────────────

const CATEGORY_DISPLAY: Record<ItemCategory, { label: string; icon: string }> = {
  top: { label: 'Top', icon: 'shirt-outline' },
  bottom: { label: 'Bottom', icon: 'resize-outline' },
  dress: { label: 'Dress', icon: 'body-outline' },
  outerwear: { label: 'Outerwear', icon: 'cloudy-outline' },
  shoes: { label: 'Shoes', icon: 'footsteps-outline' },
  bag: { label: 'Bag', icon: 'bag-handle-outline' },
  jewelry: { label: wardrobeValueLabel('jewelry & accessories'), icon: 'diamond-outline' },
};
const CATEGORIES = GARMENT_CATEGORIES.map(id => ({ id, ...CATEGORY_DISPLAY[id] }));

const OCCASIONS: OccasionTag[] = [...OCCASION_PICKER_OPTIONS];
const OCCASION_LABELS: Record<OccasionTag, string> = {
  work: 'Work', casual: 'Casual', 'date-casual': 'Date · Day',
  'date-dressy': 'Date Night', event: 'Event',
  interview: 'Interview', wedding: 'Wedding', 'traditional-event': 'Traditional',
  travel: 'Travel', brunch: 'Brunch', active: 'Active', resort: 'Resort', 'night-out': 'Night Out',
} satisfies Record<OccasionTag, string>;
const SEASONS: SeasonTag[] = [...SEASON_PICKER_OPTIONS];

const colorDots: Record<string, string> = {
  black: '#1a1a1a', white: '#f5f5f5', grey: '#8B8B8B', ivory: '#FFFFF0',
  cream: '#FFFDD0', stone: '#A8A29E', beige: '#D4C5A9', tan: '#D2B48C',
  camel: '#C19A6B', brown: '#6B4226', khaki: '#BDB76B',
  mustard: '#C9A227', gold: '#C8A951', silver: '#BFC1C2',
  red: '#C0392B', maroon: '#800000', burgundy: '#7D2027',
  coral: '#FF7F50', orange: '#E67E22', yellow: '#F4C542',
  wine: '#722F37', olive: '#556B2F', green: '#27AE60', emerald: '#50C878',
  mint: '#98D8B9', teal: '#1F7A7A', blue: '#3498DB', 'royal blue': '#4169E1', navy: '#1B2A4A',
  lavender: '#B57EDC', purple: '#7D3C98', pink: '#E8A0BF',
};

// ─── Category-level requirement logic ────────────────────────────────────────

const CORE_CATEGORIES = new Set<ItemCategory>(CORE_GARMENT_CATEGORIES);

function isCoreCategory(cat: ItemCategory) { return CORE_CATEGORIES.has(cat); }
function appliesToCategory(
  field: keyof typeof FIELD_CATEGORY_APPLICABILITY,
  category: ItemCategory,
): boolean {
  return (FIELD_CATEGORY_APPLICABILITY[field] as readonly ItemCategory[]).includes(category);
}

// ─── Type guards ──────────────────────────────────────────────────────────────

const asPattern       = (v?: string): Pattern | undefined       => v && (PATTERNS        as readonly string[]).includes(v) ? v as Pattern       : undefined;
const asPatternScale  = (v?: string): PatternScale | undefined  => v && (PATTERN_SCALES  as readonly string[]).includes(v) ? v as PatternScale  : undefined;
const asFabric        = (v?: string): Fabric | undefined        => isFabricOption(v) ? v as Fabric : undefined;
const asWeight        = (v?: string): FabricWeight | undefined  => v && (FABRIC_WEIGHTS  as readonly string[]).includes(v) ? v as FabricWeight  : undefined;
const asFit           = (v?: string): Fit | undefined           => v && (FITS            as readonly string[]).includes(v) ? v as Fit           : undefined;
const asNeckline      = (v?: string): Neckline | undefined      => v && (NECKLINES       as readonly string[]).includes(v) ? v as Neckline      : undefined;
const asSleeve        = (v?: string): SleeveLength | undefined  => v && (SLEEVES         as readonly string[]).includes(v) ? v as SleeveLength  : undefined;
const asRise          = (v?: string): Rise | undefined          => v && (RISES           as readonly string[]).includes(v) ? v as Rise          : undefined;
const asWarmth        = (v?: string): WarmthBand | undefined    => v && (WARMTHS         as readonly string[]).includes(v) ? v as WarmthBand    : undefined;

// ─── Save stage tracking ──────────────────────────────────────────────────────

const SAVE_STAGES = [
  { key: 'resizing',  label: 'Preparing photo…'    },
  { key: 'uploading', label: 'Uploading photo…'     },
  { key: 'saving',    label: 'Saving to wardrobe…' },
] as const;

const diagnosticNow = () => Date.now();

type SaveStage = typeof SAVE_STAGES[number]['key'] | null;

// ─── Component ────────────────────────────────────────────────────────────────

export default function AddItemScreen() {
  const insets = useSafeAreaInsets();
  const sheetScrollTopRef = useRef(0);
  const {
    addWardrobeItem, replaceWardrobeItem, removeWardrobeItem, queueAddedLooksPrompt,
    isPremium, isGuest, wardrobeItems, wardrobeTotalCount, itemCap, authenticatedUserId,
  } = useApp();
  const dialog = useDialog();
  const toast = useToast();
  const {
    initialUri,
    bulkSelectionId,
    bulkPhotoIndex,
    manualEntry,
    returnToBulk,
    manualOnly,
    preClassified,
    replaceItemId,
    pcCategory,
    pcSubType,
    pcColorFamily,
    pcAccentColor,
    pcDescription,
    pcOccasionTags,
    pcSeasonTags,
    pcPattern,
    pcPatternScale,
    pcFabric,
    pcWeight,
    pcDominantHsl,
    pcDominantLab,
    pcFit,
    pcNeckline,
    pcSleeveLength,
    pcRise,
    pcWarmthBand,
  } = useLocalSearchParams<{
    initialUri?: string;
    bulkSelectionId?: string;
    bulkPhotoIndex?: string;
    manualEntry?: string;
    returnToBulk?: string;
    manualOnly?: string;
    preClassified?: string;
    replaceItemId?: string;
    pcCategory?: string;
    pcSubType?: string;
    pcColorFamily?: string;
    pcAccentColor?: string;
    pcDescription?: string;
    pcOccasionTags?: string;
    pcSeasonTags?: string;
    pcPattern?: string;
    pcPatternScale?: string;
    pcFabric?: string;
    pcWeight?: string;
    pcDominantHsl?: string;
    pcDominantLab?: string;
    pcFit?: string;
    pcNeckline?: string;
    pcSleeveLength?: string;
    pcRise?: string;
    pcWarmthBand?: string;
  }>();

  const stagedSelection = getBulkPhotoSelection(bulkSelectionId);
  const selectedBulkIndex = bulkPhotoIndex !== undefined && /^\d+$/.test(bulkPhotoIndex)
    ? Number(bulkPhotoIndex) : undefined;
  const stagedBulkPhoto = selectedBulkIndex !== undefined
    ? stagedSelection?.photos[selectedBulkIndex]
    : stagedSelection?.photos.length === 1 ? stagedSelection.photos[0] : undefined;
  const resolvedInitialUri = initialUri ?? stagedBulkPhoto?.uri ?? null;
  const missingStagedSelection = Boolean(bulkSelectionId && !stagedBulkPhoto);
  const managedReviewUri = resolvedInitialUri
    ? rebaseGuestPhotoUri(resolvedInitialUri, FileSystem.documentDirectory ?? '')
    : null;
  useEffect(() => {
    if (!managedReviewUri) return;
    const relativePath = getGuestPhotoRelativePath(managedReviewUri, FileSystem.documentDirectory);
    if (!relativePath || !/^wardrobe_[A-Za-z0-9_-]+\.(?:jpg|png)$/i.test(relativePath)) return;
    return retainManagedPhotoReference(managedReviewUri);
  }, [managedReviewUri]);

  // Parse pre-classified payload once at mount — route params are strings so
  // arrays and objects need JSON.parse. Gracefully falls back to defaults if
  // the param is missing or malformed.
  const replacementItem = replaceItemId
    ? wardrobeItems.find(item => item.id === replaceItemId)
    : undefined;
  const hasPreClassified = preClassified === 'true' && Boolean(resolvedInitialUri || replaceItemId);

  const initCategory = (): ItemCategory => {
    if (hasPreClassified && pcCategory) return pcCategory as ItemCategory;
    return 'top';
  };
  const initSubType = (): string => {
    if (!hasPreClassified || !pcSubType) return '';
    const cat = initCategory();
    return (subTypes[cat] ?? []).includes(pcSubType) ? pcSubType : '';
  };
  const initColorFamily = (): string => {
    if (!hasPreClassified || !pcColorFamily) return '';
    return (PICKER_COLOURS as readonly string[]).includes(pcColorFamily) ? pcColorFamily : '';
  };
  const initOccasions = (): OccasionTag[] => {
    if (hasPreClassified && pcOccasionTags) {
      try { return JSON.parse(pcOccasionTags) as OccasionTag[]; } catch { /* fall through */ }
    }
    return [];
  };
  const initSeasons = (): SeasonTag[] => {
    if (hasPreClassified && pcSeasonTags) {
      try {
        const parsed = JSON.parse(pcSeasonTags) as SeasonTag[];
        if (parsed.length > 0) return parsed;
      } catch { /* fall through */ }
    }
    return [];
  };
  const initDominantHsl = (): { h: number; s: number; l: number } | undefined => {
    if (hasPreClassified && pcDominantHsl) {
      try { return JSON.parse(pcDominantHsl); } catch { /* fall through */ }
    }
    return undefined;
  };
  const initDominantLab = (): { L: number; a: number; b: number } | undefined => {
    if (hasPreClassified && pcDominantLab) {
      try { return JSON.parse(pcDominantLab); } catch { /* fall through */ }
    }
    return undefined;
  };

  const [photoUri,        setPhotoUri]        = useState<string | null>(resolvedInitialUri);
  const stagedSaveActiveRef = useRef(false);
  const stagedSelectionIdRef = useRef<string | null>(bulkSelectionId ?? null);
  const stagedSourceUriRef = useRef<string | null>(stagedBulkPhoto?.uri ?? null);
  const protectedWardrobeUrisRef = useRef(new Set(wardrobeItems.map(item => item.photoUri)));
  const [bulkStageNotice, setBulkStageNotice] = useState<string | null>(() => {
    if (missingStagedSelection) return 'This photo selection is no longer available. Please choose the photos again.';
    if (stagedSelection?.failedCount) {
      return `${stagedSelection.failedCount} photo${stagedSelection.failedCount === 1 ? ' was' : 's were'} not ready and left out.`;
    }
    return null;
  });
  const photoRequestRef = useRef(0);
  const currentPhotoUriRef = useRef<string | null>(resolvedInitialUri);
  const correctedFieldsRef = useRef<Set<string>>(new Set(replacementItem?.confirmedFields));
  const categoryRef = useRef<ItemCategory>(initCategory());
  const subTypeRef = useRef<string>(initSubType());
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [moreDetailsExpanded, setMoreDetailsExpanded] = useState(false);
  const [multiplePieces, setMultiplePieces] = useState(false);
  const [category,        setCategory]        = useState<ItemCategory>(initCategory);
  const [subType,         setSubType]         = useState<string>(initSubType);
  const [colorFamily,     setColorFamily]     = useState<string>(initColorFamily);
  const [description,     setDescription]     = useState<string>(hasPreClassified && pcDescription ? pcDescription : '');
  const [classifying,     setClassifying]     = useState(false);
  const [classifyFlash,   setClassifyFlash]   = useState<'none' | 'success' | 'error'>('none');
  const [occasions,       setOccasions]       = useState<OccasionTag[]>(initOccasions);
  const [seasons,         setSeasons]         = useState<SeasonTag[]>(initSeasons);
  const [purchasePrice,   setPurchasePrice]   = useState(replacementItem?.purchasePrice?.toString() ?? '');
  const [step,            setStep]            = useState((hasPreClassified || (manualEntry === 'true' && resolvedInitialUri)) && !replaceItemId ? 1 : 0);
  const [showPhotoRefusal, setShowPhotoRefusal] = useState(false);
  const [pattern,         setPattern]         = useState<string | undefined>(hasPreClassified && pcPattern ? pcPattern : undefined);
  const [patternScale,    setPatternScale]    = useState<string | undefined>(hasPreClassified && pcPatternScale ? pcPatternScale : undefined);
  const [printColors,     setPrintColors]     = useState<string[] | undefined>(replacementItem?.printColors);
  const [printColorsConfirmed, setPrintColorsConfirmed] = useState(
    replacementItem?.confirmedFields?.includes('printColors') ?? false,
  );
  const [fabric,          setFabric]          = useState<string | undefined>(hasPreClassified && pcFabric ? pcFabric : undefined);
  const [weight,          setWeight]          = useState<string | undefined>(
    replacementItem?.weight ?? (hasPreClassified && pcWeight ? pcWeight : undefined),
  );
  const [accentColor,     setAccentColor]     = useState<string | undefined>(
    replacementItem?.accentColor ?? (hasPreClassified && pcAccentColor ? pcAccentColor : undefined),
  );
  const [dominantHsl,     setDominantHsl]     = useState<{ h: number; s: number; l: number } | undefined>(initDominantHsl);
  const [dominantLab,     setDominantLab]     = useState<{ L: number; a: number; b: number } | undefined>(initDominantLab);
  const [modelConfidence, setModelConfidence] = useState<number | undefined>(replacementItem?.modelConfidence);
  const [formalityLevel, setFormalityLevel] = useState<number | undefined>(replacementItem?.formalityLevel);
  const [fit,             setFit]             = useState<string | undefined>(hasPreClassified && pcFit ? pcFit : undefined);
  const [metalTone,       setMetalTone]       = useState<string | undefined>(replacementItem?.metalTone);
  const [neckline,        setNeckline]        = useState<string | undefined>(hasPreClassified && pcNeckline ? pcNeckline : undefined);
  const [sleeveLength,    setSleeveLength]    = useState<string | undefined>(hasPreClassified && pcSleeveLength ? pcSleeveLength : undefined);
  const [rise,            setRise]            = useState<string | undefined>(
    replacementItem?.rise ??
      (hasPreClassified && pcRise && !['iro', 'wrapper'].includes(initSubType()) ? pcRise : undefined)
  );
  const [warmthBand,      setWarmthBand]      = useState<string | undefined>(
    replacementItem?.warmthBand ?? (hasPreClassified && pcWarmthBand ? pcWarmthBand : undefined),
  );
  const [photoBgRemoved,  setPhotoBgRemoved]  = useState<boolean>(false);
  const [bgStatus,        setBgStatus]        = useState<'idle'|'success'|'limit-reached'|'not-authenticated'>('idle');
  const [bgRemaining,     setBgRemaining]     = useState<number | undefined>(undefined);
  const [aiPreference, setAiPreference] = useState<AiProcessingPreference>('not_asked');
  const [showAiConsent, setShowAiConsent] = useState(false);
  const [savingAiPreference, setSavingAiPreference] = useState(false);
  const [aiPreferenceError, setAiPreferenceError] = useState<string | null>(null);
  const [retryingClassification, setRetryingClassification] = useState(false);
  const retryingClassificationRef = useRef(false);
  const [pendingAiAsset, setPendingAiAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const saveInFlightRef = useRef(false);
  const saveMountedRef = useRef(true);
  useEffect(() => {
    saveMountedRef.current = true;
    return () => { saveMountedRef.current = false; };
  }, []);
  useEffect(() => {
    protectedWardrobeUrisRef.current = new Set(wardrobeItems.map(item => item.photoUri));
  }, [wardrobeItems]);
  useEffect(() => {
    const selectionId = bulkSelectionId;
    // A manual editor borrows a photo from the still-mounted batch review.
    if (!selectionId || returnToBulk === 'true') return;
    return () => {
      if (stagedSaveActiveRef.current) return;
      const directoryUri = bulkStagingDirectoryUri(FileSystem.cacheDirectory);
      if (!directoryUri) return;
      void cleanupBulkPhotoSelection(selectionId, directoryUri, {
        delete: uri => FileSystem.deleteAsync(uri, { idempotent: true }),
        protectedUris: protectedWardrobeUrisRef.current,
      });
    };
  }, [bulkSelectionId, returnToBulk]);
  const [photoWidth,      setPhotoWidth]      = useState<number>(0);
  const [photoHeight,     setPhotoHeight]     = useState<number>(0);
  const [photoPrepareDiagnostic, setPhotoPrepareDiagnostic] = useState<PhotoPrepareDiagnostic | null>(null);
  const [analysisFailure, setAnalysisFailure] = useState<ReturnType<typeof classificationFailurePresentation> | null>(null);
  const retryPhotoRef = useRef<ImagePicker.ImagePickerAsset | null>(null);
  const [saving,          setSaving]          = useState(false);
  const [saveStage,       setSaveStage]       = useState<SaveStage>(null);
  const displayedLabel = SAVE_STAGES.find(stage => stage.key === saveStage)?.label ?? 'Saving…';

  const markCorrected = (field: string) => {
    correctedFieldsRef.current.add(field);
    setModelConfidence(undefined);
  };
  const togglePrintColor = (color: string) => {
    const current = printColors ?? [];
    const next = current.includes(color)
      ? current.filter(value => value !== color)
      : current.length < 3 ? [...current, color] : current;
    if (next.length) {
      correctedFieldsRef.current.add('printColors');
      setModelConfidence(undefined);
      setPrintColorsConfirmed(true);
      setPrintColors(next);
    } else {
      correctedFieldsRef.current.delete('printColors');
      setPrintColorsConfirmed(false);
      setPrintColors(undefined);
    }
  };
  const markPrintColorsNotSure = () => {
    markCorrected('printColors');
    setPrintColors([]);
    setPrintColorsConfirmed(true);
  };

  const webTopInset = Platform.OS === 'web' ? 67 : 0;

  // ─── Classifying shimmer animation ────────────────────────────────────────
  const shimmerOffset = useSharedValue(0);
  const classifyingTrackWidth = useSharedValue(0);

  useEffect(() => {
    if (classifying) {
      shimmerOffset.value = 0;
      shimmerOffset.value = withRepeat(withTiming(1, { duration: 1100 }), -1, false);
    } else {
      cancelAnimation(shimmerOffset);
      shimmerOffset.value = 0;
    }
  }, [classifying, shimmerOffset]);

  const shimmerStyle = useAnimatedStyle(() => {
    const trackW = classifyingTrackWidth.value;
    const fillW = trackW * 0.38;
    return {
      transform: [{ translateX: shimmerOffset.value * (trackW + fillW) - fillW }],
    };
  });

  // ─── Completion flash animation ────────────────────────────────────────────
  const completionFillWidth = useSharedValue(0);
  const completionIsError   = useSharedValue(0);   // 0 = gold success, 1 = muted red error
  const cardFadeOpacity     = useSharedValue(1);

  const completionFillStyle = useAnimatedStyle(() => {
    const bg = interpolateColor(completionIsError.value, [0, 1], [Colors.secondary, '#B94040']);
    return {
      position: 'absolute' as const,
      top: 0,
      left: 0,
      bottom: 0,
      width: completionFillWidth.value,
      borderRadius: 2,
      backgroundColor: bg,
    };
  });

  const cardFadeStyle = useAnimatedStyle(() => ({ opacity: cardFadeOpacity.value }));

  /**
   * Called when the Gemini classification settles (success or error path).
   * Plays the 100 % fill flash, holds briefly, then fades the card out.
   */
  const finishClassifying = (success: boolean) => {
    cancelAnimation(shimmerOffset);
    // eslint-disable-next-line react-hooks/immutability -- Reanimated SharedValue resets the animation before playing its completion state.
    shimmerOffset.value = 0;
    // eslint-disable-next-line react-hooks/immutability -- Reanimated SharedValue sets the completion animation color.
    completionIsError.value = success ? 0 : 1;
    // eslint-disable-next-line react-hooks/immutability -- Reanimated SharedValue resets the completion animation.
    completionFillWidth.value = 0;
    // eslint-disable-next-line react-hooks/immutability -- Reanimated SharedValue resets the completion animation.
    cardFadeOpacity.value = 1;
    setClassifying(false);
    setClassifyFlash(success ? 'success' : 'error');

    Haptics.notificationAsync(
      success
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Warning
    );

    const trackW = classifyingTrackWidth.value;
    completionFillWidth.value = withTiming(trackW, { duration: 150 }, (filled) => {
      if (!filled) return;
      cardFadeOpacity.value = withDelay(200, withTiming(0, { duration: 150 }, (faded) => {
        if (!faded) return;
        runOnJS(setClassifyFlash)('none');
        cardFadeOpacity.value = 1;
        completionFillWidth.value = 0;
      }));
    });
  };

  // ─── Derived requirements ──────────────────────────────────────────────────

  const isCore       = isCoreCategory(category);
  const showsTextileFields = isCore ||
    (category === CONDITIONAL_FIELD_APPLICABILITY.textileAccessoryCategory &&
      (CONDITIONAL_FIELD_APPLICABILITY.textileAccessorySubtypes as readonly string[]).includes(subType));
  const showsMaterialFields = showsTextileFields ||
    (CONDITIONAL_FIELD_APPLICABILITY.materialOnlyCategories as readonly ItemCategory[]).includes(category);
  const needsFit     = false;
  const needsPattern = false;
  const needsFabric  = false;
  const needsNeckline    = false;
  const needsSleeveLength = false;

  // Subtype is identity, not evidence of fabric, cut, thickness or warmth.
  // Keep known details; leave absent facts unknown rather than saving guesses.
  const handleSubTypeSelect = (st: string) => {
    markCorrected('subType');
    subTypeRef.current = st;
    setSubType(st);

    // A wrapper/iro has no Western trouser-rise semantic. Choosing that
    // subtype is the explicit action that invalidates any earlier rise draft.
    if (['iro', 'wrapper'].includes(st)) {
      setRise(undefined);
      correctedFieldsRef.current.add('rise');
    }
  };

  const handleCategoryChange = async (nextCategory: ItemCategory) => {
    if (nextCategory === categoryRef.current) return;
    const confirmed = await dialog.confirm({
      title: 'Change garment category?',
      message: 'The type and details tied to the current category will be cleared so they can be reviewed for this piece.',
      confirmLabel: 'Change category',
      cancelLabel: 'Keep current',
    });
    if (confirmed) {
            markCorrected('category');
            correctedFieldsRef.current.add('subType');
            categoryRef.current = nextCategory;
            subTypeRef.current = '';
            setCategory(nextCategory);
            setSubType('');
            setPattern(undefined);
            setPatternScale(undefined);
            setPrintColors(undefined);
            setPrintColorsConfirmed(false);
            setFabric(undefined);
            setWeight(undefined);
            setFit(undefined);
            setNeckline(undefined);
            setSleeveLength(undefined);
            setRise(undefined);
            setWarmthBand(undefined);
            setMetalTone(undefined);
            for (const field of ['pattern', 'patternScale', 'printColors', 'fabric', 'weight', 'fit', 'neckline', 'sleeveLength', 'rise', 'warmthBand', 'metalTone']) {
              correctedFieldsRef.current.delete(field);
            }
    }
  };

  // ─── Classifier ───────────────────────────────────────────────────────────

  const classifyWithServer = async (
    base64: string,
    cat: ItemCategory,
  ): Promise<{
    category: ItemCategory; subType: string; colorFamily: string;
    accentColor?: string; description: string;
    occasionTags: OccasionTag[]; seasonTags: SeasonTag[];
    pattern?: string; patternScale?: string;
    fabric?: string; weight?: string;
    dominantHsl?: { h: number; s: number; l: number };
    dominantLab?: { L: number; a: number; b: number };
    fit?: string;
    neckline?: string;
    sleeveLength?: string;
    rise?: string;
    warmthBand?: string;
    modelConfidence?: number;
  }> => {
    try {
      const res  = await authenticatedApiRequest('POST', '/api/classify-garment', classificationImagePayload(base64));
      const data = await res.json();
      return {
        category:     (data.category as ItemCategory) || cat,
        subType:      data.subType      || '',
        colorFamily:  data.colorFamily  || '',
        accentColor:  data.accentColor,
        description:  data.description  || '',
        occasionTags: Array.isArray(data.occasionTags) ? data.occasionTags : [],
        seasonTags:   Array.isArray(data.seasonTags)   ? data.seasonTags as SeasonTag[] : [],
        pattern:      data.pattern,
        patternScale: data.patternScale,
        fabric:       data.fabric,
        weight:       data.weight,
        dominantHsl:  data.dominantHsl,
        dominantLab:  data.dominantLab,
        fit:          data.fit,
        neckline:     data.neckline,
        sleeveLength: data.sleeveLength,
        rise:         data.rise,
        warmthBand:   data.warmthBand,
        modelConfidence: typeof data.modelConfidence === 'number'
          ? Math.min(1, Math.max(0, data.modelConfidence))
          : undefined,
      };
    } catch (err: any) {
      reportUploadError({ stage: 'classify', code: isContentGuardrailError(err) ? 'REFUSED' : 'FAILED' });
      if (isContentGuardrailError(err)) throw err;

      // 429 (rate-limited / quota) or any other server error — signal caller
      throw err;
    }
  };

  // ─── Image picker ─────────────────────────────────────────────────────────

  const resetAllFields = () => {
    correctedFieldsRef.current.delete('printColors');
    setPattern(undefined);
    setPatternScale(undefined);
    setPrintColors(undefined);
    setPrintColorsConfirmed(false);
    setFabric(undefined);
    setWeight(undefined);
    setAccentColor(undefined);
    setFit(undefined);
    setNeckline(undefined);
    setSleeveLength(undefined);
    setRise(undefined);
    setWarmthBand(undefined);
    setMetalTone(undefined);
    setDominantHsl(undefined);
    setDominantLab(undefined);
  };

  const pickImage = async (
    useCamera: boolean,
    existingAsset?: ImagePicker.ImagePickerAsset,
    preferenceChecked = false,
  ) => {
    setBulkStageNotice(null);
    let requestId = photoRequestRef.current + 1;
    try {
      let asset = existingAsset;
      if (!asset && useCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          dialog.notify({ title: 'Camera access needed', message: 'Allow camera access to photograph a wardrobe item.' });
          return;
        }
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] });
        if (!result.canceled) asset = result.assets[0];
      } else if (!asset) {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
          dialog.notify({ title: 'Photo access needed', message: 'Allow photo access to choose an image for your wardrobe.' });
          return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: !multiplePieces && !replaceItemId,
          selectionLimit: multiplePieces || replaceItemId ? 1 : 10,
        });
        if (!result.canceled && result.assets.length > 1) {
          const guestLimit = isGuest
            ? limitGuestBulkSelection(result.assets.length, wardrobeTotalCount, itemCap)
            : { acceptedCount: result.assets.length, omittedCount: 0 };
          if (isGuest && guestLimit.acceptedCount === 0) {
            dialog.alert(
              'Guest wardrobe is full',
              `Your guest wardrobe can hold up to ${itemCap} items. Sign in to add more.`,
              [
                { text: 'Not now', style: 'cancel' },
                { text: 'Sign in', onPress: () => router.push('/sign-in') },
              ],
            );
            return;
          }
          const stagingDirectory = bulkStagingDirectoryUri(FileSystem.cacheDirectory);
          if (!stagingDirectory) {
            setBulkStageNotice('Photos could not be prepared on this device. Please try again.');
            return;
          }
          const assetsToStage = isGuest
            ? result.assets.slice(0, guestLimit.acceptedCount)
            : result.assets;
          const staged = await stagePickedPhotos(assetsToStage, {
            ensureDirectory: async () => {
              const info = await FileSystem.getInfoAsync(stagingDirectory);
              if (info.exists) {
                if (!info.isDirectory) throw new Error('staging_path_not_directory');
                return;
              }
              try {
                await FileSystem.makeDirectoryAsync(stagingDirectory, { intermediates: true });
              } catch (error) {
                const retry = await FileSystem.getInfoAsync(stagingDirectory).catch(() => null);
                if (!retry?.exists || !retry.isDirectory) throw error;
              }
            },
            getInfo: async uri => {
              const info = await FileSystem.getInfoAsync(uri);
              if (!info.exists) return { exists: false };
              return {
                exists: true,
                size: info.size,
                modificationTime: info.modificationTime,
              };
            },
            copy: (from, to) => FileSystem.copyAsync({ from, to }),
            delete: uri => FileSystem.deleteAsync(uri, { idempotent: true }),
            makeUri: pickedAsset =>
              `${stagingDirectory}${Crypto.randomUUID()}.${stagedPhotoExtension(pickedAsset)}`,
            diagnosticsEnabled: UPLOAD_DIAGNOSTICS_ENABLED,
          });
          if (staged.photos.length === 0) {
            setBulkStageNotice(guestLimit.omittedCount > 0
              ? `Only the first ${guestLimit.acceptedCount} photos fit your remaining guest wardrobe space. Those photos could not be prepared; please choose them again.`
              : 'Could not prepare the selected photos. Please choose them again.');
            return;
          }
          let selectionId: string | null = null;
          for (let attempt = 0; attempt < 3 && !selectionId; attempt++) {
            const candidate = Crypto.randomUUID().replace(/-/g, '').slice(0, 12);
            if (storeBulkPhotoSelection(candidate, staged)) selectionId = candidate;
          }
          if (!selectionId) {
            await deleteUnreferencedStagedPhotos(
              staged.photos.map(photo => photo.uri),
              stagingDirectory,
              {
                delete: uri => FileSystem.deleteAsync(uri, { idempotent: true }),
                protectedUris: new Set(wardrobeItems.map(item => item.photoUri)),
              },
            );
            setBulkStageNotice(guestLimit.omittedCount > 0
              ? `Only the first ${guestLimit.acceptedCount} photos fit your remaining guest wardrobe space. Photos could not be prepared; please try again.`
              : 'Photos could not be prepared. Please try again.');
            return;
          }
          router.push({
            pathname: '/bulk-review',
            params: {
              selectionId,
              ...(guestLimit.omittedCount > 0
                ? {
                    guestCapAcceptedCount: String(guestLimit.acceptedCount),
                    guestCapOmittedCount: String(guestLimit.omittedCount),
                  }
                : {}),
            },
          });
          return;
        }
        asset = selectedSingleAsset(result);
      }

      if (!asset) return;
      retryPhotoRef.current = asset;
      setAnalysisFailure(null);
      requestId = photoRequestRef.current + 1;
      photoRequestRef.current = requestId;
      const isNewPhoto = asset.uri !== currentPhotoUriRef.current;
      if (isNewPhoto && !replaceItemId) {
        resetAllFields();
        setPhotoPrepareDiagnostic(null);
      }
      currentPhotoUriRef.current = asset.uri;
      if (replaceItemId) {
        // Recovery changes the photo, not the saved classification or AI quota.
        setPhotoUri(asset.uri);
        setPhotoBgRemoved(false);
        setPhotoWidth(asset.width ?? 0);
        setPhotoHeight(asset.height ?? 0);
        setStep(1);
        return;
      }
      if (multiplePieces) {
        router.push({ pathname: '/multi-item-review', params: { uri: asset.uri } });
        return;
      }
      {
        const categoryWasConfirmed = correctedFieldsRef.current.has('category');
        if (isNewPhoto) correctedFieldsRef.current.clear();
        if (categoryWasConfirmed) correctedFieldsRef.current.add('category');
        categoryRef.current = category;
        if (isNewPhoto) subTypeRef.current = '';
        setClassifying(false);
        setClassifyFlash('none');
        if (isNewPhoto) {
          setSubType('');
          setColorFamily('');
          setDescription('');
          setOccasions([]);
          setSeasons([]);
          setDetailsExpanded(false);
          setMoreDetailsExpanded(false);
        }
        setModelConfidence(undefined);
        if (isNewPhoto) setFormalityLevel(undefined);
        setPhotoUri(asset.uri);
        setPhotoBgRemoved(false);
        setBgStatus('idle');
        setBgRemaining(undefined);
        setPhotoWidth(asset.width ?? 0);
        setPhotoHeight(asset.height ?? 0);
        setStep(1);

        setClassifyFlash('none');
        // eslint-disable-next-line react-hooks/immutability -- Reanimated SharedValues reset the previous completion animation before a new photo is shown.
        cardFadeOpacity.value = 1;
        // eslint-disable-next-line react-hooks/immutability -- Reanimated SharedValues reset the previous completion animation before a new photo is shown.
        completionFillWidth.value = 0;
        if (!preferenceChecked) {
          try {
            const preference = await getAiProcessingPreference();
            setAiPreference(preference);
            if (preference !== 'allowed') {
              setPendingAiAsset(asset);
              if (preference === 'not_asked') setShowAiConsent(true);
              setRetryingClassification(false);
              retryingClassificationRef.current = false;
              return;
            }
          } catch {
            setPendingAiAsset(asset);
            setAiPreferenceError('Your AI preference could not be checked. This photo has not been sent.');
            setRetryingClassification(false);
            retryingClassificationRef.current = false;
            return;
          }
        }
        setRetryingClassification(false);
        retryingClassificationRef.current = false;
        setClassifying(true);
        setPhotoPrepareDiagnostic(null);
        const prepareStartedAt = diagnosticNow();
        let prepareStage: PhotoPrepareDiagnostic['stage'] = 'image-resize';
        // Single and bulk share decoding/resizing/encoding before either provider.
        // Keep only the preview URI in React state. Large image payloads remain
        // local to this async pipeline; any later upload reads the cache file.
        let classifyBase64: string | undefined;
        try {
          const resized = await prepareClassificationImage(asset.uri);
          if (requestId !== photoRequestRef.current) return;
          prepareStage = 'background-removal';
          if (resized.base64) {
            classifyBase64 = resized.base64;

            // PhotoRoom returns the transparent PNG used for preview, Gemini,
            // storage and guest copies. Never flatten it in the client.
            const bgResult = await removeBackground(resized.base64);
            if (requestId !== photoRequestRef.current) return;
            setBgStatus(
              bgResult.status === 'success' ? 'success'
              : bgResult.status === 'limit-reached' ? 'limit-reached'
              : bgResult.status === 'not-authenticated' ? 'not-authenticated'
              : 'idle',
            );
            if (bgResult.status === 'success' && bgResult.remaining !== undefined) {
              setBgRemaining(bgResult.remaining);
            }
            if (bgResult.status === 'success' && bgResult.base64) {
              const cleanPngBase64 = bgResult.base64;
              try {
                if (!FileSystem.cacheDirectory) throw new Error('cache_directory_unavailable');
                const previewUri = `${FileSystem.cacheDirectory}amodka-cutout-${Crypto.randomUUID()}.png`;
                await FileSystem.writeAsStringAsync(previewUri, cleanPngBase64, {
                  encoding: FileSystem.EncodingType.Base64,
                });
                if (requestId !== photoRequestRef.current) return;
                setPhotoUri(previewUri);
                setPhotoBgRemoved(true);
                classifyBase64 = cleanPngBase64;
              } catch {
                reportUploadError({ stage: 'cutout-write', code: 'FAILED' });
                // A failed cache write leaves the original photo visible; the
                // original JPEG remains the preview and classifier fallback.
                setBgStatus('idle');
              }
            }
          }
        } catch (error) {
          reportUploadError({ stage: prepareStage === 'image-resize' ? 'resize' : 'background-removal', code: 'FAILED' });
          if (prepareStage === 'image-resize') {
            const failure = classificationFailurePresentation(error, { localPreparation: true });
            if (failure.kind === 'unreadable') setShowPhotoRefusal(true);
            else setAnalysisFailure(failure);
          }
          // Keep development-only diagnostics in memory; never include the full URI.
          if (requestId === photoRequestRef.current && __DEV__ && UPLOAD_DIAGNOSTICS_ENABLED) {
            const diagnostic = createPhotoPrepareDiagnostic(asset.uri, error, {
              stage: prepareStage,
              width: asset.width,
              height: asset.height,
              usedSerialResizeQueue: false,
              elapsedMs: diagnosticNow() - prepareStartedAt,
            });
            setPhotoPrepareDiagnostic(diagnostic);
            console.log('[single:prepare]', diagnostic);
          }
        }

        if (classifyBase64) {
          try {
            const classified = await classifyWithServer(classifyBase64, category);
            // A response belongs only to the photo draft that initiated it.
            if (requestId !== photoRequestRef.current) return;
            const categoryWasCorrected = correctedFieldsRef.current.has('category');
            const resultCategory = categoryWasCorrected ? categoryRef.current : classified.category;
            if (!categoryWasCorrected) {
              categoryRef.current = classified.category;
              setCategory(classified.category);
            }

            const modelSub = subTypes[resultCategory]?.includes(classified.subType) ? classified.subType : '';
            const validSub = correctedFieldsRef.current.has('subType')
              ? (subTypes[resultCategory]?.includes(subTypeRef.current) ? subTypeRef.current : '')
              : modelSub;
            const validCol = (PICKER_COLOURS as readonly string[]).includes(classified.colorFamily) ? classified.colorFamily : '';
            if (validSub && !correctedFieldsRef.current.has('subType')) {
              subTypeRef.current = validSub;
              setSubType(validSub);
            }
            if (validCol && !correctedFieldsRef.current.has('colorFamily')) setColorFamily(validCol);
            if (!correctedFieldsRef.current.has('description')) setDescription(classified.description);
            if (classified.occasionTags.length > 0 && !correctedFieldsRef.current.has('occasionTags')) setOccasions(classified.occasionTags);
            if (classified.seasonTags.length > 0 && !correctedFieldsRef.current.has('seasonTags')) setSeasons(classified.seasonTags);

            // Set classifier results — then fire sub-type inference to fill any gaps
            if (classified.pattern && !correctedFieldsRef.current.has('pattern')) setPattern(classified.pattern);
            if (classified.patternScale && !correctedFieldsRef.current.has('patternScale')) setPatternScale(classified.patternScale);
            if (classified.fabric && !correctedFieldsRef.current.has('fabric')) setFabric(classified.fabric);
            if (classified.weight && !correctedFieldsRef.current.has('weight')) setWeight(classified.weight);
            if (classified.accentColor && !correctedFieldsRef.current.has('accentColor')) setAccentColor(classified.accentColor);
            if (!correctedFieldsRef.current.has('colorFamily')) {
              if (classified.dominantHsl) setDominantHsl(classified.dominantHsl);
              if (classified.dominantLab) setDominantLab(classified.dominantLab);
            }
            if (classified.modelConfidence !== undefined && correctedFieldsRef.current.size === 0) setModelConfidence(classified.modelConfidence);

            // Apply Gemini-returned detail fields (fit/neckline/sleeveLength/rise/warmthBand)
            if (classified.fit && !correctedFieldsRef.current.has('fit')) setFit(classified.fit);
            if (classified.neckline && !correctedFieldsRef.current.has('neckline')) setNeckline(classified.neckline);
            if (classified.sleeveLength && !correctedFieldsRef.current.has('sleeveLength')) setSleeveLength(classified.sleeveLength);
            if (classified.rise && !correctedFieldsRef.current.has('rise') && !['iro', 'wrapper'].includes(validSub)) setRise(classified.rise);
            if (classified.warmthBand && !correctedFieldsRef.current.has('warmthBand')) setWarmthBand(classified.warmthBand);

            // Omitted classifier details stay unknown. Frozen recommendation
            // fallbacks remain read-time interpretation, not saved garment facts.
            finishClassifying(true);

          } catch (classifyErr: any) {
            if (requestId !== photoRequestRef.current) return;
            const failure = classificationFailurePresentation(classifyErr);
            if (failure.kind === 'unreadable' || isContentGuardrailError(classifyErr)) {
              setClassifying(false);
              setClassifyFlash('none');
              setShowPhotoRefusal(true);
            } else if (failure.kind === 'consent') {
              setClassifying(false);
              setClassifyFlash('none');
              setAnalysisFailure(null);
              setPendingAiAsset(retryPhotoRef.current);
              setShowAiConsent(true);
            } else {
              // API unavailable (quota, rate-limit, or server error) —
              // show error flash, then keep the photo so the user can fill in manually.
              finishClassifying(false);
              if (failure.kind === 'manual') setStep(1);
              reportUploadError({ stage: 'classify', code: 'FAILED' });
              setAnalysisFailure(failure);
            }
          }
        } else {
          setDescription('');
          setClassifying(false);
        }
      }
    } catch {
      reportUploadError({ stage: 'resize', code: 'FAILED' });
      if (requestId === photoRequestRef.current) setClassifying(false);
    }
  };

  const allowAiForCurrentPhoto = async () => {
    const asset = pendingAiAsset;
    if (!asset || savingAiPreference) return;
    setSavingAiPreference(true);
    setAiPreferenceError(null);
    try {
      await setAiProcessingPreference('allowed');
      setAiPreference('allowed');
      setShowAiConsent(false);
      await pickImage(false, asset, true);
    } catch (error) {
      setAiPreferenceError(`${aiPreferenceErrorMessage(error, true)} Your photo has not been sent.`);
    } finally {
      setSavingAiPreference(false);
    }
  };

  const declineAiForCurrentPhoto = () => {
    setShowAiConsent(false);
    setAiPreference('declined');
    setClassifying(false);
    setAiPreferenceError(null);
    setSavingAiPreference(true);
    void setAiProcessingPreference('declined')
      .catch((error) => {
        setAiPreferenceError(`${aiPreferenceErrorMessage(error, true)} AI processing remains unavailable until it can be checked.`);
      })
      .finally(() => setSavingAiPreference(false));
  };

  const dismissAiConsent = () => {
    setShowAiConsent(false);
    setClassifying(false);
    setAiPreferenceError(null);
  };

  const retryAiForCurrentPhoto = async () => {
    const asset = pendingAiAsset;
    if (!asset || savingAiPreference) return;
    setAiPreferenceError(null);
    try {
      const preference = await getAiProcessingPreference();
      setAiPreference(preference);
      if (preference === 'allowed') {
        await pickImage(false, asset, true);
      } else {
        setShowAiConsent(true);
      }
    } catch {
      setAiPreferenceError('Your AI preference could not be checked. This photo has not been sent.');
    }
  };

  const retryClassification = async () => {
    const asset = retryPhotoRef.current;
    if (!asset || retryingClassificationRef.current) return;
    retryingClassificationRef.current = true;
    setRetryingClassification(true);
    setAiPreferenceError(null);
    try {
      await pickImage(false, asset);
    } finally {
      retryingClassificationRef.current = false;
      setRetryingClassification(false);
    }
  };

  // ─── Save ─────────────────────────────────────────────────────────────────

  const cleanupStagedSelection = useCallback(async () => {
    if (returnToBulk === 'true') return;
    const selectionId = stagedSelectionIdRef.current;
    const directoryUri = bulkStagingDirectoryUri(FileSystem.cacheDirectory);
    if (!selectionId || !directoryUri) return;
    await cleanupBulkPhotoSelection(selectionId, directoryUri, {
      delete: uri => FileSystem.deleteAsync(uri, { idempotent: true }),
      protectedUris: protectedWardrobeUrisRef.current,
    });
    stagedSelectionIdRef.current = null;
    stagedSourceUriRef.current = null;
  }, [returnToBulk]);

  const saveConfirmed = async () => {
    if (!photoUri || saveInFlightRef.current) return false;

    if (!subType) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      dialog.notify({ title: 'Choose an item type', message: 'Select the specific type before saving this piece.' });
      return false;
    }
    if (!colorFamily) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      dialog.notify({ title: 'Choose a colour', message: 'Select the dominant colour family before saving this piece.' });
      return false;
    }
    saveInFlightRef.current = true;
    setSaving(true);
    stagedSaveActiveRef.current = Boolean(stagedSourceUriRef.current);
    setSaveStage('resizing');
    let uploadedPhoto: { userId: string; itemId: string; storagePath: string } | null = null;
    let dbStarted = false;
    let failureStage: 'resize' | 'upload' | 'save' | 'local-save' = 'resize';
    let failureStageStartedAt = diagnosticNow();
    let uploadImageBytes: number | null = null;
    let autoRetryCount = 0;
    let lastReportedFailure: unknown;
    let onlineWasRead = false;
    let onlineStatus: boolean | null = null;
    const readOnlineStatus = async (): Promise<boolean | null> => {
      onlineStatus = await readSaveOnlineStatus(() => NetInfo.fetch());
      onlineWasRead = true;
      return onlineStatus;
    };
    const logSaveFailure = async (
      error: unknown,
      stage: 'resize' | 'upload' | 'save' | 'local-save',
      elapsedMs: number,
      retryCount: number,
      cleanupFailed = false,
    ) => {
      const online = await readOnlineStatus();
      reportSingleItemSaveFailure({
        stage,
        code: uploadErrorCode(error),
        errorName: uploadErrorName(error),
        status: storageUploadStatus(error),
        online,
        elapsedMs,
        imageBytes: uploadImageBytes,
        retryCount,
        cleanupFailed,
        storageStage: storageUploadStage(error),
      });
    };
    try {
      if (replaceItemId && !replacementItem) {
        throw new Error('The original garment is no longer available. Reopen it from your wardrobe.');
      }
      const parsedPrice = parseFloat(purchasePrice.replace(/[^0-9.]/g, ''));

      const itemId = Crypto.randomUUID();
      let finalUri = photoUri;
      let finalStoragePath: string | undefined;
      let guestPhotoMetadata: Pick<WardrobeItem, 'localPhotoDimensions' | 'guestSyncNeedsManualRetry'> = {};
      failureStage = 'save';
      failureStageStartedAt = diagnosticNow();
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user || !isGuest) {
        if (!session?.user || !photoUri) {
          throw new Error('Cloud photo upload is required to save an authenticated wardrobe item.');
        }
        failureStage = 'resize';
        failureStageStartedAt = diagnosticNow();
        try {
          const sourceInfo = await FileSystem.getInfoAsync(photoUri);
          if (sourceInfo.exists && 'size' in sourceInfo && typeof sourceInfo.size === 'number') {
            uploadImageBytes = sourceInfo.size;
          }
        } catch {
          // The save can proceed even when the device cannot report source size.
        }
          // Resize to ≤1600 px on the longest edge before uploading to Storage.
          // Cuts a typical 12 MP upload from 6–12 MB to ~300–600 KB with no
          // visible quality loss in wardrobe thumbnails.
          // A successfully removed background is already stored as a PNG cache
          // file — read and upload it unchanged rather than flattening it.
          const MAX_STORAGE_PX = 1600;
          let uploadBase64 = '';
          let uploadMime: 'image/jpeg' | 'image/png' = 'image/jpeg';
          const cachedCutout = await readCachedCutout(photoBgRemoved ? photoUri : undefined,
            uri => FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 }));
          const uploadSourceUri = photoBgRemoved
            ? currentPhotoUriRef.current ?? stagedSourceUriRef.current
            : photoUri;
          if (cachedCutout) {
            uploadBase64 = cachedCutout;
            uploadMime = 'image/png';
          } else {
            if (!uploadSourceUri) throw new Error('Original photo is unavailable.');
            try {
              const w = photoWidth;
              const h = photoHeight;
              const longestEdge = Math.max(w, h);
              if (longestEdge > MAX_STORAGE_PX) {
                const scale = MAX_STORAGE_PX / longestEdge;
                const shrunk = await ImageManipulator.manipulateAsync(
                  uploadSourceUri,
                  [{ resize: { width: Math.round(w * scale), height: Math.round(h * scale) } }],
                  { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG, base64: true },
                );
                if (!shrunk.base64) throw new Error('Photo resize returned no image data.');
                uploadBase64 = shrunk.base64;
              } else {
                // Already within the limit — still re-encode as JPEG for consistent format
                const reencoded = await ImageManipulator.manipulateAsync(
                  uploadSourceUri,
                  [],
                  { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG, base64: true },
                );
                if (!reencoded.base64) throw new Error('Photo resize returned no image data.');
                uploadBase64 = reencoded.base64;
              }
            } catch (error) {
              throw new Error('The photo could not be prepared for upload.', { cause: error });
            }
          }
          const uploadSource = (cachedCutout ? photoUri : uploadSourceUri) ?? undefined;
          let boundedBase64: string;
          try {
            boundedBase64 = await prepareStorageUploadImage(uploadBase64, uploadMime, uploadSource);
          } catch (error) {
            throw new Error('The photo could not be prepared for upload.', { cause: error });
          }
          uploadImageBytes = base64ByteLength(boundedBase64);
          setSaveStage('uploading');
          const extension = uploadMime === 'image/jpeg' ? 'jpg' : 'png';
          const expectedStoragePath = `${session.user.id}/${itemId}.${extension}`;
          let uploaded: { signedUrl: string; storagePath: string } | undefined;
          for (let attempt = 0; attempt < 2; attempt++) {
            const attemptStartedAt = diagnosticNow();
            failureStage = 'upload';
            failureStageStartedAt = attemptStartedAt;
            try {
              uploaded = await uploadPreparedWardrobeImage(
                session.user.id, itemId, uploadMime, boundedBase64, undefined, false,
              );
              break;
            } catch (error) {
              const retryable = isRetryablePhotoUploadError(error);
              lastReportedFailure = error;
              await logSaveFailure(error, 'upload', diagnosticNow() - attemptStartedAt, autoRetryCount);
              if (attempt === 0 && retryable && saveMountedRef.current) {
                autoRetryCount = 1;
                await new Promise<void>(resolve => setTimeout(resolve, 350));
                if (saveMountedRef.current) continue;
              }
              if (storageUploadStage(error)) {
                uploadedPhoto = { userId: session.user.id, itemId, storagePath: expectedStoragePath };
              }
              throw error;
            }
          }
          if (!uploaded) throw new Error('Photo upload did not return a result.');
          finalUri = uploaded.signedUrl;
          finalStoragePath = uploaded.storagePath;
          uploadedPhoto = { userId: session.user.id, itemId, storagePath: uploaded.storagePath };
      } else {
        failureStage = 'local-save';
        failureStageStartedAt = diagnosticNow();
        try {
          const sourceInfo = await FileSystem.getInfoAsync(photoUri);
          if (sourceInfo.exists && 'size' in sourceInfo && typeof sourceInfo.size === 'number') {
            uploadImageBytes = sourceInfo.size;
          }
        } catch {
          // The local save can proceed even when the device cannot report source size.
        }
        const saved = await saveGuestPhoto(
          photoUri, itemId, photoBgRemoved ? 'image/png' : 'image/jpeg',
          photoWidth > 0 && photoHeight > 0 ? { width: photoWidth, height: photoHeight } : undefined,
          currentPhotoUriRef.current ?? stagedSourceUriRef.current ?? undefined,
        );
        finalUri = saved.photoUri;
        guestPhotoMetadata = {
          localPhotoDimensions: saved.localPhotoDimensions,
          guestSyncNeedsManualRetry: saved.guestSyncNeedsManualRetry,
        };
      }
      if (uploadedPhoto && !saveMountedRef.current) throw new Error('Save cancelled before wardrobe persistence.');
      setSaveStage('saving');
      const savedHiddenFields = preserveStoredHiddenFields(replacementItem, {
        weight: asWeight(weight),
        warmthBand: asWarmth(warmthBand),
        formalityLevel,
        rise: asRise(rise),
        accentColor: accentColor && (PICKER_COLOURS as readonly string[]).includes(accentColor)
          ? accentColor
          : undefined,
        metalTone: metalTone === 'gold' || metalTone === 'silver' || metalTone === 'rose-gold' ||
          metalTone === 'mixed' || metalTone === 'none' ? metalTone : undefined,
      });
      const wardrobeItem: Omit<WardrobeItem, 'id' | 'createdAt'> = {
        photoUri: finalUri,
        storagePath: finalStoragePath,
        ...guestPhotoMetadata,
        category,
        subType,
        colorFamily,
        description: description || undefined,
        occasionTags: occasions,
        seasonTags: seasons,
        formalityLevel: savedHiddenFields.formalityLevel,
        purchasePrice: isNaN(parsedPrice) || parsedPrice <= 0 ? undefined : parsedPrice,
        pattern:      asPattern(pattern),
        patternScale: asPatternScale(patternScale),
        printColors,
        fabric:       asFabric(fabric),
        weight:       savedHiddenFields.weight,
        fit:          asFit(fit),
        accentColor:  savedHiddenFields.accentColor,
        metalTone:    savedHiddenFields.metalTone,
        neckline:     asNeckline(neckline),
        sleeveLength: asSleeve(sleeveLength),
        rise:         savedHiddenFields.rise,
        warmthBand:   savedHiddenFields.warmthBand,
        dominantHsl,
        dominantLab,
        modelConfidence,
        confirmedFields: Array.from(correctedFieldsRef.current),
      };
      failureStage = 'save';
      failureStageStartedAt = diagnosticNow();
      dbStarted = true;
      if (replaceItemId) {
        await replaceWardrobeItem(replaceItemId, wardrobeItem);
      } else {
        await addWardrobeItem({ id: itemId, ...wardrobeItem });
      }
      uploadedPhoto = null;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (returnToBulk === 'true' && bulkSelectionId && bulkPhotoIndex !== undefined) {
        const expectedUserId = authenticatedUserId ?? (isGuest ? null : undefined);
        toast.show({
          message: 'Added to your wardrobe',
          thumbnailUri: finalUri,
          actionLabel: 'Undo',
          onAction: async () => {
            if (expectedUserId === undefined) return false;
            const complete = await removeWardrobeItem(itemId, finalUri, expectedUserId);
            if (complete) {
              router.setParams({ undoManualSavedPhotoIndex: String(bulkPhotoIndex) });
            }
            return complete;
          },
        });
        stagedSaveActiveRef.current = false;
        router.dismissTo({
          pathname: '/bulk-review',
          params: { selectionId: bulkSelectionId, manualSavedPhotoIndex: bulkPhotoIndex },
        });
        return true;
      }
      try {
        await cleanupStagedSelection();
      } catch {
        // A cleanup failure must not turn an acknowledged wardrobe save into a reported save failure.
      }
      stagedSaveActiveRef.current = false;
      if (replaceItemId) {
        toast.show({ message: 'Changes saved' });
      } else {
        const expectedUserId = authenticatedUserId ?? (isGuest ? null : undefined);
        toast.show({
          message: 'Added to your wardrobe',
          thumbnailUri: finalUri,
          actionLabel: 'Undo',
          onAction: () => expectedUserId === undefined
            ? Promise.resolve(false)
            : removeWardrobeItem(itemId, finalUri, expectedUserId),
        });
        queueAddedLooksPrompt({
          count: 1,
          anchorItemId: itemId,
          itemName: wardrobeItemDisplayName(colorFamily, subType),
          photoUri: finalUri,
        });
      }
      router.back();
      return true;
    } catch (e) {
      stagedSaveActiveRef.current = false;
      if (e !== lastReportedFailure) {
        await logSaveFailure(e, failureStage, diagnosticNow() - failureStageStartedAt, autoRetryCount);
      }
      // A lost RPC response does not prove the DB rolled back; do not delete
      // a photo that could belong to a committed row.
      const dbCode = (e as { code?: string })?.code;
      if (uploadedPhoto && (!dbStarted || (dbCode && dbCode !== 'INVALID_RPC_RESULT'))) {
        const cleanupStartedAt = diagnosticNow();
        // Cleanup cannot delay the failure dialog if the device has lost connectivity.
        void deleteWardrobeImage(uploadedPhoto.userId, uploadedPhoto.itemId, uploadedPhoto.storagePath)
          .catch(async cleanupError => {
            await logSaveFailure(
              cleanupError, 'save', diagnosticNow() - cleanupStartedAt, autoRetryCount, true,
            );
          });
      }
      saveInFlightRef.current = false;
      setSaving(false);
      setSaveStage(null);
      const errorCode = (e as { code?: string })?.code;
      if (errorCode === 'WARDROBE_CAPACITY_REACHED') {
        dialog.alert(
          'Wardrobe is full',
          'Choose which 30 items to keep in your free wardrobe, then try again.',
          [
            { text: 'Not now', style: 'cancel' },
            { text: 'Choose your 30', onPress: () => router.push('/choose-30') },
          ],
        );
      } else {
        if (!onlineWasRead) await readOnlineStatus();
        const copy = singleItemSaveFailureCopy(
          failureStage,
          onlineStatus,
          e,
        );
        dialog.notify(copy);
      }
      throw e;
    }
  };

  const handleSave = () => {
    if (saving || saveInFlightRef.current) return false;
    return saveConfirmed();
  };

  const handleDismiss = useCallback(async () => {
    if (saving) {
      router.back();
      return;
    }
    try {
      await cleanupStagedSelection();
    } catch {
      // Leaving the form remains available if best-effort cleanup fails.
    }
    router.back();
  }, [saving, cleanupStagedSelection]);

  const toggleOccasion = (tag: OccasionTag) => {
    markCorrected('occasionTags');
    setOccasions(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);
  };

  const toggleSeason = (tag: SeasonTag) => {
    markCorrected('seasonTags');
    setSeasons(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);
  };

  // ─── Whether the form is complete enough to save ──────────────────────────

  const canSave =
    !!photoUri && !classifying && classifyFlash === 'none' && !saving && !!subType && !!colorFamily;

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <SwipeToDismiss scrollTopRef={sheetScrollTopRef} onDismiss={handleDismiss}>
    <StatusBar style="dark" />
    <View style={[styles.container, { paddingTop: (Platform.OS === 'android' ? 0 : insets.top) + webTopInset }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => { void handleDismiss(); }}
          style={styles.closeBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Close add item"
        >
          <Ionicons name="close" size={24} color={Colors.textSecondary} />
        </Pressable>
        <Text style={styles.topTitle}>Add Item</Text>
        <View style={{ width: 56 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={event => {
          sheetScrollTopRef.current = Math.max(0, event.nativeEvent.contentOffset.y);
        }}
      >
        {bulkStageNotice && (
          <View style={styles.bulkStageNotice}>
            <Text accessibilityLiveRegion="polite" style={styles.bulkStageNoticeText}>
              {bulkStageNotice}
            </Text>
          </View>
        )}
        {/* ── Step 0: pick photo + category ─────────────────────────────── */}
        {step === 0 ? (
          <Animated.View entering={FadeInDown.duration(400)}>
            <Text style={styles.sectionTitle}>Choose Photo</Text>
            <View style={styles.photoActions}>
              <AppButton
                label="Take Photo"
                variant="secondary"
                style={{ flex: 1 }}
                buttonStyle={styles.photoBtn}
                onPress={() => pickImage(true)}
                leadingAccessory={<View style={styles.photoBtnIcon}>
                  <Ionicons name="camera" size={28} color={Colors.secondary} />
                </View>}
              />
              <AppButton
                label="From Gallery"
                variant="secondary"
                style={{ flex: 1 }}
                buttonStyle={styles.photoBtn}
                onPress={() => pickImage(false)}
                leadingAccessory={<View style={styles.photoBtnIcon}>
                  <Ionicons name="images" size={28} color={Colors.sage} />
                </View>}
              />
            </View>
            {MULTI_ITEM_CLASSIFIER_UI_ENABLED && !replaceItemId && <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: multiplePieces }}
              onPress={() => setMultiplePieces(value => !value)}
              style={[styles.categoryChip, { marginTop: 16, alignSelf: 'flex-start' }, multiplePieces && styles.categoryChipActive]}
            >
              <Text style={[styles.categoryLabel, multiplePieces && styles.categoryLabelActive]}>
                {multiplePieces ? '✓ ' : '○ '}Several pieces in one photo
              </Text>
            </Pressable>}
            {MULTI_ITEM_CLASSIFIER_UI_ENABLED && multiplePieces && <Text style={{ color: Colors.textSecondary, marginTop: 8 }}>Choose one photo of 2–6 separate garments to review as a set.</Text>}

            <Text style={[styles.sectionTitle, { marginTop: MULTI_ITEM_CLASSIFIER_UI_ENABLED ? 28 : 24 }]}>Category</Text>
            <View style={styles.categoryGrid}>
              {CATEGORIES.map(cat => (
                <Pressable
                  key={cat.id}
                  style={[styles.categoryChip, category === cat.id && styles.categoryChipActive]}
                  onPress={() => {
                    categoryRef.current = cat.id;
                    setCategory(cat.id);
                    markCorrected('category');
                    Haptics.selectionAsync();
                  }}
                >
                  <Ionicons name={cat.icon as any} size={18} color={category === cat.id ? Colors.white : Colors.textSecondary} />
                  <Text style={[styles.categoryLabel, category === cat.id && styles.categoryLabelActive]}>{category === cat.id && subType === 'stole' ? wardrobeCategoryLabel(category, subType) : cat.label}</Text>
                </Pressable>
              ))}
            </View>
          </Animated.View>

        ) : (
          /* ── Step 1: details ────────────────────────────────────────────── */
          <Animated.View entering={FadeInDown.duration(400)}>

            {/* Photo preview */}
            {photoUri && (
              <View style={styles.photoPreview}>
                <GarmentTile
                  uri={photoUri}
                  variant="preview"
                  isCutout={photoBgRemoved}
                  colorFamily={colorFamily}
                  style={styles.previewImage}
                  accessibilityLabel="Selected garment photo"
                />
                <Pressable style={styles.changePhoto} onPress={() => setStep(0)}>
                  <Ionicons name="camera-reverse" size={18} color={Colors.white} />
                </Pressable>
              </View>
            )}

            {__DEV__ && UPLOAD_DIAGNOSTICS_ENABLED && photoPrepareDiagnostic && (
              <Text style={styles.prepareDiagnostic}>
                {`${photoPrepareDiagnostic.stage}: ${photoPrepareDiagnostic.errorName}: ${photoPrepareDiagnostic.message}\n` +
                  `uri=${photoPrepareDiagnostic.uriScheme}; ext=${photoPrepareDiagnostic.fileExtension}; ` +
                  `size=${photoPrepareDiagnostic.width ?? 'unknown'}x${photoPrepareDiagnostic.height ?? 'unknown'}; ` +
                  `queue=${photoPrepareDiagnostic.usedSerialResizeQueue}; elapsed=${photoPrepareDiagnostic.elapsedMs}ms`}
              </Text>
            )}

            {analysisFailure && (
              <View style={styles.aiPausedCard}>
                <Text style={styles.aiPausedTitle}>{analysisFailure.title}</Text>
                <Text style={styles.aiPausedCopy}>{analysisFailure.hint}</Text>
                {analysisFailure.kind === 'manual' ? (
                  <AppButton label={analysisFailure.action} onPress={() => setAnalysisFailure(null)}
                    variant="secondary" size="compact" buttonStyle={styles.aiPausedAction} />
                ) : (
                  <>
                    <AppButton disabled={retryingClassification} busy={retryingClassification} onPress={() => {
                      if (analysisFailure.kind === 'session') {
                        router.push('/sign-in');
                      } else if (retryPhotoRef.current) {
                        void retryClassification();
                      }
                    }} buttonStyle={styles.aiPausedAction} variant="secondary" size="compact"
                      label={analysisFailure.action} loadingLabel="Checking AI preference…" />
                    <AppButton label="Add details manually" onPress={() => setAnalysisFailure(null)}
                      variant="text" size="compact" buttonStyle={styles.aiPausedAction} />
                  </>
                )}
              </View>
            )}

            {photoUri && !replaceItemId && (aiPreference !== 'allowed' || !!aiPreferenceError) && !classifying && manualOnly !== 'true' && (
              <View style={styles.aiPausedCard}>
                <Text style={styles.aiPausedTitle}>AI processing is paused</Text>
                <Text style={styles.aiPausedCopy}>
                  Your selected photo stays here. You can enter item details yourself or choose to use AI for this photo.
                </Text>
                {aiPreferenceError && <Text style={styles.aiPausedError}>{aiPreferenceError}</Text>}
                <AppButton
                  label="Use AI for this photo"
                  disabled={savingAiPreference || !pendingAiAsset}
                  busy={savingAiPreference}
                  onPress={retryAiForCurrentPhoto}
                  variant="secondary"
                  size="compact"
                  buttonStyle={styles.aiPausedAction}
                />
              </View>
            )}

            {/* ── Remaining removals count ───────────────────────────────── */}
            {bgStatus === 'success' && !isPremium && bgRemaining !== undefined && !classifying && (
              <Animated.View entering={FadeInDown.duration(260)}>
                <View style={styles.bgRemainingPill}>
                  <Ionicons name="images-outline" size={14} color={Colors.sage} />
                  <Text style={styles.bgRemainingText}>
                    {bgRemaining} of 20 lifetime background removals left
                  </Text>
                  {bgRemaining <= 3 && (
                    <Pressable
                      onPress={() => router.push('/premium')}
                      style={({ pressed }) => [styles.bgRemainingCta, pressed && { opacity: 0.7 }]}
                    >
                      <Text style={styles.bgRemainingCtaText}>Upgrade</Text>
                    </Pressable>
                  )}
                </View>
              </Animated.View>
            )}

            {/* ── Guest upsell: sign in to unlock BG removal ─────────────── */}
            {bgStatus === 'not-authenticated' && !classifying && (
              <Animated.View entering={FadeInDown.duration(260)}>
                <Pressable
                  style={({ pressed }) => [styles.bgUpsellPill, pressed && { opacity: 0.8 }]}
                  onPress={() => router.push('/sign-in')}
                >
                  <Ionicons name="lock-closed-outline" size={14} color={Colors.secondary} />
                  <Text style={styles.bgUpsellText}>Sign in to unlock automatic background removal</Text>
                  <Ionicons name="chevron-forward" size={14} color={Colors.textSecondary} />
                </Pressable>
              </Animated.View>
            )}

            {/* ── Limit-reached: BG removal quota exhausted ──────────────── */}
            {bgStatus === 'limit-reached' && !classifying && (
              isPremium ? (
                <Animated.View entering={FadeInDown.duration(260)} style={styles.bgLimitPill}>
                  <Ionicons name="hourglass-outline" size={14} color={Colors.textSecondary} />
                  <Text style={styles.bgLimitText}>Your 20 lifetime background removals are used — you can still add this photo as it is</Text>
                </Animated.View>
              ) : (
                <Animated.View entering={FadeInDown.duration(260)}>
                  <Pressable
                    style={({ pressed }) => [styles.bgLimitPill, styles.bgLimitPillUpgrade, pressed && { opacity: 0.8 }]}
                    onPress={() => router.push('/premium')}
                  >
                    <Ionicons name="hourglass-outline" size={14} color={Colors.textSecondary} />
                    <Text style={styles.bgLimitText}>Your 20 lifetime background removals are used — you can still add this photo as it is</Text>
                    <View style={styles.bgLimitCta}>
                      <Text style={styles.bgLimitCtaText}>Upgrade</Text>
                      <Ionicons name="chevron-forward" size={12} color={Colors.secondary} />
                    </View>
                  </Pressable>
                </Animated.View>
              )
            )}

            {/* Classifier status / description */}
            {(classifying || retryingClassification || classifyFlash !== 'none') ? (
              <Animated.View style={[styles.classifyingCard, cardFadeStyle]}>
                <View style={styles.classifyingRow}>
                  {classifying || retryingClassification ? (
                    <ActivityIndicator size="small" color={Colors.secondary} />
                  ) : classifyFlash === 'success' ? (
                    <Ionicons name="checkmark-circle" size={18} color={Colors.secondary} />
                  ) : (
                    <Ionicons name="alert-circle" size={18} color="#B94040" />
                  )}
                  <Text style={styles.classifyingText}>
                    {retryingClassification
                      ? 'Checking AI preference…'
                      : classifying
                      ? 'Analysing photo…'
                      : classifyFlash === 'success'
                      ? 'Analysis complete'
                      : 'Auto-fill unavailable'}
                  </Text>
                </View>
                <View
                  style={styles.classifyingTrack}
                  onLayout={e => { classifyingTrackWidth.value = e.nativeEvent.layout.width; }}
                >
                  {classifying || retryingClassification ? (
                    <Animated.View style={[styles.classifyingFill, shimmerStyle]} />
                  ) : (
                    <Animated.View style={completionFillStyle} />
                  )}
                </View>
                <Text style={styles.classifyingHint}>
                  {retryingClassification
                    ? 'Your photo has not been sent'
                    : classifying
                    ? 'Reading colour, fabric and style details'
                    : classifyFlash === 'success'
                    ? 'Details filled in below'
                    : 'Please fill in the details below'}
                </Text>
              </Animated.View>
            ) : description ? (
              <View style={styles.descriptionCard}>
                <Ionicons name="sparkles" size={15} color={Colors.secondary} />
                <Text style={styles.descriptionText}>{"Looks like " + description.charAt(0).toLowerCase() + description.slice(1)}</Text>
              </View>
            ) : null}

            <View style={styles.reviewIntro}>
              <Text style={styles.eyebrow}>THE STYLIST&apos;S READ</Text>
              <Text style={styles.reviewTitle}>A first impression, not a final word.</Text>
              <Text style={styles.reviewCopy}>Check the piece and colour. Keep details you know; leave anything uncertain blank.</Text>
            </View>

            <View style={styles.semanticSummary}>
              <View style={[styles.summarySwatch, colorFamily ? { backgroundColor: colorDots[colorFamily] || Colors.border } : null]} />
              <View style={styles.summaryCopy}>
                <Text style={styles.summaryTitle}>
                  {subType ? subType.replace(/-/g, ' ') : 'Garment type to review'}
                </Text>
                <Text style={styles.summaryMeta}>
                  {[wardrobeCategoryLabel(category, subType), colorFamily ? wardrobeValueLabel(colorFamily) : 'Colour to review'].filter(Boolean).join('  ·  ')}
                </Text>
              </View>
              <Ionicons name="sparkles-outline" size={17} color={Colors.secondary} />
            </View>
            <Text style={styles.draftHint}>Suggestions are a starting point. Your selections are the authority.</Text>

            {/* ── Category ────────────────────────────────────────────────── */}
            <Text style={styles.sectionTitle}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 20 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {CATEGORIES.map(cat => (
                  <Pressable
                    key={cat.id}
                    style={[styles.chipSmall, category === cat.id && styles.chipSmallActive]}
                    onPress={() => handleCategoryChange(cat.id)}
                  >
                    <Text style={[styles.chipSmallText, category === cat.id && styles.chipSmallTextActive]}>{category === cat.id && subType === 'stole' ? wardrobeCategoryLabel(category, subType) : cat.label}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>

            {/* ── Type * ──────────────────────────────────────────────────── */}
            <Text style={styles.sectionTitle}>
              Type <Text style={styles.requiredAsterisk}>*</Text>
            </Text>
            {!subType && !classifying && classifyFlash === 'none' && (
              <Text style={styles.requiredHint}>Pick the specific type so your blueprint matches accurately.</Text>
            )}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 20 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {manualSubtypeOptions(category, subTypes[category]).map(st => (
                  <Pressable
                    key={st}
                    style={[styles.chipSmall, subType === st && styles.chipSmallActive]}
                    onPress={() => handleSubTypeSelect(st)}
                  >
                    <Text style={[styles.chipSmallText, subType === st && styles.chipSmallTextActive]}>
                      {st.replace(/-/g, ' ')}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>

            {/* ── Color * ─────────────────────────────────────────────────── */}
            <Text style={styles.sectionTitle}>
              Colour <Text style={styles.requiredAsterisk}>*</Text>
            </Text>
            {!colorFamily && !classifying && classifyFlash === 'none' && (
              <Text style={styles.requiredHint}>Pick the dominant colour family.</Text>
            )}
            <View style={styles.colorGrid}>
              {colorFamilies.map(cf => (
                <Pressable
                  key={cf}
                  style={[styles.colorChip, colorFamily === cf && styles.colorChipActive]}
                  onPress={() => {
                    markCorrected('colorFamily');
                    // Family corrections must not keep perceptual coordinates
                    // from the previous image suggestion.
                    setDominantHsl(centroidHsl(cf));
                    setDominantLab(centroidLab(cf));
                    setColorFamily(cf);
                  }}
                >
                  <View style={[styles.colorDot, { backgroundColor: colorDots[cf] || '#ccc' }]} />
                  <Text style={[styles.colorLabel, colorFamily === cf && { color: Colors.primary }]}>{wardrobeValueLabel(cf)}</Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: detailsExpanded }}
              onPress={() => setDetailsExpanded(value => !value)}
              style={({ pressed }) => [styles.detailsToggle, pressed && { opacity: 0.82, transform: [{ scale: 0.99 }] }]}
            >
              <View style={styles.detailsToggleCopy}>
                <Text style={styles.detailsToggleTitle}>Refine styling details</Text>
                <Text style={styles.detailsToggleHint}>
                  {detailsExpanded ? 'Only details relevant to this piece are shown' : 'Optional · fabric, silhouette, wear occasions'}
                </Text>
              </View>
              <Ionicons name={detailsExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.primary} />
            </Pressable>

            {detailsExpanded && (
            <View style={styles.detailsPanel}>
            <Text style={styles.detailsIntro}>Add only what you can confidently recognise. These help the stylist balance texture, proportion and occasion.</Text>

            {/* ── Fit (core garments) ─────────────────────────────────────── */}
            {isCore && <>
            <Text style={[styles.sectionTitle, { marginTop: 20 }]}>
              Fit{' '}
              {needsFit
                ? <Text style={styles.requiredAsterisk}>*</Text>
                : <Text style={styles.optionalLabel}>(optional)</Text>
              }
            </Text>
            {needsFit && !fit && (
              <Text style={styles.requiredHint}>
                Fit drives proportion-balance scoring — slim under loose, tailored under boxy.
              </Text>
            )}
            <View style={styles.chipRow}>
              {FITS.map(f => (
                <Pressable
                  key={f}
                  style={[styles.chipSmall, fit === f && styles.chipSmallActive]}
                  onPress={() => {
                    markCorrected('fit');
                    setFit(fit === f ? undefined : f);
                  }}
                >
                  <Text style={[styles.chipSmallText, fit === f && styles.chipSmallTextActive]}>{f}</Text>
                </Pressable>
              ))}
            </View>
            </>}

            {/* Textile accessories can record a pattern without guessing one. */}
            {showsMaterialFields && (
              <>
                <Text style={styles.sectionTitle}>
                  Pattern {needsPattern
                    ? <Text style={styles.requiredAsterisk}>*</Text>
                    : <Text style={styles.optionalLabel}>(optional)</Text>}
                </Text>
                {needsPattern && !pattern && (
                  <Text style={styles.requiredHint}>Select a pattern — choose Solid if the item has no print.</Text>
                )}
                <View style={styles.chipRowWrap}>
                  {PATTERNS.map(p => (
                    <Pressable
                      key={p}
                      style={[styles.chipSmall, pattern === p && styles.chipSmallActive]}
                      onPress={() => {
                        const next = pattern === p ? undefined : p;
                        markCorrected('pattern');
                        setPattern(next);
                        if (!next || next === 'solid') {
                          setPatternScale(undefined);
                          correctedFieldsRef.current.add('patternScale');
                          correctedFieldsRef.current.delete('printColors');
                          setPrintColors(undefined);
                          setPrintColorsConfirmed(false);
                        }
                      }}
                    >
                      <Text style={[styles.chipSmallText, pattern === p && styles.chipSmallTextActive]}>
                        {p.replace(/-/g, ' ')}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {pattern && pattern !== 'solid' && (
                  <>
                    <Text style={styles.sectionTitle}>
                      Pattern scale <Text style={styles.optionalLabel}>(optional)</Text>
                    </Text>
                    <View style={styles.chipRow}>
                      {PATTERN_SCALES.map(s => (
                        <Pressable
                          key={s}
                          style={[styles.chipSmall, patternScale === s && styles.chipSmallActive]}
                          onPress={() => {
                            markCorrected('patternScale');
                            setPatternScale(patternScale === s ? undefined : s);
                          }}
                        >
                          <Text style={[styles.chipSmallText, patternScale === s && styles.chipSmallTextActive]}>{s}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                )}
                {pattern && pattern !== 'solid' && (
                  <>
                    <Text style={styles.sectionTitle}>
                      Print colours <Text style={styles.optionalLabel}>(optional)</Text>
                    </Text>
                    <Text style={styles.detailsIntro}>Choose up to three colours you can see in the print.</Text>
                    <PrintColourChips
                      testIDPrefix="add-item-print-colour"
                      selected={printColors ?? []}
                      notSure={printColorsConfirmed && printColors?.length === 0}
                      onToggle={togglePrintColor}
                      onNotSure={markPrintColorsNotSure}
                    />
                  </>
                )}
              </>
            )}

            {/* Fabric is optional for a stole: a visual motif cannot prove fiber. */}
            {showsTextileFields && (
              <>
                <Text style={styles.sectionTitle}>
                  Fabric {needsFabric
                    ? <Text style={styles.requiredAsterisk}>*</Text>
                    : <Text style={styles.optionalLabel}>(optional)</Text>}
                </Text>
                {needsFabric && !fabric && (
                  <Text style={styles.requiredHint}>Fabric drives texture-harmony scoring. Pick the closest match.</Text>
                )}
                <View style={styles.chipRowWrap}>
                  {FABRICS.map(f => (
                    <Pressable
                      key={f}
                      style={[styles.chipSmall, fabric === f && styles.chipSmallActive]}
                      onPress={() => {
                        markCorrected('fabric');
                        setFabric(fabric === f ? undefined : f);
                      }}
                    >
                      <Text style={[styles.chipSmallText, fabric === f && styles.chipSmallTextActive]}>{fabricOptionLabel(f)}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            {/* ── Weight (layering signal for core garments) ──────────────── */}
            {ADD_ITEM_WEIGHT_CONTROL_ENABLED && isCore && (
              <>
                <Text style={styles.sectionTitle}>
                  Weight <Text style={styles.optionalLabel}>(optional)</Text>
                </Text>
                <Text style={styles.detailsIntro}>A visual estimate can help balance layers; leave it unset if unclear.</Text>
                <View style={styles.chipRow}>
                  {FABRIC_WEIGHTS.map(w => (
                    <Pressable
                      key={w}
                      style={[styles.chipSmall, weight === w && styles.chipSmallActive]}
                      onPress={() => {
                        markCorrected('weight');
                        setWeight(weight === w ? undefined : w);
                      }}
                    >
                      <Text style={[styles.chipSmallText, weight === w && styles.chipSmallTextActive]}>{w}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            {/* ── Neckline (tops, dresses and outerwear) ──────────────────── */}
            {appliesToCategory('neckline', category) && (
              <>
                <Text style={styles.sectionTitle}>
                  Neckline{' '}
                  {needsNeckline
                    ? <Text style={styles.requiredAsterisk}>*</Text>
                    : <Text style={styles.optionalLabel}>(optional)</Text>
                  }
                </Text>
                {needsNeckline && !neckline && (
                  <Text style={styles.requiredHint}>
                    Neckline coordinates jewellery placement and flatters your face shape.
                  </Text>
                )}
                <View style={styles.chipRowWrap}>
                  {NECKLINES.map(n => (
                    <Pressable
                      key={n}
                      style={[styles.chipSmall, neckline === n && styles.chipSmallActive]}
                      onPress={() => {
                        markCorrected('neckline');
                        setNeckline(neckline === n ? undefined : n);
                      }}
                    >
                      <Text style={[styles.chipSmallText, neckline === n && styles.chipSmallTextActive]}>
                        {n.replace(/-/g, ' ')}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            {/* ── Sleeve (garments with sleeves) ──────────────────────────── */}
            {appliesToCategory('sleeveLength', category) && (
              <>
                <Text style={styles.sectionTitle}>
                  Sleeve{' '}
                  {needsSleeveLength
                    ? <Text style={styles.requiredAsterisk}>*</Text>
                    : <Text style={styles.optionalLabel}>(optional)</Text>
                  }
                </Text>
                {needsSleeveLength && !sleeveLength && (
                  <Text style={styles.requiredHint}>Needed to honour your no-sleeveless setting and balance proportions.</Text>
                )}
                <View style={styles.chipRow}>
                  {SLEEVES.map(s => (
                    <Pressable
                      key={s}
                      style={[styles.chipSmall, sleeveLength === s && styles.chipSmallActive]}
                      onPress={() => {
                        markCorrected('sleeveLength');
                        setSleeveLength(sleeveLength === s ? undefined : s);
                      }}
                    >
                      <Text style={[styles.chipSmallText, sleeveLength === s && styles.chipSmallTextActive]}>
                        {s.replace(/-/g, ' ')}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            {/* ── Rise (optional, conventional bottoms only) ──────────────── */}
            {ADD_ITEM_RISE_CONTROL_ENABLED && appliesToCategory('rise', category) && (
              <>
                <Text style={styles.sectionTitle}>
                  Rise <Text style={styles.optionalLabel}>(optional)</Text>
                </Text>
                {!rise && <Text style={styles.detailsIntro}>Leave unset if rise is unclear or not applicable to the construction.</Text>}
                <View style={styles.chipRow}>
                  {RISES.map(r => (
                    <Pressable
                      key={r}
                      style={[styles.chipSmall, rise === r && styles.chipSmallActive]}
                      onPress={() => {
                        markCorrected('rise');
                        setRise(rise === r ? undefined : r);
                      }}
                    >
                      <Text style={[styles.chipSmallText, rise === r && styles.chipSmallTextActive]}>{r}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            {/* ── Warmth (weather-relevant layer) ─────────────────────────── */}
            {ADD_ITEM_WARMTH_CONTROL_ENABLED && appliesToCategory('warmthBand', category) && (
              <>
                <Text style={styles.sectionTitle}>Warmth <Text style={styles.optionalLabel}>(optional)</Text></Text>
                <View style={styles.chipRowWrap}>
                  {WARMTHS.map(w => (
                    <Pressable
                      key={w}
                      style={[styles.chipSmall, warmthBand === w && styles.chipSmallActive]}
                      onPress={() => {
                        markCorrected('warmthBand');
                        setWarmthBand(warmthBand === w ? undefined : w);
                      }}
                    >
                      <Text style={[styles.chipSmallText, warmthBand === w && styles.chipSmallTextActive]}>{WARMTH_LABELS[w]}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            {ADD_ITEM_FORMALITY_CONTROL_ENABLED && (
              <>
                <Text style={styles.sectionTitle}>Formality <Text style={styles.optionalLabel}>(optional)</Text></Text>
                <Text style={styles.detailsIntro}>A personal rating from 1 to 10. Leave blank if you would rather not label it.</Text>
                <View style={styles.formalityRow}>
                  <TextInput
                    accessibilityLabel="Formality level from 1 to 10, optional"
                    style={styles.formalityInput}
                    placeholder="Not set"
                    placeholderTextColor={Colors.textLight}
                    keyboardType="decimal-pad"
                    value={formalityLevel === undefined ? '' : String(formalityLevel)}
                    onChangeText={value => {
                      setModelConfidence(undefined);
                      if (!value.trim()) {
                        setFormalityLevel(undefined);
                        correctedFieldsRef.current.add('formalityLevel');
                        return;
                      }
                      const numeric = Number(value);
                      if (Number.isFinite(numeric)) {
                        correctedFieldsRef.current.add('formalityLevel');
                        setFormalityLevel(Math.min(10, Math.max(1, numeric)));
                      }
                    }}
                  />
                  <Text style={styles.formalityScale}>1 · relaxed     10 · formal</Text>
                </View>
              </>
            )}

            {/* ── Metal tone (optional — jewelry / bag / shoes) ────────────── */}
            {ADD_ITEM_METAL_TONE_CONTROL_ENABLED && appliesToCategory('metalTone', category) && (
              <>
                <Text style={styles.sectionTitle}>
                  Metal tone <Text style={styles.optionalLabel}>(optional)</Text>
                </Text>
                <View style={styles.chipRowWrap}>
                  {METAL_TONES.map(m => (
                    <Pressable
                      key={m}
                      style={[styles.chipSmall, metalTone === m && styles.chipSmallActive]}
                      onPress={() => {
                        markCorrected('metalTone');
                        setMetalTone(metalTone === m ? undefined : m);
                      }}
                    >
                      <Text style={[styles.chipSmallText, metalTone === m && styles.chipSmallTextActive]}>
                        {m === 'rose-gold' ? 'Rose gold' : m}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            <Pressable
              testID="add-item-more-details"
              accessibilityRole="button"
              accessibilityState={{ expanded: moreDetailsExpanded }}
              onPress={() => setMoreDetailsExpanded(value => !value)}
              style={({ pressed }) => [styles.moreDetailsToggle, pressed && { opacity: 0.82 }]}
            >
              <View style={styles.moreDetailsCopy}>
                <Text style={styles.moreDetailsTitle}>More details</Text>
                <Text style={styles.moreDetailsSubtitle}>Occasions and seasons</Text>
              </View>
              <View style={styles.moreDetailsRight}>
                <Text style={styles.moreDetailsOptional}>Optional</Text>
                <Ionicons
                  name={moreDetailsExpanded ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={Colors.textSecondary}
                />
              </View>
            </Pressable>
            {moreDetailsExpanded && (
              <>
                <Text style={styles.sectionTitle}>Occasion</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
                  {OCCASIONS.map(o => (
                    <Pressable
                      key={o}
                      style={[styles.chipSmall, occasions.includes(o) && styles.chipSmallActive]}
                      onPress={() => toggleOccasion(o)}
                    >
                      <Text style={[styles.chipSmallText, occasions.includes(o) && styles.chipSmallTextActive]}>
                        {OCCASION_LABELS[o]}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.sectionTitle}>Season</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 24 }}>
                  {SEASONS.map(s => (
                    <Pressable
                      key={s}
                      style={[styles.chipSmall, seasons.includes(s) && styles.chipSmallActive]}
                      onPress={() => toggleSeason(s)}
                    >
                      <Text style={[styles.chipSmallText, seasons.includes(s) && styles.chipSmallTextActive]}>
                        {s.replace(/-/g, ' ')}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            {/* ── Accent color (optional) ──────────────────────────────────── */}
            {ADD_ITEM_ACCENT_COLOR_CONTROL_ENABLED && (
              <>
                <Text style={styles.sectionTitle}>
                  Accent colour <Text style={styles.optionalLabel}>(optional)</Text>
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                  {colorFamilies.map(cf => (
                    <Pressable
                      key={cf}
                      style={[styles.chipSmall, accentColor === cf && styles.chipSmallActive]}
                      onPress={() => {
                        markCorrected('accentColor');
                        setAccentColor(accentColor === cf ? undefined : cf);
                      }}
                    >
                      <Text style={[styles.chipSmallText, accentColor === cf && styles.chipSmallTextActive]}>{cf}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            {/* ── Purchase price (optional) ────────────────────────────────── */}
            <Text style={styles.sectionTitle}>
              Purchase Price <Text style={styles.optionalLabel}>(optional)</Text>
            </Text>
            <View style={styles.priceInputRow}>
              <View style={styles.priceCurrencyWrap}>
                <Ionicons name="pricetag-outline" size={15} color={Colors.textSecondary} />
              </View>
              <TextInput
                style={styles.priceInput}
                placeholder="e.g. 45.00"
                placeholderTextColor={Colors.textLight}
                keyboardType="decimal-pad"
                value={purchasePrice}
                onChangeText={setPurchasePrice}
                returnKeyType="done"
              />
            </View>
            <Text style={styles.priceHint}>Used to calculate cost per wear as you log outfits</Text>

            </View>
            )}

          </Animated.View>
        )}
        <View style={{ height: 100 }} />
      </ScrollView>

      {/* ── Save button / progress ──────────────────────────────────────────── */}
      {step === 1 && (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 20) + (Platform.OS === 'web' ? 34 : 0) }]}>
          <AppButton
            testID="add-item-save"
            label="Save to Wardrobe"
            loadingLabel={displayedLabel}
            onPress={handleSave}
            disabled={!canSave}
            variant="primary"
            successHoldMs={0}
            leadingAccessory={!saving ? <Ionicons name="checkmark" size={22} color={UI_TOKENS.color.ivory} /> : undefined}
            buttonStyle={styles.saveButton}
          />
        </View>
      )}
      <AiProcessingConsent
        visible={showAiConsent}
        busy={savingAiPreference}
        context="upload"
        error={aiPreferenceError}
        onAllow={allowAiForCurrentPhoto}
        onDecline={declineAiForCurrentPhoto}
        onDismiss={dismissAiConsent}
      />
      <PhotoRefusalDialog
        visible={showPhotoRefusal}
        onManual={() => { setShowPhotoRefusal(false); setStep(1); }}
        onChoosePhoto={() => {
          setShowPhotoRefusal(false);
          setPhotoUri(null);
          setPhotoBgRemoved(false);
          setStep(0);
        }}
      />
    </View>
    </SwipeToDismiss>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container:         { flex: 1, backgroundColor: Colors.background },
  topBar:            { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 },
  closeBtn:          { minWidth: 56, height: 44, alignItems: 'flex-start', justifyContent: 'center' },
  topTitle:          { fontFamily: 'Inter_600SemiBold', fontSize: rs(17), color: Colors.primary },
  scrollContent:     { paddingHorizontal: 20, paddingBottom: 24 },
  reviewIntro:       { marginTop: 4, marginBottom: 14 },
  eyebrow:           { fontFamily: 'Inter_500Medium', fontSize: rs(10), letterSpacing: 1, color: Colors.sage, marginBottom: 7 },
  reviewTitle:       { fontFamily: 'Inter_600SemiBold', fontSize: rs(21), color: Colors.primary, letterSpacing: -0.5, marginBottom: 5 },
  reviewCopy:        { fontFamily: 'Inter_400Regular', fontSize: rs(13), color: Colors.textSecondary, lineHeight: 19 },
  semanticSummary:   { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 15, paddingHorizontal: 14, paddingVertical: 13, marginBottom: 6, shadowColor: Colors.primary, shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  summarySwatch:     { width: 34, height: 34, borderRadius: 11, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.background },
  summaryCopy:       { flex: 1, gap: 3 },
  summaryTitle:      { fontFamily: 'Inter_600SemiBold', fontSize: rs(15), color: Colors.primary, textTransform: 'capitalize' },
  summaryMeta:       { fontFamily: 'Inter_400Regular', fontSize: rs(12), color: Colors.textSecondary, textTransform: 'capitalize' },
  draftHint:         { fontFamily: 'Inter_400Regular', fontSize: rs(11), color: Colors.textLight, marginBottom: 19 },
  detailsToggle:    { minHeight: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: Colors.white, borderRadius: 14, paddingHorizontal: 15, paddingVertical: 11, marginTop: 19, marginBottom: 12, borderWidth: 1, borderColor: Colors.border },
  detailsToggleCopy: { gap: 3 },
  detailsToggleTitle: { fontFamily: 'Inter_600SemiBold', fontSize: rs(14), color: Colors.primary },
  detailsToggleHint: { fontFamily: 'Inter_400Regular', fontSize: rs(11), color: Colors.textSecondary },
  detailsPanel:     { backgroundColor: Colors.white, borderRadius: 16, borderWidth: 1, borderColor: Colors.border, padding: 14, marginBottom: 8 },
  moreDetailsToggle: {
    height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: 12, marginBottom: 14,
  },
  moreDetailsCopy: { flex: 1, gap: 3 },
  moreDetailsTitle: { fontFamily: 'Inter_600SemiBold', fontSize: rs(13), color: Colors.primary },
  moreDetailsSubtitle: { fontFamily: 'Inter_400Regular', fontSize: rs(11), color: Colors.textSecondary },
  moreDetailsRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  moreDetailsOptional: { fontFamily: 'Inter_400Regular', fontSize: rs(11), color: Colors.textLight },
  detailsIntro:     { fontFamily: 'Inter_400Regular', fontSize: rs(12), lineHeight: 18, color: Colors.textSecondary, marginBottom: 12 },
  formalityRow:     { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  formalityInput:   { width: 98, minHeight: 46, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 13, backgroundColor: Colors.background, fontFamily: 'Inter_500Medium', fontSize: rs(15), color: Colors.primary },
  formalityScale:   { fontFamily: 'Inter_400Regular', fontSize: rs(11), color: Colors.textSecondary, flex: 1 },
  sectionTitle:      { fontFamily: 'Inter_600SemiBold', fontSize: rs(15), color: Colors.primary, marginBottom: 12, letterSpacing: -0.3, marginTop: 4 },
  bulkStageNotice:   { backgroundColor: '#F8E9DF', borderRadius: 12, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 14, paddingVertical: 11, marginBottom: 14 },
  bulkStageNoticeText: { fontFamily: 'Inter_500Medium', fontSize: rs(12), lineHeight: 18, color: Colors.primary },
  photoActions:      { flexDirection: 'row', gap: 14 },
  photoBtn:          { height: 'auto', backgroundColor: Colors.white, borderRadius: 16, padding: 24, flexDirection: 'column', gap: 0, alignItems: 'center' },
  photoBtnIcon:      { width: 56, height: 56, borderRadius: 16, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  categoryGrid:      { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryChip:      { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  categoryChipActive:{ backgroundColor: Colors.primary, borderColor: Colors.primary },
  categoryLabel:     { fontFamily: 'Inter_500Medium', fontSize: rs(13), color: Colors.textSecondary },
  categoryLabelActive:{ color: Colors.white },
  photoPreview:      { width: '100%', aspectRatio: 0.75, borderRadius: 16, overflow: 'hidden', marginBottom: 16, position: 'relative' },
  previewImage:      { width: '100%', height: '100%' },
  changePhoto:       { position: 'absolute', bottom: 12, right: 12, width: 40, height: 40, borderRadius: 12, backgroundColor: Colors.overlay, alignItems: 'center', justifyContent: 'center' },
  prepareDiagnostic: {
    marginBottom: 12, padding: 8, borderRadius: 8, backgroundColor: Colors.primary,
    color: Colors.white, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: rs(8), lineHeight: rs(11),
  },
  aiPausedCard:      { backgroundColor: Colors.white, borderRadius: 14, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: Colors.border, gap: 8 },
  aiPausedTitle:     { fontFamily: 'Inter_600SemiBold', fontSize: rs(14), color: Colors.primary },
  aiPausedCopy:      { fontFamily: 'Inter_400Regular', fontSize: rs(13), color: Colors.textSecondary, lineHeight: 20 },
  aiPausedError:     { fontFamily: 'Inter_400Regular', fontSize: rs(12), color: Colors.error },
  aiPausedAction:    { minHeight: 42, borderRadius: 9, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, marginTop: 2 },
  aiPausedActionText:{ fontFamily: 'Inter_500Medium', fontSize: rs(13), color: Colors.primary },
  classifyingCard:   { backgroundColor: Colors.white, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 16, borderWidth: 1, borderColor: Colors.border, gap: 8 },
  classifyingRow:    { flexDirection: 'row', alignItems: 'center', gap: 8 },
  classifyingText:   { fontFamily: 'Inter_600SemiBold', fontSize: rs(13), color: Colors.primary },
  classifyingTrack:  { height: 3, borderRadius: 2, backgroundColor: Colors.border, overflow: 'hidden' },
  classifyingFill:   { width: '38%', height: '100%', borderRadius: 2, backgroundColor: Colors.secondary },
  classifyingHint:   { fontFamily: 'Inter_400Regular', fontSize: rs(11), color: Colors.textLight, letterSpacing: 0.1 },
  descriptionCard:   { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.white, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 20, borderWidth: 1, borderColor: Colors.border },
  descriptionText:   { fontFamily: 'Inter_500Medium', fontSize: rs(14), color: Colors.primary, flex: 1 },
  chipSmall:         { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  chipSmallActive:   { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipSmallText:     { fontFamily: 'Inter_500Medium', fontSize: rs(13), color: Colors.textSecondary, textTransform: 'capitalize' },
  chipSmallTextActive:{ color: Colors.white },
  chipRow:           { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  chipRowWrap:       { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  colorGrid:         { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  colorChip:         { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  colorChipActive:   { borderColor: Colors.secondary, backgroundColor: Colors.secondary + '10' },
  colorDot:          { width: 14, height: 14, borderRadius: 7, borderWidth: 0.5, borderColor: Colors.border },
  colorLabel:        { fontFamily: 'Inter_500Medium', fontSize: rs(12), color: Colors.textSecondary, textTransform: 'capitalize' },
  footer:            { paddingHorizontal: 20, paddingTop: 12, backgroundColor: Colors.background, borderTopWidth: 1, borderTopColor: Colors.border },
  saveButton:        { width: '100%', height: 56, borderRadius: UI_TOKENS.radius.button },
  addedBanner:       { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.white, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14, borderWidth: 1, borderColor: Colors.border, borderLeftWidth: 3, borderLeftColor: Colors.secondary, shadowColor: Colors.secondary, shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  addedBannerIconWrap: { width: 22, height: 22, borderRadius: 11, backgroundColor: Colors.secondary, alignItems: 'center', justifyContent: 'center' },
  addedBannerText:   { fontFamily: 'Inter_500Medium', fontSize: rs(13), color: Colors.primary, flex: 1 },
  bgUpsellPill:      { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.white, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14, borderWidth: 1, borderColor: Colors.border, borderLeftWidth: 3, borderLeftColor: Colors.secondary, shadowColor: Colors.secondary, shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  bgUpsellText:      { fontFamily: 'Inter_500Medium', fontSize: rs(13), color: Colors.primary, flex: 1 },
  bgLimitPill:       { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.white, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14, borderWidth: 1, borderColor: Colors.border, borderLeftWidth: 3, borderLeftColor: Colors.textSecondary, shadowColor: Colors.primary, shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  bgLimitPillUpgrade: { borderLeftColor: Colors.secondary },
  bgLimitText:       { fontFamily: 'Inter_500Medium', fontSize: rs(13), color: Colors.textSecondary, flex: 1 },
  bgLimitCta:        { flexDirection: 'row', alignItems: 'center', gap: 2 },
  bgLimitCtaText:    { fontFamily: 'Inter_600SemiBold', fontSize: rs(12), color: Colors.secondary },
  bgRemainingPill:   { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.white, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14, borderWidth: 1, borderColor: Colors.border, borderLeftWidth: 3, borderLeftColor: Colors.sage, shadowColor: Colors.primary, shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  bgRemainingText:   { fontFamily: 'Inter_500Medium', fontSize: rs(13), color: Colors.textSecondary, flex: 1 },
  bgRemainingCta:    { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: Colors.secondary + '18', borderWidth: 1, borderColor: Colors.secondary + '40' },
  bgRemainingCtaText:{ fontFamily: 'Inter_600SemiBold', fontSize: rs(12), color: Colors.secondary },
  optionalLabel:     { fontFamily: 'Inter_400Regular', color: Colors.textLight, fontSize: rs(13), fontWeight: '400' },
  requiredAsterisk:  { fontFamily: 'Inter_700Bold', color: Colors.error, fontSize: rs(15) },
  requiredHint:      { fontFamily: 'Inter_400Regular', fontSize: rs(12), color: Colors.error, marginTop: -8, marginBottom: 10, lineHeight: 17 },
  priceInputRow:     { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 8, overflow: 'hidden' },
  priceCurrencyWrap: { paddingHorizontal: 12, paddingVertical: 13, borderRightWidth: 1, borderRightColor: Colors.border, backgroundColor: Colors.background },
  priceInput:        { flex: 1, fontFamily: 'Inter_500Medium', fontSize: rs(15), color: Colors.primary, paddingHorizontal: 14, paddingVertical: 13 },
  priceHint:         { fontFamily: 'Inter_400Regular', fontSize: rs(12), color: Colors.textLight, marginBottom: 24, lineHeight: 17 },
});
