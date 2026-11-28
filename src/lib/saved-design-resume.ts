import { focusLocalStorage, getBrowserOwnerId } from "./browser-storage";
import { inspectLibrary, LIBRARY_KEY, libraryMatchesDraft, type LibraryEntry } from "./library";
import { PAGE_COMPOSITIONS } from "./page-compositions";
import { STUDIO_KEY } from "./studio-draft-storage";
import { studioHistoryNeedsRecovery } from "./studio-recovery";
import { migrate, type State } from "./studio-state";

export function savedDesignLabel(entry: LibraryEntry, draft: State) {
  const title = entry.title.trim() || draft.content?.brand.trim() || "Untitled design";
  const layout = PAGE_COMPOSITIONS.find((item) => item.id === draft.page.composition);
  const detail =
    draft.integration === "existing"
      ? "Existing project"
      : draft.purpose.experience === "app"
        ? "App design"
        : `${layout!.title} layout`;
  return { title, detail };
}

export function readSavedDesignSnapshot(raw?: string | null) {
  try {
    const draftRaw = raw === undefined ? focusLocalStorage.getItem(STUDIO_KEY) : raw;
    if (!draftRaw) return null;
    const parsed = JSON.parse(draftRaw);
    if (studioHistoryNeedsRecovery(parsed)) return null;
    const draft = migrate(parsed);
    if (!draft.libraryId || !draft.content || !draft.tokens) return null;
    // Inspection is read-only: returning to the Garden must never repair or rewrite a library.
    const library = inspectLibrary(focusLocalStorage.getItem(LIBRARY_KEY));
    if (library.needsRecovery) return null;
    const entry = library.entries.find((entry) => entry.id === draft.libraryId);
    if (!entry || !libraryMatchesDraft(entry, draft)) return null;
    return {
      draft,
      entry,
      saved: { ...savedDesignLabel(entry, draft), raw: draftRaw, owner: getBrowserOwnerId() },
    };
  } catch {
    return null;
  }
}

export function readSavedDesign() {
  return readSavedDesignSnapshot()?.saved ?? null;
}

type SavedDesign = NonNullable<ReturnType<typeof readSavedDesign>>;

export function matchesSavedDesign(expected: SavedDesign, current: SavedDesign | null) {
  return (
    current?.raw === expected.raw &&
    current.owner === expected.owner &&
    current.title === expected.title
  );
}

export function watchSavedDesign(refresh: () => void) {
  const storage = (event: StorageEvent) => {
    if (event.key === null || event.key.endsWith(STUDIO_KEY) || event.key.endsWith(LIBRARY_KEY))
      refresh();
  };
  window.addEventListener("storage", storage);
  window.addEventListener("pageshow", refresh);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener("pageshow", refresh);
  };
}

declare module "@tanstack/history" {
  interface HistoryState {
    focusGardenResume?: string;
  }
}

// Keep the confirmed draft bytes in this document. Only a one-use ticket goes into browser history.
let pending: { ticket: string; saved: SavedDesign } | null = null;
export function requestSavedDesign(saved: SavedDesign) {
  const ticket = crypto.randomUUID();
  pending = { ticket, saved };
  return { focusGardenResume: ticket };
}

export function takeSavedDesign(ticket: unknown) {
  if (!pending || pending.ticket !== ticket) return null;
  const { saved } = pending;
  pending = null;
  return saved;
}
