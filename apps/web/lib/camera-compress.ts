/**
 * Client-side camera capture & image compression utility.
 * Downsamples high-resolution mobile photos (5-15MB) into lightweight JPEG/WebP data URLs (<200KB)
 * for rapid, reliable upload over low-bandwidth mobile connections.
 */

export type CompressOptions = {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  mimeType?: "image/jpeg" | "image/webp";
};

const DEFAULT_MAX_WIDTH = 1280;
const DEFAULT_MAX_HEIGHT = 1280;
const DEFAULT_QUALITY = 0.8;
const DEFAULT_MIME: "image/jpeg" = "image/jpeg";

/**
 * Calculates new aspect-ratio preserving dimensions within bounding box.
 */
export function calculateDimensions(
  width: number,
  height: number,
  maxWidth = DEFAULT_MAX_WIDTH,
  maxHeight = DEFAULT_MAX_HEIGHT,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: Math.max(1, maxWidth), height: Math.max(1, maxHeight) };
  }

  let newWidth = width;
  let newHeight = height;

  if (newWidth > maxWidth) {
    newHeight = Math.round((newHeight * maxWidth) / newWidth);
    newWidth = maxWidth;
  }

  if (newHeight > maxHeight) {
    newWidth = Math.round((newWidth * maxHeight) / newHeight);
    newHeight = maxHeight;
  }

  return { width: Math.max(1, newWidth), height: Math.max(1, newHeight) };
}

/**
 * Compresses an image File or Blob in the browser using HTML Canvas.
 */
export async function compressImageFile(file: File | Blob, options: CompressOptions = {}): Promise<string> {
  const maxWidth = options.maxWidth ?? DEFAULT_MAX_WIDTH;
  const maxHeight = options.maxHeight ?? DEFAULT_MAX_HEIGHT;
  const quality = options.quality ?? DEFAULT_QUALITY;
  const mimeType = options.mimeType ?? DEFAULT_MIME;

  // If running in a non-browser environment (e.g. Node / SSR), fallback safely
  if (typeof window === "undefined" || typeof document === "undefined") {
    return "data:image/jpeg;base64,";
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Failed to decode image data"));
      img.onload = () => {
        const { width, height } = calculateDimensions(img.width, img.height, maxWidth, maxHeight);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Failed to initialize canvas 2D context"));
          return;
        }

        // Draw and compress
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL(mimeType, quality);
        resolve(dataUrl);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
