// Reads type, size and transparency from an image's header bytes (PNG, JPEG, WebP) without decoding it.
// MIME is sniffed from magic bytes, never trusted from the client (doc 06 §6.5).
export type ImageMime = "image/png" | "image/jpeg" | "image/webp";
export interface ImageInfo { mime: ImageMime; width: number; height: number; hasAlpha: boolean }

const imageInfo = (buf: unknown): ImageInfo | null => {
  if (!Buffer.isBuffer(buf) || buf.length < 32) return null;
  // PNG: IHDR width/height at 16/20, colour type at 25 (4, 6 = alpha); tRNS chunk also means transparency.
  if (buf.readUInt32BE(0) === 0x89504e47 && buf.readUInt32BE(4) === 0x0d0a1a0a) {
    const colourType = buf[25];
    return { mime: "image/png", width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), hasAlpha: colourType === 4 || colourType === 6 || buf.includes(Buffer.from("tRNS")) };
  }
  // JPEG: walk segments to the first SOFn marker. JPEG has no alpha.
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) { offset += 1; continue; }
      const marker = buf[offset + 1];
      const length = buf.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { mime: "image/jpeg", width: buf.readUInt16BE(offset + 7), height: buf.readUInt16BE(offset + 5), hasAlpha: false };
      }
      offset += 2 + length;
    }
    return null;
  }
  // WebP: RIFF....WEBP then VP8 / VP8L / VP8X.
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8X") return { mime: "image/webp", width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3), hasAlpha: Boolean(buf[20] & 0x10) };
    if (chunk === "VP8L") {
      const bits = buf.readUInt32LE(21);
      return { mime: "image/webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, hasAlpha: Boolean((bits >> 28) & 1) };
    }
    if (chunk === "VP8 ") return { mime: "image/webp", width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff, hasAlpha: false };
  }
  return null;
};

export { imageInfo };
