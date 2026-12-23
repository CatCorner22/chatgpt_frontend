const jpegPrefix = "data:image/jpeg;base64,";
const maxEncoded = 600_000;
const maxSide = 1600;
const invalid = "Choose a readable JPEG, PNG, or WebP photo.";
const invalidProject = "The saved photo is damaged or too large. Try another project file.";

// A fast rendering boundary for restored drafts. Never put a URL from a
// project or browser storage into an image element without this check.
export function isPhotoSource(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    value.length > jpegPrefix.length + maxEncoded ||
    !value.startsWith(jpegPrefix + "/9j/")
  )
    return false;
  const data = value.slice(jpegPrefix.length);
  if (data.length < 8 || data.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return false;
  const end = data.slice(-8);
  const bytes = atob(end);
  return bytes.endsWith("\xff\xd9") && btoa(bytes) === end;
}

// Check dimensions before asking the browser to allocate a decoded bitmap.
// The browser still verifies the bitstream and handles EXIF orientation.
function dimensions(bytes: ArrayBuffer) {
  const v = new DataView(bytes);
  if (v.byteLength < 24) throw new Error(invalid);
  const signature = v.getUint32(0);
  if (
    signature === 0x89504e47 &&
    v.getUint32(4) === 0x0d0a1a0a &&
    v.getUint32(8) === 13 &&
    v.getUint32(12) === 0x49484452
  ) {
    return { type: "image/png", width: v.getUint32(16), height: v.getUint32(20) };
  }
  if (signature === 0x52494646 && v.getUint32(8) === 0x57454250 && v.byteLength >= 30) {
    const format = v.getUint32(12);
    const type = "image/webp";
    if (format === 0x56503858) {
      // VP8X, 24-bit little-endian dimensions
      const size = (i: number) => 1 + v.getUint16(i, true) + v.getUint8(i + 2) * 65536;
      return { type, width: size(24), height: size(27) };
    }
    if (format === 0x5650384c && v.getUint8(20) === 0x2f) {
      // VP8L
      const packed = v.getUint32(21, true);
      return { type, width: (packed & 0x3fff) + 1, height: ((packed >>> 14) & 0x3fff) + 1 };
    }
    if (format === 0x56503820 && v.getUint32(22) % 0x1000000 === 0x9d012a) {
      // VP8
      return {
        type,
        width: v.getUint16(26, true) & 0x3fff,
        height: v.getUint16(28, true) & 0x3fff,
      };
    }
  }
  if (v.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 8 < v.byteLength && v.getUint8(i++) === 0xff) {
      while (i + 8 < v.byteLength && v.getUint8(i) === 0xff) i++;
      if (i + 8 >= v.byteLength) break;
      const marker = v.getUint8(i++);
      const length = v.getUint16(i);
      if (length < 2 || i + length > v.byteLength || marker === 0xda || marker === 0xd9) break;
      // Start of frame, including progressive JPEG.
      if (marker >= 0xc0 && marker <= 0xc2 && length >= 8)
        return { type: "image/jpeg", width: v.getUint16(i + 5), height: v.getUint16(i + 3) };
      i += length;
    }
  }
  throw new Error(invalid);
}

async function decode(bytes: ArrayBuffer, saved: boolean) {
  const { width, height, type } = dimensions(bytes);
  if (!width || !height) throw new Error(invalid);
  if (saved && (type !== "image/jpeg" || Math.max(width, height) > maxSide))
    throw new Error(invalidProject);
  if (Math.max(width, height) > 16384 || width * height > 40_000_000)
    throw new Error("Choose a photo up to 40 megapixels and 16,384 pixels on each side.");
  try {
    const image = await createImageBitmap(new Blob([bytes], { type }), {
      imageOrientation: "from-image",
    });
    if (
      Math.max(image.width, image.height) !== Math.max(width, height) ||
      image.width * image.height !== width * height
    ) {
      image.close();
      throw new Error(invalid);
    }
    return image;
  } catch {
    throw new Error(invalid);
  }
}

export async function validatePhoto(src: string): Promise<void> {
  if (!isPhotoSource(src)) throw new Error(invalidProject);
  try {
    const decoded = atob(src.slice(jpegPrefix.length));
    const bytes = new Uint8Array(decoded.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = decoded.charCodeAt(i);
    (await decode(bytes.buffer, true)).close();
  } catch {
    throw new Error(invalidProject);
  }
}

function encode(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob?.type === "image/jpeg" ? resolve(blob) : reject(new Error(invalid))),
      "image/jpeg",
      quality,
    );
  });
}

function asDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      isPhotoSource(reader.result) ? resolve(reader.result) : reject(new Error(invalid));
    reader.onerror = () => reject(new Error(invalid));
    reader.readAsDataURL(blob);
  });
}

export async function preparePhoto(file: File): Promise<string> {
  if (!file.size) throw new Error(invalid);
  if (file.size > 10 * 1024 * 1024) throw new Error("Choose a photo no larger than 10 MB.");
  const bytes = await file.arrayBuffer().catch(() => {
    throw new Error("Couldn’t read this photo. Choose it again.");
  });
  const image = await decode(bytes, false);
  const canvas = document.createElement("canvas");
  try {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error(invalid);
    const longest = Math.max(image.width, image.height);
    // Only export pixels. Re-encoding also removes the original file's
    // location, camera metadata and file name. Avoid enlarging small photos.
    const budget = (maxEncoded * 3) / 4;
    let side = Math.min(maxSide, longest);
    for (let pass = 0; pass < 5; pass++) {
      canvas.width = Math.max(1, Math.round((image.width * side) / longest));
      canvas.height = Math.max(1, Math.round((image.height * side) / longest));
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await encode(canvas, pass === 0 ? 0.88 : 0.8);
      if (blob.size <= budget) return await asDataUrl(blob);
      side = Math.max(1, Math.floor(side * 0.9 * Math.sqrt(budget / blob.size)));
    }
  } catch {
    throw new Error("Couldn’t prepare this photo. Try a smaller JPEG, PNG, or WebP.");
  } finally {
    image.close();
    canvas.width = canvas.height = 0;
  }
  throw new Error("Choose a smaller photo to fit this project.");
}
