import { supabase } from '@/lib/supabase';

export const AVATAR_BUCKET = 'avatars';
export const AVATAR_CACHE_CONTROL = '31536000';
export const AVATAR_OUTPUT_SIZE = 512;
export const AVATAR_MAX_INPUT_BYTES = 10 * 1024 * 1024; // 10 MiB raw phone photo
export const AVATAR_MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MiB (matches bucket file_size_limit)
export const AVATAR_ACCEPT_ATTR = 'image/jpeg,image/png,image/webp';
const AVATAR_LIST_PAGE_SIZE = 100;

const ALLOWED_INPUT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export interface ProcessedAvatar {
  blob: Blob;
  contentType: 'image/webp' | 'image/jpeg';
  extension: 'webp' | 'jpg';
}

export interface SquareCrop {
  sx: number;
  sy: number;
  sSize: number;
}

/**
 * Validate a user-selected image file before attempting canvas decoding or upload.
 * Returns null if valid, or a user-friendly error message.
 */
export function validateAvatarFile(file: File): string | null {
  const normalizedType = file.type.toLowerCase().trim();
  if (!ALLOWED_INPUT_MIME_TYPES.has(normalizedType)) {
    return 'Please choose a JPG, PNG, or WebP image.';
  }
  if (file.size <= 0) {
    return 'The selected image file is empty.';
  }
  if (file.size > AVATAR_MAX_INPUT_BYTES) {
    return 'Please choose an image smaller than 10 MB.';
  }
  return null;
}

/**
 * Compute centered square crop coordinates for an image of arbitrary aspect ratio.
 */
export function computeSquareCrop(width: number, height: number): SquareCrop {
  const sSize = Math.min(width, height);
  const sx = Math.floor((width - sSize) / 2);
  const sy = Math.floor((height - sSize) / 2);
  return { sx, sy, sSize };
}

function generateUniqueId(): string {
  if (typeof crypto !== 'undefined') {
    if (typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Build an immutable, unguessable storage object path scoped to the user's folder.
 */
export function buildAvatarObjectPath(userId: string, extension: 'webp' | 'jpg'): string {
  return `${userId}/${generateUniqueId()}.${extension}`;
}

/**
 * Extract the bucket-relative object path from a Supabase public avatar URL.
 * Returns null for external URLs, empty values, or malformed paths.
 */
export function extractAvatarStoragePath(avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl || typeof avatarUrl !== 'string') return null;
  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;

  // Reject path traversal segments before URL normalization collapses them
  const rawAfterMarker = avatarUrl.includes(marker)
    ? (avatarUrl.slice(avatarUrl.indexOf(marker) + marker.length).split(/[?#]/)[0] ?? '')
    : '';
  if (/(?:^|\/)\.\.(?:\/|$)|%2e%2e/i.test(rawAfterMarker)) {
    return null;
  }

  let pathname: string;
  try {
    pathname = new URL(avatarUrl).pathname;
  } catch {
    const idx = avatarUrl.indexOf(marker);
    if (idx === -1) return null;
    pathname = avatarUrl.slice(idx).split(/[?#]/)[0] ?? '';
  }

  const markerIndex = pathname.indexOf(marker);
  if (markerIndex === -1) return null;

  const rawPath = pathname.slice(markerIndex + marker.length);
  if (!rawPath) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null;
  }

  if (
    !decoded ||
    decoded.startsWith('/') ||
    decoded.includes('..') ||
    decoded.split('/').length < 2
  ) {
    return null;
  }

  return decoded;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function loadImageSource(
  file: File
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => {
        if (typeof bitmap.close === 'function') {
          bitmap.close();
        }
      },
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Center-crop and resize an avatar image to a 512x512 WebP (or JPEG fallback).
 * Re-encoding through canvas also strips EXIF/GPS metadata for privacy.
 */
export async function processAvatarImage(
  file: File,
  options?: { size?: number; quality?: number }
): Promise<ProcessedAvatar> {
  const validationError = validateAvatarFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const size = options?.size ?? AVATAR_OUTPUT_SIZE;
  const quality = options?.quality ?? 0.85;

  const { source, width, height, cleanup } = await loadImageSource(file);

  try {
    if (width <= 0 || height <= 0) {
      throw new Error('Could not determine image dimensions.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is not supported in this browser.');
    }

    const { sx, sy, sSize } = computeSquareCrop(width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, sx, sy, sSize, sSize, 0, 0, size, size);

    let blob = await canvasToBlob(canvas, 'image/webp', quality);
    let contentType: 'image/webp' | 'image/jpeg' = 'image/webp';
    let extension: 'webp' | 'jpg' = 'webp';

    // Some browsers fall back to image/png when WebP canvas encoding is unavailable
    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', Math.min(0.9, quality + 0.03));
      contentType = 'image/jpeg';
      extension = 'jpg';
    }

    if (!blob) {
      throw new Error('Could not compress the selected image.');
    }

    if (blob.size > AVATAR_MAX_UPLOAD_BYTES) {
      const retryBlob = await canvasToBlob(canvas, contentType, 0.72);
      if (retryBlob) {
        blob = retryBlob;
      }
    }

    if (blob.size > AVATAR_MAX_UPLOAD_BYTES) {
      throw new Error('Compressed image still exceeds the 2 MB limit. Try a different photo.');
    }

    return { blob, contentType, extension };
  } finally {
    cleanup();
  }
}

async function collectAvatarObjectPaths(prefix: string): Promise<string[]> {
  const paths: string[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase.storage.from(AVATAR_BUCKET).list(prefix, {
      limit: AVATAR_LIST_PAGE_SIZE,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });

    if (error) {
      throw new Error(error.message || 'Failed to list stored avatar files.');
    }

    const entries = data ?? [];
    if (entries.length === 0) break;

    for (const entry of entries) {
      if (!entry.name) continue;
      const fullPath = `${prefix}/${entry.name}`;
      if (entry.id === null) {
        const nested = await collectAvatarObjectPaths(fullPath);
        paths.push(...nested);
      } else {
        paths.push(fullPath);
      }
    }

    if (entries.length < AVATAR_LIST_PAGE_SIZE) break;
    offset += AVATAR_LIST_PAGE_SIZE;
  }

  return paths;
}

/**
 * Permanently delete every file in the user's avatars storage folder via the Storage API.
 */
export async function deleteAllUserAvatars(
  userId: string,
  currentAvatarUrl?: string | null
): Promise<number> {
  const pathSet = new Set<string>(await collectAvatarObjectPaths(userId));
  const currentPath = extractAvatarStoragePath(currentAvatarUrl);
  if (currentPath && currentPath.startsWith(`${userId}/`)) {
    pathSet.add(currentPath);
  }

  const allPaths = Array.from(pathSet);
  for (let i = 0; i < allPaths.length; i += AVATAR_LIST_PAGE_SIZE) {
    const batch = allPaths.slice(i, i + AVATAR_LIST_PAGE_SIZE);
    const { error } = await supabase.storage.from(AVATAR_BUCKET).remove(batch);
    if (error) {
      throw new Error(error.message || 'Failed to delete stored avatar files.');
    }
  }

  return allPaths.length;
}
