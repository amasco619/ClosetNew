import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  Keyboard,
  LayoutAnimation,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInstance,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated, { SlideInDown, SlideOutDown, useReducedMotion } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Colors from '@/constants/colors';
import { UI_TOKENS } from '@/constants/uiTokens';
import {
  CHECK_LOOK_DAILY_LIMIT_MESSAGE,
  CHECK_LOOK_FREE_VERDICTS_PER_DAY,
  CHECK_LOOK_PREMIUM_VERDICTS_PER_DAY,
} from '@/constants/checkLookConfig';
import { AppButton } from '@/components/AppButton';
import CheckLookFeedback from '@/components/CheckLookFeedback';
import { CoOrdLinkControls } from '@/components/CoOrdLinkControls';
import { GarmentTile } from '@/components/GarmentTile';
import {
  OutfitBoard,
  OutfitPicker,
  MAX_JEWELLERY_PIECES,
  OUTFIT_BOARD_SLOTS,
  type OutfitBoardSelection,
  type OutfitBoardSlotKey,
} from '@/components/OutfitBoard';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { PrintColourChips } from '@/components/PrintColourChips';
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import type {
  Constraints, GarmentGroup, OccasionTag, WardrobeItem,
} from '@/constants/types';
import { wardrobeItemNameInSentence, wardrobeItemNameLabel } from '@/lib/displayLabels';
import { isHeadwearSubtype } from '@/lib/lookCardPresentation';
import { lookHeadingFontFamily } from '@/lib/lookHeadingTypography';
import { CHECK_MY_LOOK_GATE_COPY } from '@/lib/checkMyLookGate';
import type { CheckLookDisplayResult, JudgeMissingFact } from '@/lib/checkLookClient';
import { CHECK_LOOK_NOT_JUDGED_COPY } from '@/lib/checkLook';
import {
  type CheckLookAnnouncedColours,
  type CheckLookBrief,
  type CheckLookBriefContext,
  type CheckLookDenomination,
  type CheckLookDressCode,
  type CheckLookGarmentFacts,
  type CheckLookRequest,
  type CheckLookRole,
  type CheckLookSetChoice,
  type CheckLookTimeOfDay,
  type CheckLookVenue,
  isSheerFabric,
} from '@/lib/checkLookGuard';

export type { CheckLookResult } from '@/lib/checkLook';
export type { CheckLookSelection } from '@/lib/checkLook';
export type { CheckLookRequest } from '@/lib/checkLookGuard';

export interface CheckMyLookSheetProps {
  visible: boolean;
  items: WardrobeItem[];
  isPremium: boolean;
  freeRemaining: number;
  allowanceLoading: boolean;
  membershipLoading: boolean;
  membershipUnavailable: boolean;
  groups: readonly GarmentGroup[];
  constraints?: Partial<Constraints>;
  weatherTemperatureC?: number | null;
  checking: boolean;
  result: CheckLookDisplayResult | null;
  error?: string | null;
  onOpen(): void;
  onClose(): void;
  onCheck(request: CheckLookRequest): void | Promise<void>;
  onSavePrintColours(itemId: string, colours: string[]): Promise<void>;
  onRetryMembership(): void;
  onUpgrade(): void;
  onClearResult(): void;
  coOrdOwnerId?: string;
  onLinkCoOrd?(top: WardrobeItem, bottom: WardrobeItem): Promise<void>;
  requiresAccount?: boolean;
}

type SlotKey = OutfitBoardSlotKey;
type LocalSelection = OutfitBoardSelection;

const OCCASIONS: {
  value: OccasionTag;
  context: CheckLookBriefContext;
  label: string;
}[] = [
  { value: 'work', context: 'work', label: 'Work' },
  { value: 'date-casual', context: 'date', label: 'Date · daytime' },
  { value: 'date-dressy', context: 'date', label: 'Date · evening' },
  { value: 'casual', context: 'casual', label: 'Casual' },
  { value: 'event', context: 'event', label: 'Event' },
  { value: 'interview', context: 'interview', label: 'Interview' },
  { value: 'wedding', context: 'wedding', label: 'Wedding' },
  { value: 'event', context: 'church', label: 'Church' },
  { value: 'event', context: 'funeral', label: 'Funeral or burial' },
  { value: 'wedding', context: 'traditional-wedding', label: 'Traditional wedding' },
  { value: 'traditional-event', context: 'owambe', label: 'Owambe' },
  { value: 'traditional-event', context: 'naming-ceremony', label: 'Naming ceremony' },
  { value: 'traditional-event', context: 'traditional-event', label: 'Traditional event' },
  { value: 'travel', context: 'travel', label: 'Travel' },
  { value: 'brunch', context: 'casual', label: 'Brunch' },
  { value: 'active', context: 'casual', label: 'Active' },
  { value: 'resort', context: 'casual', label: 'Resort' },
  { value: 'night-out', context: 'event', label: 'Night out' },
];
type OccasionOption = (typeof OCCASIONS)[number] | {
  value?: OccasionTag;
  context: 'date';
  label: 'Date';
};
const PRIMARY_OCCASIONS: OccasionOption[] = [
  { value: 'work', context: 'work', label: 'Work' },
  { value: 'interview', context: 'interview', label: 'Interview' },
  { context: 'date', label: 'Date' },
  { value: 'casual', context: 'casual', label: 'Casual' },
  { value: 'wedding', context: 'wedding', label: 'Wedding' },
  { value: 'event', context: 'church', label: 'Church' },
  { value: 'traditional-event', context: 'owambe', label: 'Owambe' },
  { value: 'event', context: 'event', label: 'Event' },
];
const PRIMARY_OCCASION_LABELS = new Set(PRIMARY_OCCASIONS.map(option => option.label));
const MORE_OCCASIONS = OCCASIONS.filter(option =>
  option.label !== 'Date · daytime' && option.label !== 'Date · evening' &&
  !PRIMARY_OCCASION_LABELS.has(option.label),
);

const FUNERAL_COLOURS = [
  'black', 'white', 'grey', 'cream', 'beige', 'camel', 'brown', 'red', 'burgundy',
  'coral', 'orange', 'yellow', 'olive', 'green', 'blue', 'navy', 'lavender', 'pink',
];
const DENOMINATION_OPTIONS: { value: CheckLookDenomination; label: string }[] = [
  { value: 'catholic', label: 'Catholic' },
  { value: 'anglican', label: 'Anglican' },
  { value: 'pentecostal', label: 'Pentecostal' },
  { value: 'other', label: 'Other' },
  { value: 'not-sure', label: 'Not sure' },
];
const ROLE_OPTIONS: { value: CheckLookRole; label: string }[] = [
  { value: 'guest', label: 'Guest' },
  { value: 'family', label: 'Family' },
  { value: 'host', label: 'Host' },
  { value: 'bridal-party', label: 'Bridal party' },
  { value: 'not-sure', label: 'Not sure' },
];
const TIME_OF_DAY_OPTIONS: { value: CheckLookTimeOfDay; label: string }[] = [
  { value: 'daytime', label: 'Daytime' },
  { value: 'evening', label: 'Evening' },
  { value: 'not-sure', label: 'Not sure' },
];
const HEM_OPTIONS = [
  { id: 'above-knee', label: 'Above the knee', value: 'above-knee' },
  { id: 'at-knee', label: 'At the knee', value: 'at-or-below-knee' },
  { id: 'below-knee', label: 'Below the knee', value: 'at-or-below-knee' },
  { id: 'floor-length', label: 'Floor length', value: 'at-or-below-knee' },
  { id: 'not-sure', label: 'Not sure', value: 'not-sure' },
] as const;
const BACK_STRAP_OPTIONS = [
  { id: 'covered', label: 'Covered', value: 'covered' },
  { id: 'covered-layer', label: 'Backless or strapless, cover worn', value: 'covered-layer' },
  { id: 'no-cover', label: 'Backless or strapless, no cover', value: 'no-cover' },
  { id: 'not-sure', label: 'Not sure', value: 'not-sure' },
] as const;
const SLEEVE_LINING_OPTIONS = [
  { id: 'lined', label: 'Lined', value: 'lined' },
  { id: 'sheer', label: 'Sheer, no lining', value: 'sheer' },
  { id: 'not-sure', label: 'Not sure', value: 'not-sure' },
] as const;
const SLEEVE_LENGTH_OPTIONS = [
  { id: 'sleeveless', label: 'Sleeveless', value: 'sleeveless' },
  { id: 'short', label: 'Short', value: 'short' },
  { id: 'three-quarter', label: 'Three-quarter', value: 'three-quarter' },
  { id: 'long', label: 'Long', value: 'long' },
  { id: 'not-sure', label: 'Not sure', value: 'not-sure' },
] as const;
type ChurchFact = 'hemPosition' | 'backAndStraps' | 'sleeveLining' | 'sleeveLength';
type ChurchFactAnswers = Partial<Record<ChurchFact, string>>;
type ChurchQuestion = { item: WardrobeItem; fact: ChurchFact };
const TIME_OF_DAY_CONTEXTS = new Set<CheckLookBriefContext>([
  'wedding', 'traditional-wedding', 'owambe', 'naming-ceremony', 'funeral', 'event', 'date',
]);
const SKIRT_SUBTYPES = new Set([
  'mini-skirt', 'midi-skirt', 'maxi-skirt', 'pencil-skirt', 'wrapper', 'iro', 'double-wrapper', 'shorts',
]);
const VENUE_OPTIONS: { value: CheckLookVenue; label: string }[] = [
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'upscale-restaurant', label: 'Upmarket restaurant' },
  { value: 'workplace', label: 'Workplace' },
  { value: 'place-of-worship', label: 'Place of worship' },
  { value: 'outdoors', label: 'Outdoors' },
  { value: 'home', label: 'At home' },
  { value: 'other', label: 'Other' },
  { value: 'not-sure', label: 'Not sure' },
];
const DRESS_CODE_OPTIONS: { value: CheckLookDressCode; label: string }[] = [
  { value: 'casual', label: 'Casual' },
  { value: 'smart-casual', label: 'Smart casual' },
  { value: 'business', label: 'Business' },
  { value: 'conservative', label: 'Conservative' },
  { value: 'formal', label: 'Formal' },
  { value: 'black-tie', label: 'Black tie' },
  { value: 'traditional', label: 'Traditional' },
  { value: 'other', label: 'Other' },
  { value: 'not-sure', label: 'Not sure' },
];
const CHECK_LOOK_COVERING_SUBTYPES = new Set([
  'gyale', 'kallabi', 'mayafi', 'hijab', 'scarf', 'head-scarf', 'headscarf',
  'headwrap', 'head-tie', 'turban', 'ichafu',
]);

const EMPTY_SELECTION: LocalSelection = {
  dress: null,
  top: null,
  bottom: null,
  shoes: null,
  layer: null,
  bag: null,
  jewellery: [],
  headwear: null,
};

export const VERDICT_EYEBROW = "THE ATELIER'S VERDICT";

const VERDICT_PRESENTATION = {
  Works: { icon: 'checkmark-circle-outline', color: UI_TOKENS.color.verdictWorks },
  Almost: { icon: 'contrast-outline', color: UI_TOKENS.color.bronze },
  Rethink: { icon: 'refresh-circle-outline', color: UI_TOKENS.color.bordeaux },
  Ask: { icon: 'help-circle-outline', color: UI_TOKENS.color.navy },
  'Not judged': { icon: 'remove-circle-outline', color: UI_TOKENS.color.muted },
  "Can't judge": { icon: 'remove-circle-outline', color: UI_TOKENS.color.muted },
} as const;

const CHECK_LOOK_PREVIEW_ENABLED = false;
type PreviewPlan = 'free' | 'premium';
type PreviewResultChoice =
  | 'works' | 'almost' | 'rethink' | 'ask' | 'cant-judge'
  | 'first-look' | 'locked'
  | 'not-judged' | 'local-free' | 'local-premium' | 'daily-limit'
  | 'request-error' | 'long-reason' | 'feedback';

