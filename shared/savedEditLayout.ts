export function savedEditPhotoHeight(windowHeight: number): number {
  return windowHeight <= 640 ? 96 : 150;
}
