export function inferWeight(fabric: string | null | undefined): 'light' | 'mid' | 'heavy' | undefined {
  if (!fabric) return undefined;
  if (['wool', 'cashmere', 'leather', 'velvet', 'tweed', 'suede'].includes(fabric)) return 'heavy';
  if (['silk', 'satin', 'linen', 'lace', 'chiffon'].includes(fabric)) return 'light';
  return 'mid';
}