function createCheckLookPreviewTools() {
  if (typeof __DEV__ === 'undefined' || !__DEV__ || !CHECK_LOOK_PREVIEW_ENABLED) return null;

  const resultChoices: { value: PreviewResultChoice; label: string }[] = [
    { value: 'works', label: 'Works' }, { value: 'almost', label: 'Almost' },
    { value: 'rethink', label: 'Rethink' }, { value: 'ask', label: 'Ask' },
    { value: 'first-look', label: 'First look' }, { value: 'locked', label: 'Locked' },
    { value: 'cant-judge', label: "Can't judge" }, { value: 'not-judged', label: 'Not judged' },
    { value: 'local-free', label: 'Local Free' }, { value: 'local-premium', label: 'Local Premium' },
    { value: 'daily-limit', label: 'Daily limit' }, { value: 'request-error', label: 'Request error' },
    { value: 'long-reason', label: 'Long reason' }, { value: 'feedback', label: 'Feedback' },
  ];
  const top: WardrobeItem = {
    id: 'check-look-preview-top', photoUri: '', category: 'top',
    subType: 'preview mock blouse', colorFamily: 'ivory', pattern: 'floral',
    fabric: 'cotton', sleeveLength: 'long', occasionTags: [], seasonTags: [], createdAt: '',
  };
  const longTop: WardrobeItem = {
    ...top, id: 'check-look-preview-long-top',
    subType: 'preview mock blouse with an intentionally very long garment name for wrapping and scroll testing',
  };
  const bottom: WardrobeItem = {
    id: 'check-look-preview-bottom', photoUri: '', category: 'bottom',
    subType: 'preview mock trousers', colorFamily: 'navy', fabric: 'cotton',
    pattern: 'solid', occasionTags: [], seasonTags: [], createdAt: '',
  };
  const replacement: WardrobeItem = {
    ...top, id: 'check-look-preview-replacement', subType: 'preview mock shirt', pattern: 'solid',
  };
  const items = [top, longTop, bottom, replacement];
  const reason =
    'The proportions feel balanced, and the softer neutral palette keeps the combination polished without looking overworked.';
  const longReason =
    'The overall combination has a thoughtful foundation, with a clear relationship between the shape of the upper piece and the line of the lower piece. The colours sit comfortably together, and the texture adds interest without competing for attention. For a more finished result, consider how the hem, footwear and setting will work together once everything is worn. A small adjustment to one supporting detail could make the outfit feel more intentional while keeping its relaxed character. The look remains wearable and recognisably yours.';

  function swapPair(wardrobe: readonly WardrobeItem[], selected: LocalSelection) {
    for (const slot of OUTFIT_BOARD_SLOTS) {
      const original = wardrobe.find(item => item.id === selected[slot.key]);
      const next = original && wardrobe.find(item =>
        item.category === original.category && item.id !== original.id &&
        !item.id.startsWith('check-look-preview-'),
      );
      if (original && !original.id.startsWith('check-look-preview-') && next) {
        return { original, replacement: next };
      }
    }
    const realItems = wardrobe.filter(item => !item.id.startsWith('check-look-preview-'));
    for (const slot of OUTFIT_BOARD_SLOTS) {
      const pair = realItems.filter(item => item.category === slot.category).slice(0, 2);
      if (pair.length === 2) return { original: pair[0], replacement: pair[1] };
    }
    return { original: selected.top === longTop.id ? longTop : top, replacement };
  }

  function makeResult(
    choice: PreviewResultChoice,
    plan: PreviewPlan,
    wardrobe: readonly WardrobeItem[],
    selected: LocalSelection,
  ): CheckLookDisplayResult | null {
    if (choice === 'daily-limit' || choice === 'request-error') return null;
    if (choice === 'not-judged') {
      return { tier: plan, verdict: 'Not judged', message: CHECK_LOOK_NOT_JUDGED_COPY };
    }
    if (choice === 'local-free') return { tier: 'free', verdict: 'Almost' };
    const pair = swapPair(wardrobe, selected);
    const swapSuggestion = choice === 'almost' || choice === 'rethink' || choice === 'long-reason'
      ? { replacesId: pair.original.id, replacementId: pair.replacement.id }
      : null;
    const why = choice === 'long-reason' ? longReason : reason;
    if (choice === 'first-look') {
      return plan === 'free'
        ? { source: 'judge', tier: 'free', verdict: 'Works', reason: why, reasonAccess: 'first-look' }
        : { source: 'judge', tier: 'premium', verdict: 'Works', reason: why, swapSuggestion: null };
    }
    if (choice === 'locked') {
      return plan === 'free'
        ? { source: 'judge', tier: 'free', verdict: 'Works', reasonAccess: 'locked' }
        : { source: 'judge', tier: 'premium', verdict: 'Works', reason: why, swapSuggestion: null };
    }
    if (choice === 'local-premium') {
      return {
        tier: 'premium', verdict: 'Almost',
        working: ['The ivory top brightens the combination.', 'The two-piece base feels balanced.'],
        clashes: ['The floral detail may draw focus from the occasion.'],
        swaps: [{ replacesId: pair.original.id, replacement: pair.replacement }],
        notes: ['Try a quieter shoe if you want a more understated finish.'],
      };
    }
    if (choice === 'ask' && plan === 'premium') {
      return {
        source: 'judge', tier: 'premium', verdict: 'Ask',
        question: 'Which colours are visible in this print?', missingFact: 'print_colours',
      };
    }
    if (choice === 'cant-judge' || choice === 'ask') {
      return plan === 'premium'
        ? { source: 'judge', tier: 'premium', verdict: "Can't judge", reason: 'There is not enough information to assess this combination.' }
        : { source: 'judge', tier: 'free', verdict: "Can't judge" };
    }
    if (choice === 'feedback') {
      return plan === 'premium'
        ? {
          source: 'judge', tier: 'premium', verdict: 'Almost', reason: why,
          swapSuggestion, feedbackRequestId: 'preview-feedback-request',
        }
        : { tier: 'free', verdict: 'Almost' };
    }
    const verdict = choice === 'rethink' ? 'Rethink' : choice === 'works' ? 'Works' : 'Almost';
    if (plan === 'free') return { tier: 'free', verdict };
    return { source: 'judge', tier: 'premium', verdict, reason: why, swapSuggestion };
  }

  return { resultChoices, top, longTop, bottom, items, makeResult };
}

const CHECK_LOOK_PREVIEW_TOOLS = createCheckLookPreviewTools();

function itemName(item: WardrobeItem): string {
  return wardrobeItemNameLabel(item.colorFamily, item.subType);
}

function isHeadwear(item: WardrobeItem): boolean {
  const subtype = item.subType.trim().toLowerCase().replace(/[\s_]+/g, '-');
  return isHeadwearSubtype(item.subType) || CHECK_LOOK_COVERING_SUBTYPES.has(subtype);
}

function selectionIdsForSlot(selection: LocalSelection, slot: SlotKey): string[] {
  const value = selection[slot];
  return Array.isArray(value) ? value : value ? [value] : [];
}

function selectionItemIds(selection: LocalSelection): string[] {
  return OUTFIT_BOARD_SLOTS.flatMap(slot => selectionIdsForSlot(selection, slot.key));
}

function removeSelectionItem(selection: LocalSelection, itemId: string): LocalSelection {
  return {
    ...selection,
    dress: selection.dress === itemId ? null : selection.dress,
    top: selection.top === itemId ? null : selection.top,
    bottom: selection.bottom === itemId ? null : selection.bottom,
    shoes: selection.shoes === itemId ? null : selection.shoes,
    layer: selection.layer === itemId ? null : selection.layer,
    bag: selection.bag === itemId ? null : selection.bag,
    jewellery: selection.jewellery.filter(id => id !== itemId),
    headwear: selection.headwear === itemId ? null : selection.headwear,
  };
}

function ModalSafeAreaInsetReporter({
  onTopInset,
  onBottomInset,
}: {
  onTopInset(inset: number): void;
  onBottomInset(inset: number): void;
}) {
  const { top, bottom } = useSafeAreaInsets();
  useEffect(() => {
    onTopInset(top);
    onBottomInset(bottom);
  }, [top, bottom, onTopInset, onBottomInset]);
  return null;
}

