import { isPhotoSource } from "./photo.ts";
import type { Adjustment, Kind, Starter } from "./starter.ts";

export const projectMarker = "<!--focus-project-v1:";

// The page already contains the JPEG. Bind that copy to its caption with a
// small checksum to detect accidental edits, not to establish authorship.
function photoChecksum(src: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < src.length; i++) hash = Math.imul(hash ^ src.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

// Keep the export stable across field order and equivalent default choices.
// Base64 cannot contain "--" or angle brackets, even for markup-like titles.
export function htmlEnvelope(kind: Kind, draft: Starter, adjustment?: Adjustment) {
  const photo = draft.photo && isPhotoSource(draft.photo.src) ? draft.photo : undefined;
  const json = JSON.stringify({
    kind,
    draft: {
      title: draft.title,
      summary: draft.summary,
      entries: draft.entries,
      color: draft.color,
      design: draft.design === "Classic" ? undefined : draft.design,
      layout: draft.layout === "Flow" ? undefined : draft.layout,
      typeface: draft.typeface === "Original" ? undefined : draft.typeface,
      focal: photo ? draft.focal : undefined,
      photo: photo ? { alt: photo.alt } : undefined,
    },
    image: photo ? photoChecksum(photo.src) : undefined,
    adjustment: adjustment && { formFirst: adjustment.formFirst, compact: adjustment.compact },
  });
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return projectMarker + btoa(binary) + "-->";
}
