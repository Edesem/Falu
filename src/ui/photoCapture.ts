/** The view registers how to take a picture; the photo mode panel asks for one. Kept apart so the panel never touches three.js. */
let capture: ((fileName: string) => void) | null = null;

export function setPhotoCapture(fn: ((fileName: string) => void) | null): void {
  capture = fn;
}

export function takePhoto(fileName: string): void {
  capture?.(fileName);
}
