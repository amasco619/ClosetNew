import type { GarmentGroup, WardrobeItem } from '../constants/types';

// Explicit neutrals: unknown colours must never become an automatic suggestion.
const NEUTRALS = new Set([
  'black', 'white', 'off-white', 'cream', 'ivory', 'grey', 'gray', 'ash',
  'beige', 'camel', 'brown', 'navy', 'olive', 'stone', 'nude', 'tan', 'khaki',
]);
const COLOURS = new Set([
  'red', 'burgundy', 'coral', 'orange', 'yellow', 'olive', 'green', 'blue',
  'lavender', 'pink', 'purple', 'teal', 'mint', 'mustard', 'gold', 'silver',
  'maroon', 'wine', 'emerald', 'royal blue', 'lilac', 'champagne', 'neon',
]);
const token = (value?: string) => value?.trim().toLowerCase();

export function coOrdPairKey(top: WardrobeItem, bottom: WardrobeItem): string {
  return JSON.stringify([top.id, bottom.id].sort());
}

export function selectedCoOrdPair(items: readonly WardrobeItem[]): [WardrobeItem, WardrobeItem] | null {
  const tops = items.filter(item => item.category === 'top');
  const bottoms = items.filter(item => item.category === 'bottom');
  return tops.length === 1 && bottoms.length === 1 && !items.some(item => item.category === 'dress')
    ? [tops[0], bottoms[0]] : null;
}

export function shouldSuggestCoOrd(top: WardrobeItem, bottom: WardrobeItem): boolean {
  const pattern = token(top.pattern);
  if (!pattern || pattern === 'unknown' || pattern !== token(bottom.pattern)) return false;
  if (pattern !== 'solid') return true;
  const colour = token(top.colorFamily);
  const fabric = token(top.fabric);
  return !!colour && COLOURS.has(colour) && !NEUTRALS.has(colour) &&
    colour === token(bottom.colorFamily) && !!fabric && fabric !== 'unknown' &&
    fabric === token(bottom.fabric);
}

/** Only complete, confirmed two-member top/bottom groups are composite items. */
export function confirmedCoOrdPairs(
  selected: readonly WardrobeItem[], groups: readonly GarmentGroup[],
): [WardrobeItem, WardrobeItem][] {
  const used = new Set<string>();
  const pairs: [WardrobeItem, WardrobeItem][] = [];
  for (const group of [...groups].sort((a, b) => a.id.localeCompare(b.id))) {
    if (group.relationshipType !== 'coordinated_set' ||
        group.confirmationStatus !== 'user_confirmed' || group.members.length !== 2) continue;
    const members = group.members.map(member => selected.find(item => item.id === member.garmentId));
    if (members.some(item => !item || used.has(item.id))) continue;
    const pair = selectedCoOrdPair(members as WardrobeItem[]);
    if (!pair) continue;
    pairs.push(pair);
    pair.forEach(item => used.add(item.id));
  }
  return pairs;
}
