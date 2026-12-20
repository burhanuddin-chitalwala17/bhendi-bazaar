import { ALLOWED_IMAGE_TYPES } from "@server/catalog/image-paths";

/** A batch photo is shrunk on the phone before it is kept or sent: about 0.5 MB each (bulk-photo-drop D2). */
export const SHRINK_EDGE = 1600;
export const SHRINK_QUALITY = 0.8;

/** The size a picture takes when its long edge is held to `edge`; never larger than it was. */
export function fitWithin(width: number, height: number, edge: number = SHRINK_EDGE): { width: number; height: number } {
  const scale = Math.min(1, edge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const baseName = (name: string) => name.replace(/\.[^.]*$/, "") || "photo";

async function encode(bitmap: ImageBitmap, width: number, height: number): Promise<Blob | null> {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, width, height);
    return await canvas.convertToBlob({ type: "image/jpeg", quality: SHRINK_QUALITY });
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(bitmap, 0, 0, width, height);
  return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", SHRINK_QUALITY));
}

/**
 * The picked file as a JPEG at a 1,600-pixel long edge, quality 0.8. A file the browser cannot decode is returned as
 * picked when it is a type we store, and is null (left out) otherwise.
 */
export async function shrinkPhoto(file: File): Promise<File | null> {
  const storable = (ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return storable ? file : null;
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const blob = await encode(bitmap, width, height);
    if (!blob) return storable ? file : null;
    if (storable && width === bitmap.width && blob.size >= file.size) return file;
    return new File([blob], `${baseName(file.name)}.jpg`, { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}
