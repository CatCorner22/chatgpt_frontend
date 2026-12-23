import { afterEach, expect, it, vi } from "vitest";
import { isPhotoSource, preparePhoto, validatePhoto } from "../../personal-workbench/photo";

afterEach(() => vi.unstubAllGlobals());

// Minimal headers, deliberately missing the image scan. A matching signature
// is enough to exercise the outer guard, never a substitute for decoding.
function hex(data: string) {
  return Uint8Array.from(data.match(/[0-9a-f]{2}/g)!, (pair) => Number.parseInt(pair, 16));
}
function jpeg(w: number, h: number) {
  const bytes = hex("ffd8 ffe0 0006 00000000 ffc0 000b 08 0000 0000 01 011100 ffd9");
  const frame = new DataView(bytes.buffer);
  frame.setUint16(15, h);
  frame.setUint16(17, w);
  return bytes;
}
function url(bytes: Uint8Array) {
  return "data:image/jpeg;base64," + btoa(String.fromCharCode(...bytes));
}
function photo(bytes: Uint8Array) {
  return { size: bytes.length, arrayBuffer: async () => bytes.buffer } as File;
}

it("accepts only bounded JPEG data URLs, without extra HTML or external references", () => {
  const src = url(jpeg(24, 36));
  expect(isPhotoSource(src)).toBe(true);
  for (const bad of [
    null,
    [],
    {},
    "https://example.com/picture.jpg",
    "data:image/svg+xml;base64,PHN2Zy8+",
    src + '" alt="',
    src + " ",
    src.slice(0, -4),
    src.replace("jpeg", "png"),
    src.replace("/9j/", "/9j/" + "A".repeat(600000)),
  ])
    expect(isPhotoSource(bad)).toBe(false);
});

it("rejects unrecognized bytes and excessive dimensions before allocating a bitmap", async () => {
  const decode = vi.fn();
  vi.stubGlobal("createImageBitmap", decode);
  const svg = new TextEncoder().encode('<svg width="12" height="12"></svg>');
  await expect(preparePhoto(photo(svg))).rejects.toThrow(/JPEG/);
  await expect(preparePhoto(photo(jpeg(9000, 5000)))).rejects.toThrow(/megapixels/);
  await expect(preparePhoto(photo(jpeg(18000, 1)))).rejects.toThrow(/16,384/);
  await expect(preparePhoto(photo(jpeg(0, 100)))).rejects.toThrow(/JPEG/);
  const read = vi.fn();
  await expect(
    preparePhoto({ size: 10 * 1024 * 1024 + 1, arrayBuffer: read } as unknown as File),
  ).rejects.toThrow(/10 MB/);
  expect(read).not.toHaveBeenCalled();
  await expect(validatePhoto(url(jpeg(1601, 800)))).rejects.toThrow(/saved photo/);
  expect(decode).not.toHaveBeenCalled();
});

it("uses the PNG and WebP image headers before decoding", async () => {
  const decode = vi.fn();
  vi.stubGlobal("createImageBitmap", decode);
  const png = hex("89504e47 0d0a1a0a 0000000d 49484452 00002000 00002000");
  await expect(preparePhoto(photo(png))).rejects.toThrow(/megapixels/);
  const webp = hex("52494646 16000000 57454250 56503858 0a000000 00000000 ff1f00 ff1f00");
  await expect(preparePhoto(photo(webp))).rejects.toThrow(/megapixels/);
  expect(decode).not.toHaveBeenCalled();
});

it("requires the saved photo to decode at its advertised dimensions and releases the bitmap", async () => {
  const close = vi.fn();
  const decode = vi
    .fn()
    .mockRejectedValueOnce(new Error("corrupt"))
    .mockResolvedValueOnce({ width: 480, height: 999, close })
    .mockResolvedValueOnce({ width: 480, height: 640, close });
  vi.stubGlobal("createImageBitmap", decode);
  const src = url(jpeg(640, 480));
  await expect(validatePhoto(src)).rejects.toThrow(/saved photo/);
  await expect(validatePhoto(src)).rejects.toThrow(/saved photo/);
  await expect(validatePhoto(src)).resolves.toBeUndefined();
  expect(close).toHaveBeenCalledTimes(2);
  expect(decode).toHaveBeenCalledWith(expect.any(Blob), { imageOrientation: "from-image" });
});
