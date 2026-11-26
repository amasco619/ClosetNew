export function runWearLogUndo(
  entryId: string,
  haptic: () => Promise<unknown>,
  undo: (entryId: string) => void,
): void {
  try {
    void haptic().catch(() => {});
  } catch {
    // Optional haptics must never block undo.
  }
  undo(entryId);
}