export function CheckMyLookSheet(props: CheckMyLookSheetProps) {
  const reduceMotion = useReducedMotion();
  const [modalTopInset, setModalTopInset] = useState(0);
  const [modalBottomInset, setModalBottomInset] = useState(0);
  const [editingResult, setEditingResult] = useState<CheckLookDisplayResult | null>(null);
  const [previewPlan, setPreviewPlan] = useState<PreviewPlan>('free');
  const [previewChoice, setPreviewChoice] = useState<PreviewResultChoice | null>(null);
  const [previewSelection, setPreviewSelection] = useState<LocalSelection | null>(null);
  const [previewEditing, setPreviewEditing] = useState(false);
  const previewEnabled = typeof __DEV__ !== 'undefined' && __DEV__ && CHECK_LOOK_PREVIEW_ENABLED;
  const verdictHeaderRef = useRef<TextInstance>(null);
  const verdictScrollRef = useRef<ScrollViewInstance>(null);
  const checkLookScrollRef = useRef<KeyboardAwareScrollViewRef>(null);
  const lastScrolledChurchQuestionRef = useRef<string | null>(null);
  const churchQuestionLayoutRef = useRef<{ key: string; y: number } | null>(null);
  const [selection, setSelection] = useState<LocalSelection>(EMPTY_SELECTION);
  const [occasion, setOccasion] = useState<OccasionTag>('casual');
  const [briefContext, setBriefContext] = useState<CheckLookBriefContext>('casual');
  const [occasionChosen, setOccasionChosen] = useState(false);
  const [activeOccasionLabel, setActiveOccasionLabel] = useState<string | null>(null);
  const [dateChoice, setDateChoice] = useState<'date-casual' | 'date-dressy' | null>(null);
  const [moreOccasionsOpen, setMoreOccasionsOpen] = useState(false);
  const [denomination, setDenomination] = useState<CheckLookDenomination>();
  const [announcedColours, setAnnouncedColours] = useState<CheckLookAnnouncedColours>();
  const [funeralGroupId, setFuneralGroupId] = useState<CheckLookSetChoice>();
  const [role, setRole] = useState<CheckLookRole>();
  const [timeOfDay, setTimeOfDay] = useState<CheckLookTimeOfDay>();
  const [asoEbiGroupId, setAsoEbiGroupId] = useState<CheckLookSetChoice>();
  const [venue, setVenue] = useState<CheckLookVenue>();
  const [dressCode, setDressCode] = useState<CheckLookDressCode>();
  const [expandedBriefField, setExpandedBriefField] = useState<string | null>(null);
  const [temperatureOverride, setTemperatureOverride] = useState<string | null>(null);
  const [activeSlot, setActiveSlot] = useState<SlotKey | null>(null);
  const [churchFactAnswers, setChurchFactAnswers] = useState<Record<string, ChurchFactAnswers>>({});
  const [printColourAnswers, setPrintColourAnswers] = useState<Record<string, { values: string[]; answered: boolean }>>({});
  const [savingPrintColours, setSavingPrintColours] = useState(false);
  const [printColourSaveError, setPrintColourSaveError] = useState(false);
  const [lastRequest, setLastRequest] = useState<CheckLookRequest | null>(null);
  const [linkingCoOrd, setLinkingCoOrd] = useState(false);
  const [detailsExpanded, setDetailsExpanded] = useState(false);

  const selectedIds = useMemo(
    () => [...new Set(selectionItemIds(selection))]
      .filter(id => props.items.some(item => item.id === id)),
    [selection, props.items],
  );
  const selectedItems = useMemo(
    () => selectedIds.map(id => props.items.find(item => item.id === id)).filter((item): item is WardrobeItem => Boolean(item)),
    [selectedIds, props.items],
  );
  const previewActive = previewEnabled && previewChoice !== null;
  const previewItems = previewActive
    ? [
      ...props.items,
      ...(CHECK_LOOK_PREVIEW_TOOLS?.items ?? [])
        .filter(item => !props.items.some(existing => existing.id === item.id)),
    ]
    : props.items;
  const previewHasSelection = selectedIds.length > 0;
  const fallbackPreviewSelection: LocalSelection = {
    ...EMPTY_SELECTION,
    top: previewChoice === 'long-reason'
      ? CHECK_LOOK_PREVIEW_TOOLS?.longTop.id ?? null
      : CHECK_LOOK_PREVIEW_TOOLS?.top.id ?? null,
    bottom: CHECK_LOOK_PREVIEW_TOOLS?.bottom.id ?? null,
  };
  const displaySelection = previewActive
    ? previewSelection ?? (previewHasSelection ? selection : fallbackPreviewSelection)
    : selection;
  const displaySelectedItems = previewActive
    ? [...new Set(selectionItemIds(displaySelection))]
      .map(id => previewItems.find(item => item.id === id))
      .filter((item): item is WardrobeItem => Boolean(item))
    : selectedItems;
  const previewResult = previewActive && previewChoice
    ? CHECK_LOOK_PREVIEW_TOOLS?.makeResult(previewChoice, previewPlan, previewItems, displaySelection) ?? null
    : null;
  const displayResult = previewActive ? previewResult : props.result;
  const displayIsPremium = previewActive
    ? previewChoice === 'local-premium' || (previewChoice !== 'local-free' && previewPlan === 'premium')
    : props.isPremium;
  const clearRealResult = () => {
    if (!previewEnabled) props.onClearResult();
  };
  const churchQuestions = useMemo<ChurchQuestion[]>(() => {
    if (!occasionChosen || (briefContext !== 'church' && venue !== 'place-of-worship')) return [];
    return selectedItems.flatMap(item => {
      const answered = churchFactAnswers[item.id] ?? {};
      const questions: ChurchQuestion[] = [];
      const subtype = item.subType.trim().toLowerCase().replace(/[\s_]+/g, '-');
      const isSkirt = item.category === 'bottom' && SKIRT_SUBTYPES.has(subtype);
      if ((item.category === 'dress' || isSkirt) && answered.hemPosition === undefined) {
        questions.push({ item, fact: 'hemPosition' });
      }
      if ((item.category === 'top' || item.category === 'dress') &&
          answered.backAndStraps === undefined) {
        questions.push({ item, fact: 'backAndStraps' });
      }
      if ((item.category === 'top' || item.category === 'dress') &&
          item.sleeveLength !== 'sleeveless' && isSheerFabric(item.fabric) &&
          answered.sleeveLining === undefined) {
        questions.push({ item, fact: 'sleeveLining' });
      }
      return questions;
    });
  }, [occasionChosen, briefContext, venue, selectedItems, churchFactAnswers]);
  const churchQuestionKey = churchQuestions[0]
    ? `${churchQuestions[0].item.id}-${churchQuestions[0].fact}`
    : null;
  const selectedCategories = new Set(selectedItems.map(item => item.category));
  const hasBaseLook = selectedCategories.has('dress') ||
    (selectedCategories.has('top') && selectedCategories.has('bottom'));
  const temperatureText = temperatureOverride ??
    (props.weatherTemperatureC == null ? '' : String(props.weatherTemperatureC));
  const parsedTemperature = temperatureText.trim() === '' ? undefined : Number(temperatureText);
  const validTemperature = parsedTemperature === undefined || Number.isFinite(parsedTemperature);
  const requiredBriefChosen = occasionChosen && (briefContext === 'date' ? dateChoice !== null
    : briefContext === 'church' ? denomination !== undefined
    : briefContext === 'funeral' ? announcedColours !== undefined &&
      (announcedColours.kind !== 'colours' || announcedColours.values.length > 0) && funeralGroupId !== undefined
    : ['traditional-wedding', 'owambe', 'naming-ceremony'].includes(briefContext)
      ? role !== undefined && asoEbiGroupId !== undefined : true);
  const premiumLimitMessage =
    `Your Premium plan includes ${CHECK_LOOK_PREMIUM_VERDICTS_PER_DAY} look checks a day. Please try again tomorrow.`;
  const quotaError = props.isPremium
    ? props.error === premiumLimitMessage
    : props.error === CHECK_LOOK_DAILY_LIMIT_MESSAGE;
  const displayQuotaError = previewActive ? false : quotaError;
  const dailyLimitReached = props.isPremium
    ? quotaError
    : props.freeRemaining <= 0 || quotaError;
  const displayError = previewActive && previewChoice === 'request-error'
    ? 'Your look could not be checked just now. Please try again.'
    : props.error;
  const resultAllowed = !!props.result && (props.result.tier === 'free' || props.isPremium);
  const showingVerdictView = previewActive
    ? !!previewResult && !previewEditing
    : resultAllowed && props.result !== editingResult;
  const previewDailyLimitReached = previewActive && previewChoice === 'daily-limit';
  const displayDailyLimitReached = previewActive ? previewDailyLimitReached : dailyLimitReached;
  const detailsSummary = [
    venue && VENUE_OPTIONS.find(option => option.value === venue)?.label,
    dressCode && DRESS_CODE_OPTIONS.find(option => option.value === dressCode)?.label,
    temperatureText.trim() && `${temperatureText.trim()} C`,
  ].filter((value): value is string => Boolean(value)).join(' · ');
  const pinnedOccasion = MORE_OCCASIONS.find(option => option.label === activeOccasionLabel);
  const visibleOccasions = pinnedOccasion
    ? [...PRIMARY_OCCASIONS, pinnedOccasion]
    : PRIMARY_OCCASIONS;

  useEffect(() => {
    if (!showingVerdictView) return;
    const node = findNodeHandle(verdictHeaderRef.current);
    if (node != null) AccessibilityInfo.setAccessibilityFocus(node);
  }, [showingVerdictView, props.result]);

  useEffect(() => {
    if (!showingVerdictView) return;
    const frame = requestAnimationFrame(() => {
      verdictScrollRef.current?.scrollTo({ y: 0, animated: false });
      verdictScrollRef.current?.flashScrollIndicators();
    });
    return () => cancelAnimationFrame(frame);
  }, [showingVerdictView, props.result]);

  useEffect(() => {
    if (churchQuestionKey && !showingVerdictView) return;
    lastScrolledChurchQuestionRef.current = null;
    churchQuestionLayoutRef.current = null;
  }, [churchQuestionKey, showingVerdictView]);

  const scrollChurchQuestionIntoView = (key: string, y: number) => {
    churchQuestionLayoutRef.current = { key, y };
    if (showingVerdictView || lastScrolledChurchQuestionRef.current === key) return;
    lastScrolledChurchQuestionRef.current = key;
    requestAnimationFrame(() => {
      const layout = churchQuestionLayoutRef.current;
      if (layout?.key !== key || showingVerdictView) return;
      checkLookScrollRef.current?.scrollTo({
        y: Math.max(0, layout.y - 16),
        animated: !reduceMotion,
      });
    });
  };

  const occasionLine = () => {
    if (previewActive && !previewHasSelection && !previewSelection) return 'Work · preview mock';
    const brief = lastRequest?.brief;
    const context = brief?.context ?? briefContext;
    if (previewActive && !occasionChosen) return 'Work';
    const line = context === 'date'
      ? lastRequest?.selection.occasion === 'date-dressy' ? 'Date · evening' : 'Date · daytime'
      : ({
        work: 'Work',
        interview: 'Interview',
        date: 'Date',
        casual: 'Casual',
        travel: 'Travel',
        event: 'Event',
        wedding: 'Wedding',
        church: 'Church',
        funeral: 'Funeral',
        'traditional-wedding': 'Traditional wedding',
        owambe: 'Owambe',
        'naming-ceremony': 'Naming ceremony',
        'traditional-event': 'Traditional event',
      } satisfies Record<CheckLookBriefContext, string>)[context];
    const dressCodeLabel = brief?.dressCode
      ? DRESS_CODE_OPTIONS.find(option => option.value === brief.dressCode)?.label
      : undefined;
    return [line, dressCodeLabel].filter(Boolean).join(' · ');
  };

  const markedSets = useMemo(
    () => props.groups.filter(group =>
      group.relationshipType === 'coordinated_set' &&
      group.confirmationStatus === 'user_confirmed' &&
      group.members.length > 0,
    ),
    [props.groups],
  );
  const setOptions = [
    { value: 'none', label: 'None assigned' },
    { value: 'not-sure', label: 'Not sure' },
    ...markedSets.map(group => ({
      value: group.id,
      label: group.members
        .map(member => props.items.find(item => item.id === member.garmentId))
        .filter((item): item is WardrobeItem => Boolean(item))
        .map(itemName)
        .join(' + ') || 'Confirmed set',
    })),
  ];

  const changeSelection = (next: LocalSelection) => {
    setSelection(next);
    setLastRequest(null);
    setPrintColourAnswers({});
    clearRealResult();
  };

  const candidatesFor = (slot: SlotKey, items: readonly WardrobeItem[] = props.items) => items.filter(item => {
    if (slot === 'headwear') return item.category === 'jewelry' && isHeadwear(item);
    if (slot === 'jewellery') return item.category === 'jewelry' && !isHeadwear(item);
    return item.category === OUTFIT_BOARD_SLOTS.find(config => config.key === slot)?.category;
  });
  const judgeSwap = (() => {
    const result = displayResult;
    if (!result || !('source' in result) || !('swapSuggestion' in result) || !result.swapSuggestion ||
        !['Works', 'Almost', 'Rethink'].includes(result.verdict)) return null;
    const items = previewActive ? previewItems : props.items;
    const boardSelection = previewActive ? displaySelection : selection;
    const original = items.find(item => item.id === result.swapSuggestion!.replacesId);
    const replacement = items.find(item => item.id === result.swapSuggestion!.replacementId);
    const slot = original && OUTFIT_BOARD_SLOTS.find(config =>
      selectionIdsForSlot(boardSelection, config.key).includes(original.id));
    const previewSlot = previewActive && original
      ? OUTFIT_BOARD_SLOTS.find(config => config.category === original.category)
      : undefined;
    const resolvedSlot = slot ?? previewSlot;
    if (!original || !replacement || !resolvedSlot ||
        !candidatesFor(resolvedSlot.key, items).some(item => item.id === replacement.id)) return null;
    return { original, replacement, slot: resolvedSlot.key };
  })();
  const activePickerSlot = activeSlot
    ? OUTFIT_BOARD_SLOTS.find(slot => slot.key === activeSlot)
    : undefined;

  const toggleItem = (slot: SlotKey, item: WardrobeItem) => {
    const source = previewActive ? displaySelection : selection;
    const wasSelected = selectionIdsForSlot(source, slot).includes(item.id);
    if (slot === 'jewellery' && !wasSelected &&
        source.jewellery.length >= MAX_JEWELLERY_PIECES) return;
    const next = removeSelectionItem(source, item.id);
    if (!wasSelected) {
      if (slot === 'jewellery') {
        next.jewellery = [...next.jewellery, item.id].sort();
      } else {
        next[slot] = item.id;
        if (slot === 'dress') {
          next.top = null;
          next.bottom = null;
        }
        if (slot === 'top' || slot === 'bottom') next.dress = null;
      }
    }
    if (previewActive) {
      setPreviewSelection(next);
      return;
    }
    changeSelection(next);
    const retainedIds = new Set(selectionItemIds(next));
    setChurchFactAnswers(current => Object.fromEntries(
      Object.entries(current).filter(([id]) => retainedIds.has(id)),
    ));
  };

  const handleOccasion = (option: OccasionOption) => {
    if (option.value) setOccasion(option.value);
    setBriefContext(option.context);
    setOccasionChosen(true);
    setActiveOccasionLabel(option.label);
    setDateChoice(null);
    setDenomination(undefined);
    setAnnouncedColours(undefined);
    setFuneralGroupId(undefined);
    setRole(undefined);
    setTimeOfDay(undefined);
    setAsoEbiGroupId(undefined);
    setVenue(undefined);
    setDressCode(undefined);
    setExpandedBriefField(null);
    setChurchFactAnswers({});
    setPrintColourAnswers({});
    setLastRequest(null);
    clearRealResult();
  };

  const handleClose = () => {
    setPreviewChoice(null);
    setPreviewSelection(null);
    setPreviewEditing(false);
    if (previewEnabled) setEditingResult(null);
    setActiveSlot(null);
    setOccasion('casual');
    setBriefContext('casual');
    setOccasionChosen(false);
    setActiveOccasionLabel(null);
    setDateChoice(null);
    setMoreOccasionsOpen(false);
    setDetailsExpanded(false);
    setDenomination(undefined);
    setAnnouncedColours(undefined);
    setFuneralGroupId(undefined);
    setRole(undefined);
    setTimeOfDay(undefined);
    setAsoEbiGroupId(undefined);
    setVenue(undefined);
    setDressCode(undefined);
    setExpandedBriefField(null);
    setChurchFactAnswers({});
    setPrintColourAnswers({});
    setLastRequest(null);
    props.onClose();
  };

  const handleCheckAnotherLook = () => {
    if (previewActive) {
      setPreviewChoice(null);
      setPreviewSelection(null);
      setPreviewEditing(false);
      setEditingResult(props.result);
      return;
    }
    setSelection(EMPTY_SELECTION);
    setOccasion('casual');
    setBriefContext('casual');
    setOccasionChosen(false);
    setActiveOccasionLabel(null);
    setDateChoice(null);
    setMoreOccasionsOpen(false);
    setDenomination(undefined);
    setAnnouncedColours(undefined);
    setFuneralGroupId(undefined);
    setRole(undefined);
    setTimeOfDay(undefined);
    setAsoEbiGroupId(undefined);
    setVenue(undefined);
    setDressCode(undefined);
    setExpandedBriefField(null);
    setTemperatureOverride(null);
    setActiveSlot(null);
    setChurchFactAnswers({});
    setPrintColourAnswers({});
    setPrintColourSaveError(false);
    setLastRequest(null);
    setDetailsExpanded(false);
    setEditingResult(props.result);
    clearRealResult();
  };

  const trySuggestedSwap = () => {
    if (!judgeSwap || !displayResult) return;
    if (previewActive) {
      const next = { ...displaySelection, [judgeSwap.slot]: judgeSwap.replacement.id };
      if (judgeSwap.slot === 'dress') {
        next.top = null;
        next.bottom = null;
      }
      if (judgeSwap.slot === 'top' || judgeSwap.slot === 'bottom') next.dress = null;
      setPreviewSelection(next);
      setPreviewEditing(true);
      return;
    }
    setEditingResult(displayResult);
    toggleItem(judgeSwap.slot, judgeSwap.replacement);
  };

  const editDisplayedLook = () => {
    if (previewActive) {
      setPreviewEditing(true);
      return;
    }
    if (props.result) setEditingResult(props.result);
  };

  const chooseDateTime = (value: 'date-casual' | 'date-dressy') => {
    setDateChoice(value);
    setOccasion(value);
    setTimeOfDay(value === 'date-casual' ? 'daytime' : 'evening');
    setLastRequest(null);
    clearRealResult();
  };

  const toggleDetails = () => {
    if (!reduceMotion) {
      LayoutAnimation.configureNext({
        duration: 200,
        create: { type: 'easeInEaseOut', property: 'opacity' },
        update: { type: 'easeInEaseOut', property: 'scaleY' },
        delete: { type: 'easeInEaseOut', property: 'opacity' },
      });
    }
    setDetailsExpanded(value => !value);
  };

  const requestUpgrade = () => {
    props.onUpgrade();
  };

  const choosePreviewResult = (choice: PreviewResultChoice) => {
    setPreviewChoice(choice);
    setPreviewEditing(false);
    if (choice === 'long-reason') {
      setPreviewPlan('premium');
      setPreviewSelection(null);
    } else if (choice === 'ask') {
      setPreviewSelection(null);
    }
  };

  const handleTemperature = (value: string) => {
    const cleaned = value.replace(/[^\d.-]/g, '').replace(/(?!^)-/g, '');
    setTemperatureOverride(cleaned);
    clearRealResult();
  };

  const currentBrief = (): CheckLookBrief => {
    const details = {
      ...(venue === undefined ? {} : { venue }),
      ...(dressCode === undefined ? {} : { dressCode }),
    };
    const churchDetails = briefContext === 'church' || venue === 'place-of-worship'
      ? (denomination === undefined ? {} : { denomination }) : {};
    const timeDetails = TIME_OF_DAY_CONTEXTS.has(briefContext) && timeOfDay !== undefined ? { timeOfDay } : {};
    const roleDetails = role === undefined ? {} : { role };
    if (briefContext === 'church') return { context: 'church', denomination: denomination!, ...details };
    if (briefContext === 'funeral') {
      return {
        context: 'funeral', announcedColours: announcedColours!, assignedGroupId: funeralGroupId!, ...roleDetails,
        ...churchDetails, ...timeDetails, ...details,
      };
    }
    if (briefContext === 'traditional-wedding' || briefContext === 'owambe' ||
        briefContext === 'naming-ceremony') {
      return { context: briefContext, role: role!, asoEbiGroupId: asoEbiGroupId!, ...churchDetails, ...timeDetails, ...details };
    }
    if (briefContext === 'wedding') {
      return { context: briefContext, ...roleDetails, ...churchDetails, ...timeDetails, ...details };
    }
    return { context: briefContext, ...churchDetails, ...timeDetails, ...details } as CheckLookBrief;
  };

  const requestGarmentFacts = (): Record<string, CheckLookGarmentFacts> => {
    const facts: Record<string, CheckLookGarmentFacts> = {};
    const selectedIdSet = new Set(selectedItems.map(item => item.id));
    for (const [itemId, answers] of Object.entries(churchFactAnswers)) {
      if (!selectedIdSet.has(itemId)) continue;
      const itemFacts: CheckLookGarmentFacts = {};
      if (answers.hemPosition === 'above-knee') itemFacts.hemPosition = 'above-knee';
      else if (['at-knee', 'below-knee', 'floor-length'].includes(answers.hemPosition ?? '')) {
        itemFacts.hemPosition = 'at-or-below-knee';
      }
      if (answers.backAndStraps === 'covered') itemFacts.backOrStrapCoverage = 'covered';
      else if (answers.backAndStraps === 'covered-layer') {
        itemFacts.backOrStrapCoverage = 'exposed-with-cover';
      } else if (answers.backAndStraps === 'no-cover') {
        itemFacts.backOrStrapCoverage = 'exposed-no-cover';
      }
      if (answers.sleeveLining === 'lined' || answers.sleeveLining === 'sheer') {
        itemFacts.sleeveLining = answers.sleeveLining;
      } else if (answers.sleeveLining === 'not-sure') itemFacts.sleeveLining = 'not-sure';
      if (['sleeveless', 'short', 'three-quarter', 'long', 'not-sure'].includes(answers.sleeveLength ?? '')) {
        itemFacts.sleeveLength = answers.sleeveLength as NonNullable<CheckLookGarmentFacts['sleeveLength']>;
      }
      if (Object.keys(itemFacts).length) facts[itemId] = itemFacts;
    }
    return facts;
  };

  const currentRequest = (): CheckLookRequest => {
    const nextSelection = {
      itemIds: selectedIds,
      occasion,
      ...(parsedTemperature === undefined ? {} : { temperatureC: parsedTemperature }),
    };
    const brief = currentBrief();
    const garmentFacts = requestGarmentFacts();
    return {
      selection: nextSelection, brief,
      ...(Object.keys(garmentFacts).length ? { garmentFacts } : {}),
    };
  };
  const submit = () => {
    if (previewEnabled || !hasBaseLook || props.membershipLoading || props.membershipUnavailable ||
        props.checking || dailyLimitReached || !validTemperature || !requiredBriefChosen) return;
    Keyboard.dismiss();
    const request = currentRequest();
    setLastRequest(request);
    props.onCheck(request);
  };

  const checkDisabled = linkingCoOrd || props.membershipLoading || props.membershipUnavailable ||
    props.allowanceLoading || props.checking || displayDailyLimitReached || previewEnabled ||
    !hasBaseLook || !validTemperature || !requiredBriefChosen;
  const renderChoiceField = (
    id: string,
    label: string,
    value: string | undefined,
    options: { value: string; label: string }[],
    onChoose: (value: string) => void,
  ) => (
    <View testID={`check-my-look-brief-field-${id}`} style={styles.briefField} key={id}>
      <Pressable
        testID={`check-my-look-brief-${id}`}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${options.find(option => option.value === value)?.label ?? 'Choose'}`}
        accessibilityState={{ expanded: expandedBriefField === id }}
        onPress={() => setExpandedBriefField(expandedBriefField === id ? null : id)}
        style={styles.briefFieldHeader}
      >
        <Text style={styles.briefFieldLabel}>{label}</Text>
        <Text style={styles.briefFieldValue}>
          {options.find(option => option.value === value)?.label ?? 'Choose'}
        </Text>
      </Pressable>
      {expandedBriefField === id && (
        <View style={styles.briefChips}>
          {options.map(option => (
            <Pressable
              key={option.value}
              testID={`check-my-look-brief-${id}-${option.value}`}
              accessibilityRole="button"
              accessibilityState={{ selected: value === option.value }}
              onPress={() => {
                onChoose(option.value);
                setExpandedBriefField(null);
                clearRealResult();
              }}
              style={[styles.briefChip, value === option.value && styles.briefChipSelected]}
            >
              <Text style={[styles.briefChipText, value === option.value && styles.briefChipTextSelected]}>
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );

  const renderedBriefFields = () => {
    if (!occasionChosen) return null;
    if (briefContext === 'funeral') {
      const colourSummary = !announcedColours ? 'Choose' : announcedColours.kind === 'not-sure'
        ? 'Not sure'
        : announcedColours.kind === 'none'
          ? 'None announced'
          : announcedColours.values.map(value => value[0].toUpperCase() + value.slice(1)).join(', ') || 'Choose colours';
      return (
        <View style={styles.briefBlock}>
          <View style={styles.briefField}>
            <Pressable
              testID="check-my-look-brief-announced-colours"
              accessibilityRole="button"
              accessibilityLabel={`Announced colours: ${colourSummary}`}
              accessibilityState={{ expanded: expandedBriefField === 'announced-colours' }}
              onPress={() => setExpandedBriefField(
                expandedBriefField === 'announced-colours' ? null : 'announced-colours',
              )}
              style={styles.briefFieldHeader}
            >
              <Text style={styles.briefFieldLabel}>Announced colours</Text>
              <Text style={styles.briefFieldValue}>{colourSummary}</Text>
            </Pressable>
            {expandedBriefField === 'announced-colours' && (
              <View style={styles.briefChips}>
                {[
                  { kind: 'not-sure' as const, label: 'Not sure' },
                  { kind: 'none' as const, label: 'None announced' },
                ].map(option => (
                  <Pressable
                    key={option.kind}
                    testID={`check-my-look-brief-announced-colours-${option.kind}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: announcedColours?.kind === option.kind }}
                    onPress={() => {
                      setAnnouncedColours({ kind: option.kind });
                      setExpandedBriefField(null);
                      clearRealResult();
                    }}
                    style={[
                      styles.briefChip,
                      announcedColours?.kind === option.kind && styles.briefChipSelected,
                    ]}
                  >
                    <Text style={[
                      styles.briefChipText,
                      announcedColours?.kind === option.kind && styles.briefChipTextSelected,
                    ]}>{option.label}</Text>
                  </Pressable>
                ))}
                {FUNERAL_COLOURS.map(colour => {
                  const selected = announcedColours?.kind === 'colours' &&
                    announcedColours.values.includes(colour);
                  const atColourLimit = announcedColours?.kind === 'colours' &&
                    announcedColours.values.length >= 8;
                  return (
                    <Pressable
                      key={colour}
                      testID={`check-my-look-brief-colour-${colour}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      disabled={!selected && atColourLimit}
                      onPress={() => {
                        const values = announcedColours?.kind === 'colours'
                          ? announcedColours.values
                          : [];
                        setAnnouncedColours({
                          kind: 'colours',
                          values: selected ? values.filter(value => value !== colour) : [...values, colour],
                        });
                        clearRealResult();
                      }}
                      style={[
                        styles.briefChip,
                        selected && styles.briefChipSelected,
                        !selected && atColourLimit && styles.briefChipDisabled,
                      ]}
                    >
                      <Text style={[styles.briefChipText, selected && styles.briefChipTextSelected]}>
                        {colour[0].toUpperCase() + colour.slice(1)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {announcedColours?.kind === 'colours' && announcedColours.values.length >= 8 && (
              <Text style={styles.briefHelper}>Choose up to eight colours.</Text>
            )}
          </View>
          {renderChoiceField(
            'funeral-set', 'Assigned group fabric', funeralGroupId, setOptions,
            value => setFuneralGroupId(value as CheckLookSetChoice),
          )}
          {renderChoiceField(
            'occasion-role', 'Your role', role, ROLE_OPTIONS,
            value => setRole(value as CheckLookRole),
          )}
          {TIME_OF_DAY_CONTEXTS.has(briefContext) && renderChoiceField(
            'time-of-day', 'Time of day', timeOfDay, TIME_OF_DAY_OPTIONS,
            value => setTimeOfDay(value as CheckLookTimeOfDay),
          )}
          <Text style={styles.briefHelper}>Choose every colour the family announced.</Text>
        </View>
      );
    }
    if (
      briefContext === 'traditional-wedding' ||
      briefContext === 'owambe' ||
      briefContext === 'naming-ceremony' ||
      briefContext === 'wedding'
    ) {
      return (
        <View style={styles.briefBlock}>
          {renderChoiceField(
            'occasion-role', 'Your role', role, ROLE_OPTIONS,
            value => setRole(value as CheckLookRole),
          )}
          {briefContext !== 'wedding' && renderChoiceField(
              'aso-ebi-set', 'Assigned aso-ebi', asoEbiGroupId, setOptions,
              value => setAsoEbiGroupId(value as CheckLookSetChoice),
            )}
          {TIME_OF_DAY_CONTEXTS.has(briefContext) && renderChoiceField(
            'time-of-day', 'Time of day', timeOfDay, TIME_OF_DAY_OPTIONS,
            value => setTimeOfDay(value as CheckLookTimeOfDay),
          )}
        </View>
      );
    }
    if (TIME_OF_DAY_CONTEXTS.has(briefContext) && briefContext !== 'date') {
      return renderChoiceField(
        'time-of-day', 'Time of day', timeOfDay, TIME_OF_DAY_OPTIONS,
        value => setTimeOfDay(value as CheckLookTimeOfDay),
      );
    }
    return null;
  };
  const renderedChurchFacts = () => {
    if (!occasionChosen || (briefContext !== 'church' && venue !== 'place-of-worship')) return null;
    if (displayResult?.verdict === 'Ask' && displayResult.missingFact === 'back_strap_coverage') return null;
    const question = churchQuestions[0];
    const options = question?.fact === 'hemPosition' ? HEM_OPTIONS
      : question?.fact === 'backAndStraps' ? BACK_STRAP_OPTIONS
        : question?.fact === 'sleeveLining' ? SLEEVE_LINING_OPTIONS : [];
    const selectedAnswer = question ? churchFactAnswers[question.item.id]?.[question.fact] : undefined;
    return (
      <>
        <View style={styles.briefBlock}>
          {renderChoiceField(
            'denomination', 'Denomination', denomination, DENOMINATION_OPTIONS,
            value => setDenomination(value as CheckLookDenomination),
          )}
        </View>
        {question && (
          <View
            key={`${question.item.id}-${question.fact}`}
            testID={`check-my-look-fact-question-${question.item.id}-${question.fact}`}
            onLayout={event => scrollChurchQuestionIntoView(
              `${question.item.id}-${question.fact}`,
              event.nativeEvent.layout.y,
            )}
            style={[styles.factQuestion, { marginTop: 8 }]}
          >
            <Text
              testID={`check-my-look-fact-question-label-${question.item.id}-${question.fact}`}
              accessibilityRole="text"
              style={styles.factQuestionLabel}
            >
              {question.fact === 'hemPosition'
                ? `Where does the hem fall on ${wardrobeItemNameInSentence(question.item.colorFamily, question.item.subType)}?`
                : question.fact === 'backAndStraps'
                  ? `Is the back or strap exposed on ${wardrobeItemNameInSentence(question.item.colorFamily, question.item.subType)}?`
                  : `Is ${wardrobeItemNameInSentence(question.item.colorFamily, question.item.subType)} lined?`}
            </Text>
            <View
              testID={`check-my-look-fact-question-options-${question.item.id}-${question.fact}`}
              style={styles.factQuestionChips}
            >
              {options.map(option => (
                <Pressable
                  key={option.id}
                  testID={`check-my-look-fact-${question.item.id}-${question.fact}-${option.id}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedAnswer === option.id }}
                  onPress={() => {
                    setChurchFactAnswers(current => ({
                      ...current,
                      [question.item.id]: { ...current[question.item.id], [question.fact]: option.id },
                    }));
                    clearRealResult();
                  }}
                  style={[styles.briefChip, selectedAnswer === option.id && styles.briefChipSelected]}
                >
                  <Text style={[styles.briefChipText, selectedAnswer === option.id && styles.briefChipTextSelected]}>
                    {option.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </>
    );
  };

  const answerJudgeQuestion = (fact: JudgeMissingFact, value: string, itemId?: string, colours?: string[]) => {
    if (previewEnabled || props.checking || !requiredBriefChosen) return;
    const brief = currentBrief();
    const garmentFacts = requestGarmentFacts();
    if (fact === 'denomination') {
      Object.assign(brief, { denomination: value });
      setDenomination(value as CheckLookDenomination);
    } else if (fact === 'assigned_set') {
      if (brief.context === 'funeral') { brief.assignedGroupId = value; setFuneralGroupId(value); }
      else if ('asoEbiGroupId' in brief) { brief.asoEbiGroupId = value; setAsoEbiGroupId(value); }
      else return;
    } else if (fact === 'announced_colours') {
      if (brief.context !== 'funeral') return;
      brief.announcedColours = value === 'none' || value === 'not-sure'
        ? { kind: value } : { kind: 'colours', values: colours ?? [value] };
      setAnnouncedColours(brief.announcedColours);
    } else if (itemId) {
      const next = { ...garmentFacts[itemId] };
      if (fact === 'hem_position') {
        if (value === 'not-sure') delete next.hemPosition;
        else next.hemPosition = value === 'above-knee' ? 'above-knee' : 'at-or-below-knee';
        setChurchFactAnswers(current => ({
          ...current, [itemId]: { ...current[itemId], hemPosition: value },
        }));
      } else if (fact === 'sleeve_length') {
        next.sleeveLength = value as NonNullable<CheckLookGarmentFacts['sleeveLength']>;
        setChurchFactAnswers(current => ({
          ...current, [itemId]: { ...current[itemId], sleeveLength: value },
        }));
      } else if (fact === 'back_strap_coverage') {
        if (value === 'covered') next.backOrStrapCoverage = 'covered';
        else if (value === 'covered-layer') next.backOrStrapCoverage = 'exposed-with-cover';
        else if (value === 'no-cover') next.backOrStrapCoverage = 'exposed-no-cover';
        else delete next.backOrStrapCoverage;
        setChurchFactAnswers(current => ({
          ...current, [itemId]: { ...current[itemId], backAndStraps: value },
        }));
      } else {
        next.sleeveLining = value as 'lined' | 'sheer' | 'not-sure';
        setChurchFactAnswers(current => ({
          ...current, [itemId]: { ...current[itemId], sleeveLining: value },
        }));
      }
      garmentFacts[itemId] = next;
    } else return;
    const request: CheckLookRequest = {
      selection: { itemIds: selectedIds, occasion,
        ...(parsedTemperature === undefined ? {} : { temperatureC: parsedTemperature }) },
      brief, ...(Object.keys(garmentFacts).length ? { garmentFacts } : {}),
    };
    setLastRequest(request);
    props.onCheck(request);
  };

  const renderedJudgeQuestion = () => {
    const result = displayResult;
    if (!displayIsPremium || !result || result.verdict !== 'Ask') return null;
    const fact = result.missingFact;
    const choices = fact === 'denomination' ? DENOMINATION_OPTIONS
      : fact === 'assigned_set' ? setOptions
        : fact === 'back_strap_coverage' ? []
        : fact === 'announced_colours' ? [
          { value: 'none', label: 'None announced' }, { value: 'not-sure', label: 'Not sure' },
          ...FUNERAL_COLOURS.map(value => ({ value, label: value })),
        ] : [];
    const targets = displaySelectedItems.filter(item => fact === 'print_colours'
      ? (item.category === 'top' || item.category === 'bottom' || item.category === 'dress') &&
        !!item.pattern && item.pattern !== 'solid' && !item.confirmedFields?.includes('printColors')
      : fact === 'hem_position'
      ? item.category === 'dress' || (item.category === 'bottom' && SKIRT_SUBTYPES.has(item.subType))
      : fact === 'sleeve_length'
        ? item.category === 'top' || item.category === 'dress' || item.category === 'outerwear'
        : item.category === 'top' || item.category === 'dress');
    const savePrintColourAnswers = async () => {
      if (previewEnabled || savingPrintColours || props.checking || !targets.length ||
          targets.some(item => !printColourAnswers[item.id]?.answered)) return;
      setSavingPrintColours(true);
      setPrintColourSaveError(false);
      try {
        for (const item of targets) {
          await props.onSavePrintColours(item.id, printColourAnswers[item.id].values);
        }
        if (lastRequest) await props.onCheck(lastRequest);
      } catch {
        setPrintColourSaveError(true);
      } finally {
        setSavingPrintColours(false);
      }
    };
    return (
      <View testID="check-my-look-ask" style={styles.resultSection}>
        <Text style={styles.judgeQuestion}>{result.question}</Text>
        {'reason' in result && result.reason && (
          <Text testID="check-my-look-ask-reason" style={styles.judgeQuestionReason}>
            {result.reason}
          </Text>
        )}
        <View style={styles.briefChips}>
          {choices.map(option => (
            <Pressable key={option.value} testID={`check-my-look-answer-${option.value}`}
              accessibilityRole="button" disabled={props.checking}
              accessibilityState={{ selected: fact === 'announced_colours' &&
                announcedColours?.kind === 'colours' && announcedColours.values.includes(option.value) }}
              onPress={() => {
                if (fact !== 'announced_colours' || option.value === 'none' || option.value === 'not-sure') {
                  answerJudgeQuestion(fact, option.value);
                  return;
                }
                setAnnouncedColours(previous => {
                  const values = previous?.kind === 'colours' ? previous.values : [];
                  return { kind: 'colours', values: values.includes(option.value)
                    ? values.filter(value => value !== option.value) : [...values, option.value] };
                });
              }} style={styles.briefChip}>
              <Text style={styles.briefChipText}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
        {fact === 'announced_colours' && announcedColours?.kind === 'colours' && (
          <AppButton
            testID="check-my-look-answer-colours-confirm"
            label="Check with these colours"
            onPress={() => answerJudgeQuestion(fact, 'colours', undefined, announcedColours.values)}
            disabled={announcedColours.values.length === 0}
            busy={props.checking}
            variant="secondary"
            buttonStyle={styles.secondaryButton}
          />
        )}
        {(fact === 'hem_position' || fact === 'sleeve_lining' ||
          fact === 'sleeve_length' || fact === 'back_strap_coverage') && targets.map(item => (
          <View key={item.id}>
            <Text style={styles.helper}>{itemName(item)}</Text>
            <View style={styles.briefChips}>
              {(fact === 'back_strap_coverage' ? BACK_STRAP_OPTIONS
                : fact === 'hem_position' ? HEM_OPTIONS
                : fact === 'sleeve_length' ? SLEEVE_LENGTH_OPTIONS : SLEEVE_LINING_OPTIONS).map(option => (
                <Pressable key={option.id}
                  testID={fact === 'back_strap_coverage'
                    ? `check-my-look-fact-${item.id}-backAndStraps-${option.id}`
                    : `check-my-look-answer-${item.id}-${option.id}`}
                  accessibilityRole="button" disabled={props.checking}
                  onPress={() => answerJudgeQuestion(fact, option.id, item.id)} style={styles.briefChip}>
                  <Text style={styles.briefChipText}>{option.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
        {fact === 'print_colours' && targets.map(item => {
          const answer = printColourAnswers[item.id] ?? { values: [], answered: false };
          const updateAnswer = (values: string[], answered: boolean) =>
            setPrintColourAnswers(current => ({ ...current, [item.id]: { values, answered } }));
          return (
            <View key={item.id} testID={`check-my-look-print-colours-${item.id}`}>
              <Text style={styles.helper}>{itemName(item)}</Text>
              <Text style={styles.briefHelper}>Choose up to three colours you can see in the print.</Text>
              <PrintColourChips
                testIDPrefix={`check-my-look-print-colours-${item.id}`}
                selected={answer.values}
                notSure={answer.answered && answer.values.length === 0}
                disabled={props.checking || savingPrintColours}
                onToggle={colour => {
                  const next = answer.values.includes(colour)
                    ? answer.values.filter(value => value !== colour)
                    : answer.values.length < 3 ? [...answer.values, colour] : answer.values;
                  updateAnswer(next, next.length > 0);
                }}
                onNotSure={() => updateAnswer([], true)}
              />
            </View>
          );
        })}
        {fact === 'print_colours' && (
          <>
            {printColourSaveError && <Text style={styles.helper}>The print colours were not saved. Please try again.</Text>}
            <AppButton
              testID="check-my-look-save-print-colours"
              label="Save colours and check"
              loadingLabel="Saving…"
              onPress={() => { void savePrintColourAnswers(); }}
              disabled={!targets.length ||
                targets.some(item => !printColourAnswers[item.id]?.answered)}
              busy={savingPrintColours || props.checking}
              variant="secondary"
              buttonStyle={styles.secondaryButton}
            />
          </>
        )}
      </View>
    );
  };
  const renderCoOrdControls = () => !previewEnabled && props.coOrdOwnerId && props.onLinkCoOrd && !props.checking ? (
    <CoOrdLinkControls
      key={props.coOrdOwnerId}
      ownerId={props.coOrdOwnerId}
      items={selectedItems}
      groups={props.groups}
      onLink={async (top, bottom) => {
        setLinkingCoOrd(true);
        try { await props.onLinkCoOrd!(top, bottom); }
        finally { setLinkingCoOrd(false); }
      }}
      onChanged={props.onClearResult}
    />
  ) : null;
  return (
    <>
      <Pressable
        testID="check-my-look-entry"
        accessibilityRole="button"
        accessibilityLabel={props.requiresAccount
          ? `Check my look. ${CHECK_MY_LOOK_GATE_COPY.accountNeeded}`
          : 'Check my look'}
        accessibilityHint="Choose pieces from your wardrobe and review the combination"
        onPress={props.onOpen}
        style={({ pressed }) => [styles.entry, pressed && styles.pressed]}
      >
        <View style={styles.entryMark}>
          <Ionicons name="eye-outline" size={21} color={Colors.primary} accessibilityElementsHidden />
        </View>
        <View style={styles.entryCopy}>
          <Text style={styles.entryTitle}>Check my look</Text>
          <Text style={styles.entrySubtitle}>A second opinion on pieces you own</Text>
        </View>
        {props.requiresAccount && (
          <View style={styles.accountNeeded}>
            <Ionicons name="lock-closed-outline" size={12} color={UI_TOKENS.color.bronze} />
            <Text style={styles.accountNeededText}>{CHECK_MY_LOOK_GATE_COPY.accountNeeded}</Text>
          </View>
        )}
        <Text style={styles.entryArrow} accessibilityElementsHidden>›</Text>
      </Pressable>

      <Modal
        testID="check-my-look-modal"
        visible={props.visible}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        presentationStyle="overFullScreen"
        animationType="slide"
        onRequestClose={() => {
          if (activeSlot) setActiveSlot(null);
          else handleClose();
        }}
      >
        <SafeAreaProvider style={{ flex: 1 }}>
          <ModalSafeAreaInsetReporter
            onTopInset={setModalTopInset}
            onBottomInset={setModalBottomInset}
          />
          <View style={styles.stage}>
            <Pressable
              testID="check-my-look-backdrop"
              accessibilityRole="button"
              accessibilityLabel="Close Check My Look"
              style={styles.scrim}
              onPress={handleClose}
            />
            <KeyboardAvoidingView
              testID="check-my-look-sheet"
              accessibilityViewIsModal
              behavior="padding"
              keyboardVerticalOffset={0}
              style={[
                styles.sheet,
                showingVerdictView && styles.verdictSheet,
                showingVerdictView && { paddingTop: modalTopInset + 8 },
                { paddingBottom: 0 },
              ]}
            >
            {showingVerdictView ? (
              <View testID="check-my-look-verdict-header" style={styles.verdictHeader}>
                <Pressable
                  testID="check-my-look-edit-header"
                  accessibilityRole="button"
                  onPress={editDisplayedLook}
                  style={styles.verdictHeaderEdit}
                >
                  <Text style={styles.verdictHeaderText}>Edit this look</Text>
                </Pressable>
                <Pressable
                  testID="check-my-look-modal-close"
                  accessibilityRole="button"
                  accessibilityLabel="Close Check My Look"
                  hitSlop={12}
                  onPress={handleClose}
                  style={styles.closeButton}
                >
                  <Text style={styles.closeText}>Close</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <View style={styles.handle} />
                <View style={styles.header}>
                  <View style={styles.headerCopy}>
                    <Text accessibilityRole="header" style={[styles.title, { fontFamily: lookHeadingFontFamily(28) }]}>Check my look</Text>
                    <Text style={styles.intro}>A considered combination, from your wardrobe.</Text>
                  </View>
                  <Pressable
                    testID="check-my-look-modal-close"
                    accessibilityRole="button"
                    accessibilityLabel="Close Check My Look"
                    hitSlop={12}
                    onPress={handleClose}
                    style={styles.closeButton}
                  >
                    <Text style={styles.closeText}>Close</Text>
                  </Pressable>
                </View>
              </>
            )}

            {previewEnabled && (
              <View testID="check-my-look-preview-strip" style={styles.previewStrip}>
                <Text style={styles.previewTitle}>Preview results</Text>
                <View style={styles.previewGroup}>
                  <Text style={styles.previewGroupLabel}>Plan</Text>
                  {(['free', 'premium'] as const).map(plan => (
                    <Pressable
                      key={plan}
                      testID={`check-my-look-preview-plan-${plan}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: previewPlan === plan }}
                      hitSlop={4}
                      onPress={() => setPreviewPlan(plan)}
                      style={[styles.previewChip, previewPlan === plan && styles.previewChipSelected]}
                    >
                      <Text style={[styles.previewChipText, previewPlan === plan && styles.previewChipTextSelected]}>
                        {plan === 'free' ? 'Free' : 'Premium'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <View testID="check-my-look-preview-results" style={styles.previewResultGroup}>
                  <Text style={styles.previewGroupLabel}>Result</Text>
                  <View style={styles.previewChoices}>
                    {(CHECK_LOOK_PREVIEW_TOOLS?.resultChoices ?? []).map(choice => (
                      <Pressable
                        key={choice.value}
                        testID={`check-my-look-preview-result-${choice.value}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: previewChoice === choice.value }}
                        hitSlop={4}
                        onPress={() => choosePreviewResult(choice.value)}
                        style={[styles.previewChip, previewChoice === choice.value && styles.previewChipSelected]}
                      >
                        <Text style={[
                          styles.previewChipText,
                          previewChoice === choice.value && styles.previewChipTextSelected,
                        ]}>{choice.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </View>
            )}

            {/* The keyboard controller owns another flex-growing native wrapper.
                Hide its ancestor, not just its inner ScrollView, and retain form state. */}
            <View
              testID="check-my-look-form-wrapper"
              style={[styles.scroll, showingVerdictView && styles.hiddenForm]}
              accessibilityElementsHidden={showingVerdictView}
              importantForAccessibility={showingVerdictView ? 'no-hide-descendants' : 'auto'}
            >
            <KeyboardAwareScrollViewCompat
              ref={checkLookScrollRef}
              testID="check-my-look-scroll"
              style={styles.scroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.content}
            >
              <Text style={styles.sectionTitle}>Where are you wearing it?</Text>
              <View style={styles.occasionGrid}>
                {visibleOccasions.map(option => {
                  const selected = activeOccasionLabel === option.label;
                  return (
                    <Pressable
                      key={option.label}
                      testID={option.context === 'date'
                        ? 'check-my-look-occasion-date-select'
                        : `check-my-look-occasion-${option.context}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => handleOccasion(option)}
                      style={({ pressed }) => [
                        styles.occasionChip,
                        selected && styles.occasionChipSelected,
                        pressed && styles.pressed,
                      ]}
                    >
                      {selected && <Ionicons name="checkmark" size={16} color={UI_TOKENS.color.ivory} />}
                      <Text style={[
                        styles.occasionText,
                        selected && styles.occasionTextSelected,
                      ]}>{option.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {briefContext === 'date' && occasionChosen && (
                <View testID="check-my-look-date-time" style={styles.dateSegments}>
                  {[
                    { value: 'date-casual' as const, label: 'Daytime' },
                    { value: 'date-dressy' as const, label: 'Evening' },
                  ].map(option => (
                    <Pressable
                      key={option.value}
                      testID="check-my-look-occasion-date"
                      accessibilityRole="button"
                      accessibilityLabel={`Date ${option.label.toLowerCase()}`}
                      accessibilityState={{ selected: dateChoice === option.value }}
                      onPress={() => chooseDateTime(option.value)}
                      style={[
                        styles.dateSegment,
                        dateChoice === option.value && styles.dateSegmentSelected,
                      ]}
                    >
                      {dateChoice === option.value && (
                        <Ionicons name="checkmark" size={15} color={UI_TOKENS.color.ivory} />
                      )}
                      <Text style={[
                        styles.dateSegmentText,
                        dateChoice === option.value && styles.dateSegmentTextSelected,
                      ]}>{option.label}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {briefContext === 'date' && occasionChosen && !dateChoice && (
                <Text style={styles.dateHelper}>Choose daytime or evening</Text>
              )}
              <Pressable
                testID="check-my-look-more-occasions"
                accessibilityRole="button"
                accessibilityState={{ expanded: moreOccasionsOpen }}
                onPress={() => setMoreOccasionsOpen(open => !open)}
                style={({ pressed }) => [styles.moreOccasions, pressed && styles.pressed]}
              >
                <Text style={styles.moreOccasionsText}>More occasions</Text>
                <Ionicons
                  name={moreOccasionsOpen ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={UI_TOKENS.color.bronze}
                />
              </Pressable>
              {moreOccasionsOpen && (
                <View testID="check-my-look-more-occasion-options" style={styles.occasionGrid}>
                  {MORE_OCCASIONS.filter(option => option.label !== pinnedOccasion?.label).map(option => {
                    const selected = activeOccasionLabel === option.label;
                    return (
                      <Pressable
                        key={option.label}
                        testID={`check-my-look-occasion-${option.context}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => handleOccasion(option)}
                        style={({ pressed }) => [
                          styles.occasionChip,
                          selected && styles.occasionChipSelected,
                          pressed && styles.pressed,
                        ]}
                      >
                        {selected && <Ionicons name="checkmark" size={16} color={UI_TOKENS.color.ivory} />}
                        <Text style={[styles.occasionText, selected && styles.occasionTextSelected]}>
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
              {renderedBriefFields()}
              {renderedChurchFacts()}
              <View style={styles.addDetailsSection}>
                <Pressable
                  testID="check-my-look-add-details"
                  accessibilityRole="button"
                  accessibilityState={{ expanded: detailsExpanded }}
                  onPress={toggleDetails}
                  style={({ pressed }) => [styles.addDetailsRow, pressed && styles.pressed]}
                >
                  <View style={styles.addDetailsCopy}>
                    <Text style={styles.addDetailsTitle}>Add details</Text>
                    <Text style={styles.optionalTag}>optional</Text>
                  </View>
                  <Text numberOfLines={1} style={styles.detailsSummary}>{detailsSummary}</Text>
                  <Ionicons
                    name={detailsExpanded ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={UI_TOKENS.color.muted}
                  />
                </Pressable>
                {detailsExpanded && (
                  <View testID="check-my-look-details-content" style={styles.detailsContent}>
                    {renderChoiceField(
                      'venue', 'Venue · optional', venue, VENUE_OPTIONS,
                      value => setVenue(value as CheckLookVenue),
                    )}
                    {renderChoiceField(
                      'dress-code', 'Dress code · optional', dressCode, DRESS_CODE_OPTIONS,
                      value => setDressCode(value as CheckLookDressCode),
                    )}
                    <View style={styles.weatherRow}>
                      <View style={styles.weatherCopy}>
                        <Text style={styles.slotLabel}>Temperature</Text>
                        <Text style={styles.helper}>Optional · enter it manually</Text>
                        {props.weatherTemperatureC != null && (
                          <Text style={styles.weatherHint}>
                            Current weather: {props.weatherTemperatureC} °C
                          </Text>
                        )}
                      </View>
                      <View style={styles.temperatureField}>
                        <TextInput
                          testID="check-my-look-temperature"
                          accessibilityLabel="Temperature in degrees Celsius"
                          accessibilityHint="Optional manual temperature"
                          keyboardType="numbers-and-punctuation"
                          value={temperatureText}
                          onChangeText={handleTemperature}
                          placeholder="e.g. 18"
                          placeholderTextColor={Colors.textLight}
                          maxLength={5}
                          returnKeyType="done"
                          onSubmitEditing={Keyboard.dismiss}
                          style={styles.temperatureInput}
                        />
                        <Text style={styles.degree}>°C</Text>
                      </View>
                    </View>
                  </View>
                )}
              </View>

              {!validTemperature && <Text style={styles.validationNote}>Enter a valid temperature in °C.</Text>}

              <View style={styles.boardHeading}>
                <Text style={styles.sectionTitle}>Build your look</Text>
                <Text style={styles.helper}>Choose one dress, or a top and bottom. Everything stays yours.</Text>
              </View>
              <OutfitBoard
                mode="edit"
                items={previewActive ? previewItems : props.items}
                selection={previewActive ? displaySelection : selection}
                activeSlot={activeSlot}
                onToggleSlot={slot => {
                  setActiveSlot(activeSlot === slot ? null : slot);
                }}
                onRemove={toggleItem}
                coOrdControls={renderCoOrdControls()}
              />
              {!hasBaseLook && (
                <Text style={styles.validationNote}>Choose a dress, or both a top and bottom, to continue.</Text>
              )}

              {!previewEnabled && props.membershipLoading && (
                <View accessibilityLiveRegion="polite" style={styles.notice}>
                  <Text style={styles.noticeText}>Checking confirmed coordinated-set membership.</Text>
                </View>
              )}
              {!previewEnabled && props.membershipUnavailable && (
                <View accessibilityLiveRegion="polite" style={styles.notice}>
                  <Text style={styles.noticeText}>
                    Confirmed set membership could not be checked. Retry before reviewing this look.
                  </Text>
                  <AppButton
                    testID="check-my-look-membership-retry"
                    accessibilityLabel="Retry set membership check"
                    label={props.membershipLoading ? 'Checking…' : 'Try again'}
                    onPress={props.onRetryMembership}
                    disabled={props.membershipLoading}
                    variant="text"
                    size="compact"
                    buttonStyle={styles.retryButton}
                  />
                </View>
              )}
              {!previewEnabled && props.allowanceLoading && (
                <View accessibilityLiveRegion="polite" style={styles.notice}>
                  <Text style={styles.noticeText}>Checking today’s free allowance.</Text>
                </View>
              )}

              {displayError && !displayQuotaError && (
                <View testID="check-my-look-error" accessibilityLiveRegion="polite" style={styles.notice}>
                  <Text style={styles.noticeText}>{displayError}</Text>
                  <AppButton
                    testID="check-my-look-retry"
                    label="Try again"
                    onPress={previewEnabled ? () => {} : submit}
                    disabled={previewEnabled ? true : checkDisabled}
                    variant="text"
                    size="compact"
                    buttonStyle={styles.retryButton}
                  />
                </View>
              )}
            </KeyboardAwareScrollViewCompat>
            </View>
            {showingVerdictView && displayResult && (
              <Animated.View
                testID="check-my-look-verdict-view"
                entering={reduceMotion ? undefined : SlideInDown.duration(250)}
                exiting={reduceMotion ? undefined : SlideOutDown.duration(250)}
                style={styles.verdictView}
              >
                <ScrollView
                  ref={verdictScrollRef}
                  testID="check-my-look-verdict-scroll"
                  style={styles.scroll}
                  showsVerticalScrollIndicator
                  contentContainerStyle={styles.verdictContent}
                >
                  <View testID="check-my-look-verdict-content" collapsable={false}>
                  <Text testID="check-my-look-verdict-eyebrow" style={styles.resultEyebrow}>
                    {VERDICT_EYEBROW}
                  </Text>
                  <View style={styles.verdictWordRow}>
                    <Ionicons
                      name={VERDICT_PRESENTATION[displayResult.verdict].icon}
                      size={25}
                      color={VERDICT_PRESENTATION[displayResult.verdict].color}
                      accessibilityElementsHidden
                    />
                    <Text
                      ref={verdictHeaderRef}
                      testID="check-my-look-verdict-word"
                      accessibilityRole="header"
                      accessibilityLiveRegion="polite"
                      adjustsFontSizeToFit
                      minimumFontScale={0.82}
                      numberOfLines={2}
                      style={[
                        styles.verdict,
                        {
                          color: UI_TOKENS.color.ink,
                          fontFamily: lookHeadingFontFamily(displayResult.verdict === 'Ask' ? 28 : 44),
                          fontSize: displayResult.verdict === 'Ask' ? 28 : 44,
                          lineHeight: displayResult.verdict === 'Ask' ? 34 : 50,
                        },
                      ]}
                    >
                      {displayResult.verdict === 'Ask' ? 'One detail to confirm' : displayResult.verdict}
                    </Text>
                  </View>
                  <Text testID="check-my-look-occasion-line" style={styles.occasionLine}>
                    {occasionLine()}
                  </Text>
                  <OutfitBoard
                    mode="view"
                    items={previewActive ? previewItems : props.items}
                    selection={previewActive ? displaySelection : selection}
                  />

                  {displayResult.verdict === 'Not judged' ? (
                    <>
                      <Text style={[styles.reasonText, styles.mutedReasonText]}>{displayResult.message}</Text>
                      <View testID="check-my-look-not-judged-note" style={styles.notJudgedNote}>
                        <Text style={[styles.reasonText, styles.mutedReasonText]}>
                          You can edit the look and check again.
                        </Text>
                      </View>
                    </>
                  ) : displayResult.verdict === "Can't judge" ? (
                    <>
                      {displayResult.tier === 'premium' && 'reason' in displayResult && (
                        <Text style={[styles.reasonText, styles.mutedReasonText]}>{displayResult.reason}</Text>
                      )}
                      {displayResult.tier === 'free' && displayResult.askWithheld === true && (
                        <Text testID="check-my-look-ask-withheld" style={[styles.reasonText, styles.mutedReasonText]}>
                          Premium can ask the one question that settles it.
                        </Text>
                      )}
                    </>
                  ) : displayResult.tier === 'free' ? (
                    <View testID="check-my-look-free-access-content">
                      {displayResult.reasonAccess === 'first-look' && 'reason' in displayResult &&
                        !!displayResult.reason?.trim() && (
                        <>
                          <Text testID="check-my-look-first-look-label" style={styles.firstLookLabel}>
                            YOUR FIRST LOOK, ON US
                          </Text>
                          <Text testID="check-my-look-first-look-reason" style={styles.firstLookReason}>
                            {displayResult.reason}
                          </Text>
                          <View testID="check-my-look-free-upsell" style={[styles.upsellCard, styles.firstLookUpsellCard]}>
                            <Text style={styles.upsellBody}>
                              That&apos;s your free reason. Premium explains every look and, where one helps, suggests a safe swap.
                            </Text>
                            <AppButton
                              testID="check-my-look-see-premium"
                              label="See Premium"
                              onPress={props.onUpgrade}
                              variant="text"
                              stitch={false}
                              buttonStyle={styles.upsellButton}
                            />
                          </View>
                        </>
                      )}
                      {displayResult.reasonAccess === 'locked' && (
                        <View testID="check-my-look-free-upsell" style={styles.upsellCard}>
                          <Text style={styles.upsellTitle}>Want to know why?</Text>
                          <Text style={styles.upsellBody}>
                            Your first look came with its reason. Premium explains every look and, where one helps, suggests a safe swap.
                          </Text>
                          <AppButton
                            testID="check-my-look-see-premium"
                            label="See Premium"
                            onPress={props.onUpgrade}
                            variant="text"
                            stitch={false}
                            buttonStyle={styles.upsellButton}
                          />
                        </View>
                      )}
                    </View>
                  ) : displayResult.verdict === 'Ask' ? (
                    renderedJudgeQuestion()
                  ) : 'source' in displayResult ? (
                    <>
                      {'reason' in displayResult && (
                        <Text style={styles.reasonText}>{displayResult.reason}</Text>
                      )}
                      {judgeSwap && (
                        <View testID="check-my-look-swap-card" style={styles.swapCard}>
                          <View style={styles.swapPieces}>
                            <View style={styles.swapPiece}>
                              <Text style={styles.swapLabel}>SWAP OUT</Text>
                              <GarmentTile
                                uri={judgeSwap.original.photoUri}
                                colorFamily={judgeSwap.original.colorFamily}
                                variant="list"
                                accessibilityLabel={`${itemName(judgeSwap.original)}, swap out`}
                                style={styles.swapTile}
                              />
                              <Text style={styles.swapName}>{itemName(judgeSwap.original)}</Text>
                            </View>
                            <Ionicons name="arrow-forward" size={18} color={UI_TOKENS.color.muted} />
                            <View style={styles.swapPiece}>
                              <Text style={styles.swapLabel}>SWAP IN</Text>
                              <GarmentTile
                                uri={judgeSwap.replacement.photoUri}
                                colorFamily={judgeSwap.replacement.colorFamily}
                                variant="list"
                                accessibilityLabel={`${itemName(judgeSwap.replacement)}, swap in`}
                                style={styles.swapTile}
                              />
                              <Text style={styles.swapName}>{itemName(judgeSwap.replacement)}</Text>
                            </View>
                          </View>
                          <AppButton
                            testID="check-my-look-try-swap"
                            label="Try this swap"
                            onPress={trySuggestedSwap}
                            variant="secondary"
                            stitch={false}
                            buttonStyle={styles.secondaryButton}
                          />
                          <Text style={styles.swapHint}>Then check the look again.</Text>
                        </View>
                      )}
                    </>
                  ) : (
                    <>
                      {displayResult.working.length > 0 && (
                        <ResultList title="What works" values={displayResult.working} />
                      )}
                      {displayResult.clashes.length > 0 && (
                        <ResultList title="Worth reconsidering" values={displayResult.clashes} />
                      )}
                      {displayResult.notes.length > 0 && <ResultList title="A note" values={displayResult.notes} />}
                      {displayResult.swaps.length > 0 && (
                        <View style={styles.resultSection}>
                          <Text style={styles.resultSectionTitle}>Possible swaps</Text>
                          {displayResult.swaps.map((swap, index) => {
                            const original = props.items.find(item => item.id === swap.replacesId);
                            return (
                              <Text key={`${swap.replacesId}-${swap.replacement.id}-${index}`} style={styles.resultLine}>
                                {original ? itemName(original) : 'Selected piece'} · try {itemName(swap.replacement)}
                              </Text>
                            );
                          })}
                        </View>
                      )}
                    </>
                  )}
                  {displayResult.feedbackRequestId &&
                    ['Works', 'Almost', 'Rethink'].includes(displayResult.verdict) && (
                    <CheckLookFeedback key={displayResult.feedbackRequestId}
                      requestId={displayResult.feedbackRequestId} previewOnly={previewEnabled} />
                  )}
                  </View>
                </ScrollView>
              </Animated.View>
            )}
            <View
              testID="check-my-look-sticky-bar"
              style={[styles.stickyBar, { paddingBottom: Math.max(modalBottomInset, 16) + 12 }]}
            >
              {showingVerdictView ? (
                <>
                  {displayDailyLimitReached ? (
                    <View testID="check-my-look-daily-limit" accessibilityLiveRegion="polite" style={styles.dailyLimitCard}>
                      <Text style={[styles.limitTitle, { fontFamily: lookHeadingFontFamily(28) }]}>
                        You’ve used today’s looks.
                      </Text>
                      <Text style={styles.limitBody}>
                        {displayIsPremium
                          ? `Premium includes ${CHECK_LOOK_PREMIUM_VERDICTS_PER_DAY} look checks a day. Your checks reset tomorrow.`
                          : `Free includes ${CHECK_LOOK_FREE_VERDICTS_PER_DAY} look checks a day. Premium includes ${CHECK_LOOK_PREMIUM_VERDICTS_PER_DAY}. Your checks reset tomorrow.`}
                      </Text>
                      {!displayIsPremium && (
                        <AppButton
                          testID="check-my-look-limit-upgrade"
                          label="Upgrade to Premium"
                          onPress={requestUpgrade}
                          variant="primary"
                          stitch={false}
                          buttonStyle={styles.primaryButton}
                        />
                      )}
                    </View>
                  ) : (
                    <AppButton
                      testID="check-my-look-another"
                      label="Check another look"
                      onPress={handleCheckAnotherLook}
                      variant="primary"
                      stitch={false}
                      buttonStyle={styles.primaryButton}
                    />
                  )}
                </>
              ) : displayDailyLimitReached ? (
                <View testID="check-my-look-daily-limit" accessibilityLiveRegion="polite" style={styles.dailyLimitCard}>
                    <Text style={[styles.limitTitle, { fontFamily: lookHeadingFontFamily(28) }]}>
                      You’ve used today’s looks.
                  </Text>
                  <Text style={styles.limitBody}>
                    {displayIsPremium
                      ? `Premium includes ${CHECK_LOOK_PREMIUM_VERDICTS_PER_DAY} look checks a day. Your checks reset tomorrow.`
                      : `Free includes ${CHECK_LOOK_FREE_VERDICTS_PER_DAY} look checks a day. Premium includes ${CHECK_LOOK_PREMIUM_VERDICTS_PER_DAY}. Your checks reset tomorrow.`}
                  </Text>
                  {!displayIsPremium && (
                    <AppButton
                      testID="check-my-look-limit-upgrade"
                      label="Upgrade to Premium"
                      onPress={requestUpgrade}
                      variant="primary"
                      stitch={false}
                      buttonStyle={styles.primaryButton}
                    />
                  )}
                  <Pressable
                    testID="check-my-look-limit-close"
                    accessibilityRole="button"
                    onPress={handleClose}
                    style={({ pressed }) => [styles.limitClose, pressed && styles.pressed]}
                  >
                    <Text style={styles.limitCloseText}>Close</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <Text testID="check-my-look-remaining-count" style={styles.remainingCount}>
                    {props.isPremium
                      ? `Premium includes ${CHECK_LOOK_PREMIUM_VERDICTS_PER_DAY} look checks a day`
                      : `Free includes ${CHECK_LOOK_FREE_VERDICTS_PER_DAY} look checks a day`}
                  </Text>
                  <AppButton
                    testID="check-my-look-submit"
                    accessibilityLabel="Check this look"
                    label="Check this look"
                    loadingLabel="Checking…"
                    disabled={checkDisabled}
                    busy={props.checking}
                    onPress={submit}
                    successHoldMs={0}
                    variant="primary"
                    buttonStyle={styles.primaryButton}
                  />
                </>
              )}
            </View>
              {activePickerSlot && (
                <OutfitPicker
                  slot={activePickerSlot}
                  candidates={candidatesFor(activePickerSlot.key)}
                  selectedIds={selectionIdsForSlot(
                    previewActive ? displaySelection : selection,
                    activePickerSlot.key,
                  )}
                  onSelect={toggleItem}
                  onClear={toggleItem}
                  onClose={() => setActiveSlot(null)}
                />
              )}
            </KeyboardAvoidingView>
          </View>
        </SafeAreaProvider>
      </Modal>
    </>
  );
}

function ResultList({ title, values }: { title: string; values: string[] }) {
  return (
    <View style={styles.resultSection}>
      <Text style={styles.resultSectionTitle}>{title}</Text>
      {values.map((value, index) => (
        <Text key={`${title}-${index}`} style={styles.resultLine}>·  {value}</Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  entry: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.cardBackground,
  },
  entryMark: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.garmentStudioTop,
  },
  entryCopy: { flex: 1, marginLeft: 13 },
  entryTitle: { color: Colors.primary, fontFamily: 'Inter_600SemiBold', fontSize: 15 },
  entrySubtitle: { marginTop: 3, color: Colors.textSecondary, fontFamily: 'Inter_400Regular', fontSize: 12 },
  accountNeeded: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 8 },
  accountNeededText: {
    color: UI_TOKENS.color.bronze,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 12,
  },
  entryArrow: { color: Colors.secondary, fontSize: 28, marginLeft: 10, marginRight: 2 },
  stage: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: Colors.overlay },
  sheet: {
    height: '94%',
    maxHeight: '94%',
    flexShrink: 1,
    paddingTop: 10,
    paddingHorizontal: 22,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: UI_TOKENS.color.ivory,
    shadowColor: Colors.primary,
    shadowOpacity: 0.15,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -4 },
    elevation: 14,
  },
  verdictSheet: {
    height: '100%',
    maxHeight: '100%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: UI_TOKENS.color.border, marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 18 },
  headerCopy: { flex: 1 },
  title: { color: UI_TOKENS.color.ink, fontSize: 28, lineHeight: 34 },
  intro: { marginTop: 3, color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13, lineHeight: 19 },
  closeButton: { minHeight: 48, justifyContent: 'center', paddingLeft: 14 },
  closeText: { color: UI_TOKENS.color.bronze, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  verdictHeader: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: UI_TOKENS.color.border,
  },
  verdictHeaderEdit: { minHeight: 48, justifyContent: 'center', paddingRight: 14 },
  verdictHeaderText: { color: UI_TOKENS.color.bronze, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 14 },
  scroll: { flex: 1, flexShrink: 1 },
  hiddenForm: { display: 'none' },
  verdictView: { flex: 1, minHeight: 0 },
  verdictContent: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    paddingTop: 8,
    paddingBottom: 20,
  },
  content: { paddingBottom: 18 },
  previewStrip: {
    marginBottom: 8,
    padding: 8,
    gap: 6,
    borderWidth: 1,
    borderColor: UI_TOKENS.color.border,
    borderRadius: 12,
    backgroundColor: UI_TOKENS.color.sand,
  },
  previewTitle: {
    color: UI_TOKENS.color.muted,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 12,
  },
  previewGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  previewResultGroup: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  previewGroupLabel: {
    width: 42,
    marginTop: 9,
    color: UI_TOKENS.color.muted,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 12,
  },
  previewChoices: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  previewChip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: UI_TOKENS.color.border,
    borderRadius: 14,
    backgroundColor: UI_TOKENS.color.ivory,
  },
  previewChipSelected: { borderColor: UI_TOKENS.color.navy, backgroundColor: UI_TOKENS.color.navy },
  previewChipText: { color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 12 },
  previewChipTextSelected: { color: UI_TOKENS.color.ivory },
  sectionTitle: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.semibold, fontSize: 15, marginBottom: 4 },
  helper: { color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13, lineHeight: 19 },
  boardHeading: { marginTop: 22, marginBottom: 3 },
  occasionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  occasionChip: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingHorizontal: 13, borderWidth: 1, borderColor: UI_TOKENS.color.border,
    borderRadius: 16, backgroundColor: UI_TOKENS.color.ivory,
  },
  occasionChipSelected: { borderColor: UI_TOKENS.color.navy, backgroundColor: UI_TOKENS.color.navy },
  occasionText: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 15 },
  occasionTextSelected: { color: UI_TOKENS.color.ivory },
  dateSegments: {
    flexDirection: 'row', gap: 6, marginTop: 8, padding: 4,
    borderWidth: 1, borderColor: UI_TOKENS.color.border, borderRadius: 16,
    backgroundColor: UI_TOKENS.color.sand,
  },
  dateSegment: {
    minHeight: 48, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, borderRadius: 12, backgroundColor: UI_TOKENS.color.ivory,
  },
  dateSegmentSelected: { backgroundColor: UI_TOKENS.color.navy },
  dateSegmentText: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 15 },
  dateSegmentTextSelected: { color: UI_TOKENS.color.ivory },
  dateHelper: { marginTop: 5, color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13 },
  moreOccasions: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', paddingHorizontal: 4 },
  moreOccasionsText: { color: UI_TOKENS.color.bronze, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 14 },
  briefBlock: { marginTop: 8, gap: 8 },
  factQuestion: {
    gap: 8,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: UI_TOKENS.color.border,
  },
  factQuestionLabel: {
    color: UI_TOKENS.color.ink,
    fontFamily: UI_TOKENS.type.ui.semibold,
    fontSize: 15,
    lineHeight: 21,
  },
  factQuestionChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  briefField: {
    borderWidth: 1,
    borderColor: UI_TOKENS.color.border,
    borderRadius: 14,
    backgroundColor: UI_TOKENS.color.ivory,
    overflow: 'hidden',
  },
  briefFieldHeader: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    gap: 12,
  },
  briefFieldLabel: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  briefFieldValue: {
    flexShrink: 1,
    color: UI_TOKENS.color.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 13,
    textAlign: 'right',
  },
  briefChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, padding: 10, paddingTop: 0 },
  briefChip: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: UI_TOKENS.color.border,
    borderRadius: 16,
    backgroundColor: UI_TOKENS.color.ivory,
  },
  briefChipDisabled: { opacity: 0.45 },
  briefChipSelected: { borderColor: UI_TOKENS.color.navy, backgroundColor: UI_TOKENS.color.navy },
  briefChipText: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  briefChipTextSelected: { color: UI_TOKENS.color.ivory },
  briefHelper: { paddingHorizontal: 3, color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13 },
  addDetailsSection: { marginTop: 12, borderWidth: 1, borderColor: UI_TOKENS.color.border, borderRadius: 16, backgroundColor: UI_TOKENS.color.ivory, overflow: 'hidden' },
  addDetailsRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  addDetailsCopy: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  addDetailsTitle: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 14 },
  optionalTag: { color: UI_TOKENS.color.bronze, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13 },
  detailsSummary: { flex: 1, color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13, textAlign: 'right' },
  detailsContent: { gap: 8, paddingHorizontal: 10, paddingBottom: 10 },
  weatherRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: 4, gap: 10 },
  weatherCopy: { flex: 1, gap: 2 },
  slotLabel: { color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  weatherHint: { color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13 },
  temperatureField: {
    width: 94,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: UI_TOKENS.color.border,
    borderRadius: 13,
    backgroundColor: UI_TOKENS.color.ivory,
  },
  temperatureInput: { flex: 1, padding: 0, color: UI_TOKENS.color.ink, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 15, textAlign: 'right' },
  degree: { marginLeft: 4, color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13 },
  validationNote: { marginTop: 10, marginBottom: 10, color: UI_TOKENS.color.bronze, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13, lineHeight: 19 },
  notice: { padding: 12, marginTop: 12, marginBottom: 4, borderRadius: 13, borderWidth: 1, borderColor: UI_TOKENS.color.border, backgroundColor: UI_TOKENS.color.sand },
  noticeText: { color: UI_TOKENS.color.body, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 15, lineHeight: 22 },
  retryButton: { alignSelf: 'flex-start', height: 48, minHeight: 48, justifyContent: 'center', paddingHorizontal: 4 },
  retryText: { color: UI_TOKENS.color.bronze, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 13 },
  stickyBar: {
    flexShrink: 0,
    gap: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: UI_TOKENS.color.border,
    backgroundColor: UI_TOKENS.color.ivory,
  },
  dailyLimitCard: { gap: 10, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: UI_TOKENS.color.border, backgroundColor: UI_TOKENS.color.sand },
  limitTitle: { color: UI_TOKENS.color.ink, fontSize: 28, lineHeight: 34 },
  limitBody: { color: UI_TOKENS.color.body, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 15, lineHeight: 22 },
  limitClose: { minHeight: 48, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', paddingHorizontal: 16 },
  limitCloseText: { color: UI_TOKENS.color.bronze, fontFamily: UI_TOKENS.type.ui.medium, fontSize: 14 },
  resultEyebrow: {
    flexShrink: 1,
    color: UI_TOKENS.color.bronze,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 12,
    letterSpacing: 1.2,
  },
  verdictWordRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 7 },
  verdict: { flexShrink: 1, color: UI_TOKENS.color.ink, marginVertical: 0 },
  occasionLine: {
    marginTop: 4,
    color: UI_TOKENS.color.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  reasonText: {
    marginTop: 16,
    color: UI_TOKENS.color.ink,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 16,
    lineHeight: 24,
  },
  mutedReasonText: { color: UI_TOKENS.color.muted },
  firstLookLabel: {
    marginTop: 16,
    color: UI_TOKENS.color.bronze,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 11,
    letterSpacing: 1.1,
  },
  firstLookReason: {
    marginTop: 4,
    color: UI_TOKENS.color.ink,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 16,
    lineHeight: 24,
  },
  judgeQuestion: {
    marginTop: 8,
    marginBottom: 8,
    color: UI_TOKENS.color.ink,
    fontFamily: lookHeadingFontFamily(24),
    fontSize: 24,
    lineHeight: 30,
  },
  judgeQuestionReason: {
    marginTop: -4,
    marginBottom: 8,
    color: UI_TOKENS.color.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 14,
    lineHeight: 21,
  },
  resultSection: { marginTop: 10 },
  resultSectionTitle: {
    color: UI_TOKENS.color.ink,
    fontFamily: UI_TOKENS.type.ui.semibold,
    fontSize: 13,
    marginBottom: 4,
  },
  resultLine: {
    color: UI_TOKENS.color.body,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  notJudgedNote: { marginTop: 14 },
  upsellCard: {
    marginTop: 18,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: UI_TOKENS.color.border,
    borderRadius: UI_TOKENS.radius.card,
    backgroundColor: UI_TOKENS.color.sand,
  },
  firstLookUpsellCard: { padding: 12, gap: 6 },
  upsellTitle: {
    color: UI_TOKENS.color.ink,
    fontFamily: lookHeadingFontFamily(24),
    fontSize: 24,
    lineHeight: 30,
  },
  upsellBody: {
    color: UI_TOKENS.color.body,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 14,
    lineHeight: 21,
  },
  upsellButton: { minHeight: 48, alignSelf: 'flex-start', paddingHorizontal: 0 },
  swapCard: {
    marginTop: 16,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: UI_TOKENS.color.border,
    borderRadius: UI_TOKENS.radius.card,
    backgroundColor: UI_TOKENS.color.sand,
  },
  swapPieces: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  swapPiece: { flex: 1, alignItems: 'center', gap: 5 },
  swapLabel: {
    color: UI_TOKENS.color.muted,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 13,
    letterSpacing: 0.5,
  },
  swapTile: { width: 64, height: 64 },
  swapName: {
    minHeight: 36,
    color: UI_TOKENS.color.ink,
    fontFamily: UI_TOKENS.type.ui.medium,
    fontSize: 13,
    textAlign: 'center',
  },
  secondaryButton: { minHeight: 48, height: 48, borderRadius: UI_TOKENS.radius.button },
  swapHint: {
    color: UI_TOKENS.color.muted,
    fontFamily: UI_TOKENS.type.ui.regular,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  primaryButton: { width: '100%', minHeight: 54, height: 54, paddingHorizontal: 18, borderRadius: 16 },
  remainingCount: { marginTop: 8, textAlign: 'center', color: UI_TOKENS.color.muted, fontFamily: UI_TOKENS.type.ui.regular, fontSize: 13 },
  pressed: { opacity: 0.82 },
});
