// What an uploaded file really is, read from its first bytes. The name and type
// sent by the browser are only claims.
export type Detected = { kind: 'photo' | 'clip'; ext: string; mime: string };

export const MAX_PHOTO_BYTES = 25 * 1024 * 1024;
export const MAX_CLIP_BYTES = 95 * 1024 * 1024; // the page says so too, from lib/upload-limits.ts

export function detectFile(b: Buffer): Detected | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: 'photo', ext: 'jpg', mime: 'image/jpeg' };
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { kind: 'photo', ext: 'png', mime: 'image/png' };
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP')
    return { kind: 'photo', ext: 'webp', mime: 'image/webp' };
  if (b.toString('latin1', 4, 8) === 'ftyp') {
    const brand = b.toString('latin1', 8, 12);
    if (brand.startsWith('avif')) return { kind: 'photo', ext: 'avif', mime: 'image/avif' };
    if (/^(heic|heix|hevc|mif1|msf1)/.test(brand)) return null; // browsers cannot show HEIC
    return brand === 'qt  '
      ? { kind: 'clip', ext: 'mov', mime: 'video/quicktime' }
      : { kind: 'clip', ext: 'mp4', mime: 'video/mp4' };
  }
  if (b.readUInt32BE(0) === 0x1a45dfa3) return { kind: 'clip', ext: 'webm', mime: 'video/webm' };
  return null;
}

/** Returns the detected type, or a message for the person uploading. */
export function checkUpload(b: Buffer): Detected | { error: string } {
  const found = detectFile(b);
  if (!found) return { error: 'Use a JPG, PNG, WebP or AVIF photo, or an MP4, MOV or WebM video.' };
  const max = found.kind === 'photo' ? MAX_PHOTO_BYTES : MAX_CLIP_BYTES;
  if (b.length > max) return { error: `File is too large. The limit is ${max / 1024 / 1024} MB.` };
  return found;
}
