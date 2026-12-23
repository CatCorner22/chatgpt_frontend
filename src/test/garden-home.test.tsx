import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GARDEN_STEPS, getGardenStep, type GardenStepId } from "@/lib/garden-content";
import { GARDEN_DEFAULTS, GARDEN_KEY } from "@/lib/garden-preferences";
import { gardenJourneyKey, readGardenJourney } from "@/lib/garden-journey";
import { GARDEN_FORMULA } from "@/lib/garden-formula";
import { normalizeTokens } from "@/lib/design";
import { LIBRARY_KEY } from "@/lib/library";
import { takeSavedDesign } from "@/lib/saved-design-resume";
import { takeLibraryOpenId } from "@/lib/library-open";
import { PROGRESS_KEY } from "@/lib/launch";
import { ONBOARDING_KEY } from "@/lib/onboarding";
import { STUDIO_KEY } from "@/lib/projects";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => <header>Focus navigation</header> }));
vi.mock("@tanstack/react-router", () => ({
  useBlocker: vi.fn(),
  useNavigate: () => navigate,
  Link: ({
    to,
    search,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; search?: Record<string, string> }) => (
    <a
      href={to + (search && Object.keys(search).length ? `?${new URLSearchParams(search)}` : "")}
      onClick={(event) => {
        event.preventDefault();
        navigate({ to, search });
      }}
      {...props}
    />
  ),
}));
import { GardenHome } from "@/components/GardenHome";

const protectedRecords = [
  [STUDIO_KEY, "unfinished customer design"],
  [LIBRARY_KEY, "customer library and history"],
  [ONBOARDING_KEY, JSON.stringify({ version: 1, step: 3, finished: false })],
  [PROGRESS_KEY, "recorded launch evidence"],
] as const;

function seedProtectedRecords() {
  for (const [key, value] of protectedRecords) localStorage.setItem(key, value);
}

function lessons() {
  const summary = screen.getByText(/^Learn:/).closest("summary")!;
  return { summary, details: summary.parentElement as HTMLDetailsElement };
}

function visitStep(id: GardenStepId) {
  const index = GARDEN_STEPS.findIndex((step) => step.id === id);
  const step = GARDEN_STEPS[index]!;
  fireEvent.click(screen.getByRole("button", { name: `${index + 1}. ${step.title}` }));
  return step;
}

beforeEach(() => {
  vi.stubEnv("VITE_FOCUS_HOSTED", "false");
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("Garden home", () => {
  function saveResumeFixture(name = "North Shore", composition = "journal") {
    const state = {
      content: {
        brand: "Brand from the original",
        headline: "A morning by the lake",
        sub: "",
        cta: "",
        quote: "",
        features: [],
      },
      tokens: normalizeTokens({}),
      libraryId: "original",
      page: { composition },
      stage: "rx",
    };
    localStorage.setItem(STUDIO_KEY, JSON.stringify(state));
    localStorage.setItem(
      LIBRARY_KEY,
      JSON.stringify({
        version: 1,
        entries: [
          { id: "copy", title: name, state: { ...state, libraryId: "copy" } },
          { id: "original", title: name, state },
        ],
      }),
    );
    return state;
  }

  it("names the confirmed current design across Garden stops without touching saved work", async () => {
    saveResumeFixture();
    const write = vi.spyOn(Storage.prototype, "setItem");
    const { unmount } = render(<GardenHome />);
    const resume = await screen.findByRole("button", { name: "Resume North Shore" });
    expect(resume).toHaveAccessibleDescription("Saved in this browser · Journal layout");
    fireEvent.click(resume);
    const { state } = navigate.mock.lastCall![0];
    expect(JSON.parse(takeSavedDesign(state.focusGardenResume)!.raw).libraryId).toBe("original");
    expect(takeSavedDesign(state.focusGardenResume)).toBeNull();
    expect(write).not.toHaveBeenCalled();
    visitStep("plan");
    expect(await screen.findByRole("button", { name: "Resume North Shore" })).toBeVisible();
    unmount();
    render(<GardenHome />);
    expect(await screen.findByRole("button", { name: "Resume North Shore" })).toBeVisible();
  });

  it("refreshes committed names, withdraws a conflicting save, and compares again on click", async () => {
    const original = saveResumeFixture();
    render(<GardenHome />);
    await screen.findByRole("button", { name: "Resume North Shore" });
    saveResumeFixture("Second printing");
    fireEvent(window, new StorageEvent("storage", { key: LIBRARY_KEY }));
    const resume = await screen.findByRole("button", { name: "Resume Second printing" });
    localStorage.setItem(
      STUDIO_KEY,
      JSON.stringify({ ...original, brief: "Another tab’s version" }),
    );
    navigate.mockClear();
    fireEvent.click(resume);
    expect(navigate).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /^Resume / })).not.toBeInTheDocument();
    expect(screen.getByText(/Your saved design changed/)).toBeVisible();
  });

  it.each(["missing", "damage", "denied", "broken history"])(
    "omits the cue for %s saved work without trying to repair storage",
    async (condition) => {
      const fixture = saveResumeFixture();
      if (condition === "missing") localStorage.removeItem(STUDIO_KEY);
      if (condition === "damage") localStorage.setItem(LIBRARY_KEY, "corrupt");
      if (condition === "broken history")
        localStorage.setItem(STUDIO_KEY, JSON.stringify({ ...fixture, past: [null] }));
      if (condition === "denied") {
        const getItem = Storage.prototype.getItem;
        vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key) {
          if (key === LIBRARY_KEY) throw new Error("Storage unavailable");
          return getItem.call(this, key);
        });
      }
      const write = vi.spyOn(Storage.prototype, "setItem");
      render(<GardenHome />);
      await screen.findByRole("button", { name: "Continue" });
      expect(screen.queryByRole("button", { name: /^Resume / })).not.toBeInTheDocument();
      expect(write).not.toHaveBeenCalled();
    },
  );

  it("saves a visitor goal and an approach across stops and reload without granting completion", async () => {
    seedProtectedRecords();
    const { unmount } = render(<GardenHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Open my journey brief" }));
    fireEvent.change(screen.getByLabelText("What should someone be able to do?"), {
      target: { value: "Choose a class and book it" },
    });
    visitStep("plan");
    fireEvent.change(screen.getByLabelText("Preferred approach"), {
      target: { value: "scannable-sections" },
    });
    fireEvent.change(screen.getByLabelText("What must the visitor see before they decide?"), {
      target: { value: "Class price and times" },
    });
    const saved = readGardenJourney(null);
    expect(saved.brief?.task).toBe("Choose a class and book it");
    expect(saved.brief?.decisions["plan"]).toEqual({
      choice: "scannable-sections",
      note: "Class price and times",
    });
    unmount();
    render(<GardenHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Open my journey brief" }));
    expect(screen.getByLabelText("Preferred approach")).toHaveValue("scannable-sections");
    expect(screen.getByLabelText("What must the visitor see before they decide?")).toHaveValue(
      "Class price and times",
    );
    localStorage.setItem(
      gardenJourneyKey(null),
      JSON.stringify({ ...saved.brief, task: "Edited elsewhere" }),
    );
    fireEvent.change(screen.getByLabelText("Preferred approach"), {
      target: { value: "guided-sequence" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("saved in another tab");
    expect(readGardenJourney(null).brief?.task).toBe("Edited elsewhere");
    for (const [key, value] of protectedRecords) expect(localStorage.getItem(key)).toBe(value);
  });

  it("reopens the latest saved brief from another tab and keeps its next edit", async () => {
    render(<GardenHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Open my journey brief" }));
    fireEvent.change(screen.getByLabelText("Who is this for?"), {
      target: { value: "First-time students" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Close my journey brief" }));
    const updated = { ...readGardenJourney(null).brief!, audience: "Returning students" };
    localStorage.setItem(gardenJourneyKey(null), JSON.stringify(updated));
    fireEvent.click(screen.getByRole("button", { name: "Open my journey brief" }));
    expect(screen.getByLabelText("Who is this for?")).toHaveValue("Returning students");
    fireEvent.change(screen.getByLabelText("What should someone be able to do?"), {
      target: { value: "Reserve a place" },
    });
    expect(readGardenJourney(null).brief).toMatchObject({
      audience: "Returning students",
      task: "Reserve a place",
    });
  });

  it("keeps the last readable brief available when reopening it while storage is unavailable", async () => {
    render(<GardenHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Open my journey brief" }));
    fireEvent.change(screen.getByLabelText("Who is this for?"), {
      target: { value: "Weekend students" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Close my journey brief" }));
    const getItem = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key) {
      if (key === gardenJourneyKey(null)) throw new Error("Storage unavailable");
      return getItem.call(this, key);
    });
    fireEvent.click(screen.getByRole("button", { name: "Open my journey brief" }));
    expect(screen.getByLabelText("Who is this for?")).toHaveValue("Weekend students");
    expect(screen.getByRole("alert")).toBeVisible();
  });

  it("keeps an unsaved tab's brief available after closing and reopening the panel", async () => {
    render(<GardenHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Open my journey brief" }));
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage full");
    });
    fireEvent.change(screen.getByLabelText("Who is this for?"), {
      target: { value: "Night class" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Close my journey brief" }));
    write.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "Open my journey brief" }));
    expect(screen.getByLabelText("Who is this for?")).toHaveValue("Night class");
    fireEvent.click(screen.getByRole("button", { name: "Retry saving" }));
    expect(readGardenJourney(null).brief?.audience).toBe("Night class");
  });

  it("previews only the selected website's current offers and handles its removal without changing Studio", async () => {
    const id = "class-site";
    const saveWebsite = (price: string) =>
      localStorage.setItem(
        LIBRARY_KEY,
        JSON.stringify({
          version: 1,
          entries: [
            {
              id,
              title: "Clay classes",
              state: {
                libraryId: id,
                tokens: normalizeTokens({}),
                integration: "new",
                content: {
                  brand: "Clay classes",
                  headline: "Join us",
                  sub: "",
                  cta: "Ask",
                  quote: "",
                  features: [
                    { title: "Wheel basics", body: price },
                    { title: "Glaze studio", body: "$56 at 2 pm" },
                  ],
                },
              },
            },
          ],
        }),
      );
    saveWebsite("$48 at 10 am");
    const untouched = "separate existing Studio draft";
    localStorage.setItem(STUDIO_KEY, untouched);
    localStorage.setItem(
      GARDEN_KEY,
      JSON.stringify({ ...GARDEN_DEFAULTS, step: "plan", goal: "new" }),
    );
    render(<GardenHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Open my journey brief" }));
    fireEvent.change(screen.getByLabelText("Preferred approach"), {
      target: { value: "compare-options" },
    });
    expect(screen.getByText(/Choose a saved website under/)).toBeVisible();
    fireEvent.change(screen.getByLabelText("Brief for"), { target: { value: id } });
    fireEvent.click(
      screen.getByRole("button", { name: "Copy my unassigned brief into this design" }),
    );
    const trigger = await screen.findByRole("button", { name: "Preview my options together" });
    expect(screen.queryByTitle("Your option comparison preview")).toBeNull();
    fireEvent.click(trigger);
    expect(await screen.findByTitle("Your option comparison preview")).toHaveAttribute(
      "srcdoc",
      expect.stringContaining("$48 at 10 am"),
    );
    saveWebsite("$52 at 11 am");
    fireEvent(window, new StorageEvent("storage", { key: LIBRARY_KEY }));
    await waitFor(() =>
      expect(screen.getByTitle("Your option comparison preview")).toHaveAttribute(
        "srcdoc",
        expect.stringContaining("$52 at 11 am"),
      ),
    );
    localStorage.removeItem(LIBRARY_KEY);
    fireEvent(window, new StorageEvent("storage", { key: LIBRARY_KEY }));
    expect(screen.queryByTitle("Your option comparison preview")).toBeNull();
    expect(screen.getByText(/saved website could not be read/)).toBeVisible();
    expect(localStorage.getItem(STUDIO_KEY)).toBe(untouched);
  });

  it("distinguishes same-titled designs in the brief selector and resumes the selected copy", async () => {
    const names = [
      ["morning", "Classes", "Morning sessions"],
      ["evening", "Classes", "Evening sessions"],
      ["weekend", "Classes", "Evening sessions"],
      ["news", "Seasonal news", "News from the studio"],
    ] as const;
    const entries = names.map(([id, title, headline]) => ({
      id,
      title,
      state: {
        libraryId: id,
        tokens: normalizeTokens({}),
        content: { brand: title, headline, sub: "", cta: "", quote: "", features: [] },
      },
    }));
    localStorage.setItem(LIBRARY_KEY, JSON.stringify({ version: 1, entries }));
    const view = render(<GardenHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Open my journey brief" }));
    const choices = within(screen.getByLabelText("Brief for"));
    expect(choices.getByRole("option", { name: "Seasonal news" })).toBeVisible();
    expect(choices.getByRole("option", { name: /Morning sessions/ })).toBeVisible();
    const evening = choices.getAllByRole("option", { name: /Evening sessions/ });
    expect(evening).toHaveLength(2);
    expect(evening[0]?.textContent).not.toBe(evening[1]?.textContent);
    const selected = choices.getByRole("option", { name: /Evening sessions.*weekend/ });
    fireEvent.change(screen.getByLabelText("Brief for"), {
      target: { value: (selected as HTMLOptionElement).value },
    });
    fireEvent.change(screen.getByLabelText("Who is this for?"), {
      target: { value: "Weekend students" },
    });
    expect(readGardenJourney("weekend").brief?.audience).toBe("Weekend students");
    expect(readGardenJourney("evening").brief).toBeNull();
    view.unmount();
    render(<GardenHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Open my journey brief" }));
    expect(screen.getByLabelText("Brief for")).toHaveValue("weekend");
    expect(screen.getByLabelText("Who is this for?")).toHaveValue("Weekend students");
  });

  it.each([
    ["content", "Work on the page content", null],
    ["direction", "Explore design directions", null],
    ["plan", "Arrange the page", "composition"],
    ["craft", "Explore color pairs", "palette"],
    ["craft", "Font pairs", "fonts"],
    ["craft", "Text size and emphasis", "hierarchy"],
    ["craft", "Spacing", "spacing"],
    ["craft", "Buttons and corners", "form"],
    ["behavior", "Choose button appearance", "form"],
  ] as const)(
    "routes %s / %s to the open brief's design only while it is selected",
    async (stop, name, group) => {
      const id = "chosen-design";
      localStorage.setItem(
        LIBRARY_KEY,
        JSON.stringify({
          version: 1,
          entries: [
            {
              id,
              title: "Design to review",
              state: {
                libraryId: id,
                tokens: normalizeTokens({}),
                content: {
                  brand: "Guide",
                  headline: "Seasonal activities",
                  sub: "",
                  cta: "",
                  quote: "",
                  features: [],
                },
              },
            },
          ],
        }),
      );
      render(<GardenHome />);
      fireEvent.click(await screen.findByRole("button", { name: "Open my journey brief" }));
      visitStep(stop);
      const design = screen.getByLabelText("Brief for");
      const choose = (value: string) => fireEvent.change(design, { target: { value } });
      function checkDestination(linked: boolean) {
        const action = screen.queryByRole("link", { name }) ?? screen.getByRole("button", { name });
        navigate.mockClear();
        fireEvent.click(action);
        const request = navigate.mock.calls[0]?.[0];
        expect(request?.to).toBe("/");
        expect(request.search).toEqual(
          group
            ? { view: "studio", panel: "stratosphere", group }
            : linked
              ? { view: "studio" }
              : { view: "studio", start: "existing" },
        );
        expect(takeLibraryOpenId(request.state?.focusLibraryOpen)).toBe(linked ? id : null);
      }
      choose("");
      checkDestination(false);
      choose(id);
      checkDestination(true);
      fireEvent.click(screen.getByRole("button", { name: "Close my journey brief" }));
      checkDestination(false);
      fireEvent.click(screen.getByRole("button", { name: "Open my journey brief" }));
      checkDestination(true);
    },
  );

  it("retries pending notes and preferences on exit without overwriting other Garden choices", async () => {
    const ui = render(<GardenHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Open my journey brief" }));
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage full");
    });
    fireEvent.change(screen.getByLabelText("What should someone be able to do?"), {
      target: { value: "Compare two class times" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Keep it brief" }));
    write.mockRestore();
    localStorage.setItem(GARDEN_KEY, JSON.stringify({ ...GARDEN_DEFAULTS, goal: "new" }));
    fireEvent(window, new Event("pagehide"));
    expect(readGardenJourney(null).brief?.task).toBe("Compare two class times");
    expect(JSON.parse(localStorage.getItem(GARDEN_KEY)!)).toEqual({
      ...GARDEN_DEFAULTS,
      goal: "new",
      brief: false,
    });
    const cleanWrites = vi.spyOn(Storage.prototype, "setItem");
    fireEvent(window, new Event("pagehide"));
    expect(cleanWrites).not.toHaveBeenCalled();
    ui.unmount();
    render(<GardenHome />);
    fireEvent.click(await screen.findByRole("button", { name: "Open my journey brief" }));
    expect(screen.getByLabelText("What should someone be able to do?")).toHaveValue(
      "Compare two class times",
    );
  });

  it("refuses to autosave a stale pending stop over another tab on exit", async () => {
    render(<GardenHome />);
    await screen.findByRole("button", { name: "Continue" });
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("Storage full");
    });
    visitStep("content");
    const newer = JSON.stringify({ ...GARDEN_DEFAULTS, step: "direction" });
    localStorage.setItem(GARDEN_KEY, newer);
    const leaving = new Event("beforeunload", { cancelable: true });
    fireEvent(window, leaving);
    expect(leaving.defaultPrevented).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent("Another tab changed");
    expect(localStorage.getItem(GARDEN_KEY)).toBe(newer);
  });

  it("preserves newer lesson and goal choices when an older tab moves to another stop", async () => {
    localStorage.setItem(GARDEN_KEY, JSON.stringify(GARDEN_DEFAULTS));
    render(<GardenHome />);
    await screen.findByRole("button", { name: "Continue" });
    const newer = { ...GARDEN_DEFAULTS, goal: "new", brief: false };
    localStorage.setItem(GARDEN_KEY, JSON.stringify(newer));
    visitStep("craft");
    expect(JSON.parse(localStorage.getItem(GARDEN_KEY)!)).toEqual({ ...newer, step: "craft" });
    expect(screen.getByRole("checkbox", { name: "Keep it brief" })).not.toBeChecked();
  });

  it("continues along the visible starting point when another tab saves the opposite one", async () => {
    render(<GardenHome />);
    fireEvent.click(await screen.findByRole("radio", { name: "New website" }));
    localStorage.setItem(GARDEN_KEY, JSON.stringify(GARDEN_DEFAULTS));
    expect(screen.getByRole("radio", { name: "New website" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("link", { name: "Work on the page content" })).toHaveAttribute(
      "href",
      "/?view=studio&start=website",
    );
    expect(JSON.parse(localStorage.getItem(GARDEN_KEY)!)).toMatchObject({
      goal: "existing",
      step: "content",
    });
  });

  it("updates lesson depth without overwriting another tab's saved stop or moving the visible stop", async () => {
    localStorage.setItem(GARDEN_KEY, JSON.stringify(GARDEN_DEFAULTS));
    render(<GardenHome />);
    await screen.findByRole("button", { name: "Continue" });
    localStorage.setItem(GARDEN_KEY, JSON.stringify({ ...GARDEN_DEFAULTS, step: "handoff" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Keep it brief" }));
    expect(JSON.parse(localStorage.getItem(GARDEN_KEY)!)).toEqual({
      ...GARDEN_DEFAULTS,
      step: "handoff",
      brief: false,
    });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Where do we start?");
  });

  it("keeps unsaved lesson choices on retry while preserving a newer goal from another tab", async () => {
    localStorage.setItem(GARDEN_KEY, JSON.stringify(GARDEN_DEFAULTS));
    render(<GardenHome />);
    await screen.findByRole("button", { name: "Continue" });
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Full storage");
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Keep it brief" }));
    expect(screen.getByRole("checkbox", { name: "Keep it brief" })).not.toBeChecked();
    write.mockRestore();
    localStorage.setItem(GARDEN_KEY, JSON.stringify({ ...GARDEN_DEFAULTS, goal: "new" }));
    visitStep("craft");
    expect(JSON.parse(localStorage.getItem(GARDEN_KEY)!)).toEqual({
      ...GARDEN_DEFAULTS,
      step: "craft",
      goal: "new",
      brief: false,
    });
    expect(screen.queryByText(/could not be confirmed as saved/)).not.toBeInTheDocument();
  });

  it("reads only preferences and the active draft when there is no restorable design, leaving project data intact", async () => {
    seedProtectedRecords();
    const reads = vi.spyOn(Storage.prototype, "getItem");
    const writes = vi.spyOn(Storage.prototype, "setItem");
    const removes = vi.spyOn(Storage.prototype, "removeItem");
    const clears = vi.spyOn(Storage.prototype, "clear");
    render(<GardenHome />);
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
      "Where do we start?",
    );
    expect(screen.getByRole("main")).toHaveAttribute("aria-busy", "false");
    expect(new Set(reads.mock.calls.map(([key]) => key))).toEqual(
      new Set([GARDEN_KEY, STUDIO_KEY]),
    );
    expect(writes).not.toHaveBeenCalled();
    expect(removes).not.toHaveBeenCalled();
    expect(clears).not.toHaveBeenCalled();
    for (const [key, value] of protectedRecords) expect(localStorage.getItem(key)).toBe(value);
    expect(screen.getByRole("radio", { name: /^Edit existing app or website/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Keep it brief" })).toBeChecked();
  });

  it("puts all three project starts and the direct layout shortcut before the map", async () => {
    seedProtectedRecords();
    render(<GardenHome />);
    const choices = await screen.findByRole("group", { name: "Choose a starting point" });
    const map = screen.getByRole("navigation", { name: "Garden Path steps" });
    const next = screen.getByRole("button", { name: "Continue" });
    const shortcut = screen.getByRole("link", { name: "Browse designer layouts" });
    expect(shortcut).toHaveAttribute("href", "/layouts");
    expect(shortcut).toHaveAccessibleDescription("Preview six ways to arrange a page.");
    expect(shortcut.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(choices).not.toContainElement(shortcut);
    expect(choices.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(next.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const fresh = within(choices).getByRole("radio", { name: "New website" });
    expect(within(choices).getByRole("radio", { name: "New app" })).toHaveAccessibleDescription(
      /one task/,
    );
    const existing = within(choices).getByRole("radio", { name: "Edit existing app or website" });
    expect(fresh).toHaveAccessibleDescription(/your content/);
    expect(existing).toHaveAccessibleDescription(/working features/);
    fireEvent.click(fresh);
    fireEvent.click(next);
    expect(screen.getByRole("link", { name: "Work on the page content" })).toHaveAttribute(
      "href",
      "/?view=studio&start=website",
    );
    fireEvent.click(screen.getByRole("button", { name: "Change starting point" }));
    expect(screen.getByRole("radio", { name: "New website" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Edit existing app or website" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(JSON.parse(localStorage.getItem(GARDEN_KEY)!)).toMatchObject({
      step: "content",
      goal: "existing",
    });
    for (const [key, value] of protectedRecords) expect(localStorage.getItem(key)).toBe(value);
  });

  it("walks the new app pathway and restores its place before the map", async () => {
    const ui = render(<GardenHome />);
    fireEvent.click(await screen.findByRole("radio", { name: "New app", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("link", { name: "Work on the page content" })).toHaveAttribute(
      "href",
      "/?view=studio&start=app",
    );
    expect(screen.getByRole("region", { name: "Where am I?" })).toHaveTextContent(
      "New appYou are here · Gather your contentNext stop · Arrange the page",
    );
    fireEvent.click(screen.getByRole("button", { name: "Visit next stop" }));
    ui.unmount();
    render(<GardenHome />);
    const position = await screen.findByRole("region", { name: "Where am I?" });
    expect(position).toHaveTextContent(
      "New appYou are here · Arrange the pageNext stop · Pick a visual direction",
    );
    expect(
      position.compareDocumentPosition(
        screen.getByRole("navigation", { name: "Garden Path steps" }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText(/Put the task, its controls/)).toBeVisible();
  });

  it.each(["goal", "craft"] as const)(
    "returns focus to the current %s stop when its map button is activated again",
    async (stepId) => {
      const saved = JSON.stringify({ ...GARDEN_DEFAULTS, step: stepId });
      localStorage.setItem(GARDEN_KEY, saved);
      render(<GardenHome />);
      const heading = await screen.findByRole("heading", {
        level: 1,
        name: stepId === "goal" ? "Where do we start?" : getGardenStep(stepId).title,
      });
      const map = screen.getByRole("navigation", { name: "Garden Path steps" });
      const current = within(map).getByRole("button", { current: "step" });
      current.focus();
      fireEvent.click(current);
      expect(heading).toHaveFocus();
      expect(localStorage.getItem(GARDEN_KEY)).toBe(saved);
    },
  );

  it("remembers goal and navigation choices, focuses the new heading, and writes no completion evidence", async () => {
    seedProtectedRecords();
    const writes = vi.spyOn(Storage.prototype, "setItem");
    render(<GardenHome />);
    fireEvent.click(await screen.findByRole("radio", { name: /^New website/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: GARDEN_STEPS[1]!.title })).toHaveFocus(),
    );
    visitStep("direction");
    expect(screen.getByRole("region", { name: "Where am I?" })).toHaveTextContent("New website");
    const navigation = screen.getByRole("navigation", { name: "Garden Path steps" });
    expect(within(navigation).getAllByRole("button")).toHaveLength(9);
    expect(GARDEN_STEPS.map((step) => step.id)).toEqual(
      expect.arrayContaining([
        "goal",
        "content",
        "plan",
        "direction",
        "craft",
        "behavior",
        "responsive",
        "handoff",
        "check",
      ]),
    );
    for (const [index, step] of GARDEN_STEPS.entries()) {
      const button = within(navigation).getByRole("button", {
        name: `${index + 1}. ${step.title}`,
      });
      fireEvent.click(button);
      expect(button).toHaveAttribute("aria-current", "step");
      expect(navigation.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    }
    expect(
      screen.getByRole("heading", { level: 1, name: getGardenStep("check").title }),
    ).toHaveFocus();
    expect(screen.getByText(/Visiting a stop does not mark its work as done/)).toBeVisible();
    expect(screen.queryByText(/all tests passed|ready to launch|redesign complete/i)).toBeNull();
    expect(JSON.parse(localStorage.getItem(GARDEN_KEY)!)).toEqual({
      version: 1,
      step: "check",
      goal: "website",
      brief: true,
    });
    fireEvent.click(screen.getByRole("button", { name: "Previous stop" }));
    expect(
      screen.getByRole("heading", { level: 1, name: GARDEN_STEPS.at(-2)!.title }),
    ).toHaveFocus();
    expect(writes.mock.calls.every(([key]) => key === GARDEN_KEY)).toBe(true);
    for (const [key, value] of protectedRecords) expect(localStorage.getItem(key)).toBe(value);
  });

  it.each(["goal", "direction", "plan", "handoff", "check"] as const)(
    "reopens the original saved %s step by stable ID without rewriting it",
    async (stepId) => {
      const raw = JSON.stringify({ version: 1, step: stepId, goal: "new", brief: false });
      localStorage.setItem(GARDEN_KEY, raw);
      const writes = vi.spyOn(Storage.prototype, "setItem");
      render(<GardenHome />);
      const step = getGardenStep(stepId);
      expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
        stepId === "goal" ? "Where do we start?" : step.title,
      );
      expect(screen.getByRole("checkbox", { name: "Keep it brief" })).not.toBeChecked();
      expect(lessons().details).toHaveAttribute("open");
      expect(writes).not.toHaveBeenCalled();
      expect(localStorage.getItem(GARDEN_KEY)).toBe(raw);
    },
  );

  it("restores and remembers the lesson preference across hiding, opening, steps and remounts", async () => {
    localStorage.setItem(
      GARDEN_KEY,
      JSON.stringify({ ...GARDEN_DEFAULTS, step: "direction", brief: false }),
    );
    const direction = getGardenStep("direction");
    let view = render(<GardenHome />);
    expect(await screen.findByRole("checkbox", { name: "Keep it brief" })).not.toBeChecked();
    expect(lessons().details).toHaveAttribute("open");
    expect(screen.getByText(direction.lessons[0]!.paragraphs[0]!)).toBeVisible();
    expect(screen.getByText(direction.essentials[0]!)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Hide the longer lessons" }));
    expect(screen.getByRole("checkbox", { name: "Keep it brief" })).toBeChecked();
    expect(lessons().summary).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(direction.lessons[0]!.paragraphs[0]!)).not.toBeVisible();
    expect(screen.getByText(direction.essentials[0]!)).toBeVisible();
    view.unmount();
    view = render(<GardenHome />);
    expect(lessons().details).not.toHaveAttribute("open");
    expect(screen.getByText(direction.lessons[0]!.paragraphs[0]!)).not.toBeVisible();

    fireEvent.click(lessons().summary);
    expect(lessons().summary).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("checkbox", { name: "Keep it brief" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Visit next stop" }));
    const nextStep = GARDEN_STEPS[GARDEN_STEPS.findIndex((step) => step.id === "direction") + 1]!;
    expect(screen.getByRole("heading", { level: 1, name: nextStep.title })).toHaveFocus();
    expect(screen.getByText(nextStep.lessons[0]!.paragraphs[0]!)).toBeVisible();
    view.unmount();
    render(<GardenHome />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(nextStep.title);
    expect(lessons().details).toHaveAttribute("open");
    fireEvent.click(screen.getByRole("checkbox", { name: "Keep it brief" }));
    expect(screen.getByText(nextStep.lessons[0]!.paragraphs[0]!)).not.toBeVisible();
    expect(screen.getByText(nextStep.essentials[0]!)).toBeVisible();
    expect(JSON.parse(localStorage.getItem(GARDEN_KEY)!).brief).toBe(true);
  });

  it("preserves an unreadable saved preference on mount and explains the fallback", async () => {
    const damaged = '{"version":99,"unknown":"kept for recovery"}';
    localStorage.setItem(GARDEN_KEY, damaged);
    const writes = vi.spyOn(Storage.prototype, "setItem");
    render(<GardenHome />);
    expect(await screen.findByRole("status")).toHaveTextContent(/could not be read/);
    expect(screen.getByRole("status")).toHaveTextContent(/saved copy has not been changed/);
    expect(writes).not.toHaveBeenCalled();
    expect(localStorage.getItem(GARDEN_KEY)).toBe(damaged);
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("remains usable when both preference reads and writes are denied", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage denied");
    });
    render(<GardenHome />);
    expect(await screen.findByRole("status")).toHaveTextContent(/could not be read/);
    fireEvent.click(screen.getByRole("radio", { name: /^New website/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { level: 1, name: GARDEN_STEPS[1]!.title })).toHaveFocus();
    visitStep("direction");
    expect(screen.getByRole("region", { name: "Where am I?" })).toHaveTextContent("New website");
    expect(screen.getByRole("status")).toHaveTextContent(/could not be confirmed as saved/);
    fireEvent.click(lessons().summary);
    expect(lessons().details).toHaveAttribute("open");
    expect(screen.getByRole("checkbox", { name: "Keep it brief" })).not.toBeChecked();
  });

  it.each(["denied write", "dropped write", "denied readback"] as const)(
    "keeps current choices usable and warns after a %s",
    async (failure) => {
      const before = JSON.stringify(GARDEN_DEFAULTS);
      localStorage.setItem(GARDEN_KEY, before);
      const readOriginal = localStorage.getItem.bind(localStorage);
      render(<GardenHome />);
      await screen.findByRole("checkbox", { name: "Keep it brief" });
      if (failure === "denied write")
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
          throw new Error("Storage full");
        });
      if (failure === "dropped write")
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {});
      if (failure === "denied readback")
        vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
          throw new Error("Readback denied");
        });
      fireEvent.click(screen.getByRole("radio", { name: /^New website/ }));
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(screen.getByRole("status")).toHaveTextContent(/could not be confirmed as saved/);
      visitStep("direction");
      expect(screen.getByRole("region", { name: "Where am I?" })).toHaveTextContent("New website");
      visitStep("goal");
      expect(screen.getByRole("radio", { name: /^New website/ })).toBeChecked();
      if (failure !== "denied readback") expect(readOriginal(GARDEN_KEY)).toBe(before);
    },
  );

  it("links the expanded steps to the studio, Stratosphere, quality, handoff and inspection tools", async () => {
    render(<GardenHome />);
    await screen.findByRole("button", { name: "Continue" });
    expect(screen.getByRole("link", { name: "Meet Reverie" })).toHaveAttribute("href", "/reverie");
    expect(screen.getByRole("link", { name: "Detailed walkthrough" })).toHaveAttribute(
      "href",
      "/welcome",
    );
    const destinations: Record<Exclude<GardenStepId, "goal">, string> = {
      content: "/?view=studio&start=existing",
      plan: "/?view=studio&panel=stratosphere&group=composition",
      direction: "/?view=studio&start=existing",
      craft: "/?view=studio&panel=stratosphere&group=palette",
      behavior: "/?view=studio&panel=stratosphere&group=form",
      responsive: "/quality",
      handoff: "/target",
      check: "/telescope",
    };
    const offered = new Set<string>();
    for (const step of GARDEN_STEPS) {
      if (step.id === "goal") continue;
      visitStep(step.id);
      const href = destinations[step.id];
      expect(
        screen.getByRole("link", {
          name: GARDEN_FORMULA[step.id].primaryLabel ?? step.actionLabel,
        }),
      ).toHaveAttribute("href", href);
      offered.add(href);
    }
    expect([...offered]).toEqual(
      expect.arrayContaining([
        "/?view=studio&start=existing",
        "/?view=studio&panel=stratosphere&group=palette",
        "/quality",
        "/target",
        "/telescope",
      ]),
    );
  });

  it("keeps a complete Do / Changes / Check formula and all scope warnings visible at every stop", async () => {
    seedProtectedRecords();
    render(<GardenHome />);
    await screen.findByRole("button", { name: "Continue" });
    for (const step of GARDEN_STEPS) {
      visitStep(step.id);
      const formula = GARDEN_FORMULA[step.id];
      for (const label of ["Do", "Changes", "Check"]) {
        expect(screen.getByText(label, { selector: "dt" })).toBeVisible();
      }
      for (const value of [formula.do, formula.changes, formula.check]) {
        expect(screen.getByText(value)).toBeVisible();
      }
      if (formula.scopeNote) expect(screen.getByText(formula.scopeNote)).toBeVisible();
      if (step.id !== "goal") expect(screen.getByText(step.evidenceNote)).toBeVisible();
      expect(screen.getByRole("checkbox", { name: "Keep it brief" })).toBeChecked();
      expect(screen.queryByRole("region", { name: "Design decision field notes" })).toBeNull();
      expect(document.querySelectorAll(".garden-primary")).toHaveLength(1);
    }
    for (const [key, value] of protectedRecords) expect(localStorage.getItem(key)).toBe(value);
  });

  it("offers real font, hierarchy and spacing links beside the primary palette task", async () => {
    render(<GardenHome />);
    await screen.findByRole("button", { name: "Continue" });
    visitStep("craft");
    const navigation = screen.getByRole("navigation", { name: "Other craft details" });
    for (const detail of GARDEN_FORMULA.craft.details!) {
      expect(within(navigation).getByRole("link", { name: detail.label })).toHaveAttribute(
        "href",
        `/?view=studio&panel=stratosphere&group=${detail.group}`,
      );
    }
    expect(screen.getByRole("img", { name: "Reverie reading a map" })).toHaveAttribute(
      "src",
      "/brand/reverie-map-guide.webp",
    );
    expect(screen.getByRole("img", { name: "Reverie walking with her kite" })).toHaveAttribute(
      "src",
      "/brand/reverie-kite.webp",
    );
    expect(document.querySelector(".garden-river")).toHaveAttribute(
      "src",
      "/brand/garden-river.webp",
    );
  });

  it("mounts the read-only decision guide only while lessons are open and reopens it for the current stop", async () => {
    seedProtectedRecords();
    render(<GardenHome />);
    await screen.findByRole("button", { name: "Continue" });
    expect(screen.queryByRole("region", { name: "Design decision field notes" })).toBeNull();
    fireEvent.click(lessons().summary);
    const guide = await screen.findByRole("region", { name: "Design decision field notes" });
    expect(guide).toBeVisible();
    await within(guide).findByRole("combobox");
    fireEvent.click(screen.getByRole("button", { name: "Hide the longer lessons" }));
    expect(screen.queryByRole("region", { name: "Design decision field notes" })).toBeNull();
    visitStep("craft");
    expect(screen.getByText(GARDEN_FORMULA.craft.scopeNote!)).toBeVisible();
    fireEvent.click(lessons().summary);
    expect(
      await screen.findByRole("region", { name: "Design decision field notes" }),
    ).toBeVisible();
    await screen.findByRole("combobox");
    expect(screen.getByText(GARDEN_FORMULA.craft.scopeNote!)).toBeVisible();
    for (const [key, value] of protectedRecords) expect(localStorage.getItem(key)).toBe(value);
  });

  it("uses labelled native controls and a focusable heading for keyboard access", async () => {
    render(<GardenHome />);
    const group = await screen.findByRole("group", { name: "Choose a starting point" });
    expect(group.tagName).toBe("FIELDSET");
    const radios = within(group).getAllByRole("radio");
    expect(radios).toHaveLength(3);
    for (const radio of radios) {
      expect(radio.tagName).toBe("INPUT");
      expect(radio).toHaveAttribute("name", "garden-goal");
      expect(radio).toHaveAccessibleName();
    }
    const brief = screen.getByRole("checkbox", { name: "Keep it brief" });
    expect(brief.tagName).toBe("INPUT");
    expect(brief).toHaveAccessibleDescription(/Hide the longer lessons/);
    const { summary, details } = lessons();
    expect(summary.tagName).toBe("SUMMARY");
    expect(details.tagName).toBe("DETAILS");
    expect(summary).toHaveAttribute("aria-expanded", "false");
    for (const button of screen.getAllByRole("button")) {
      expect(button.tagName).toBe("BUTTON");
      expect(button).toHaveAttribute("type", "button");
      expect(button).not.toHaveAttribute("tabindex", "-1");
    }
    expect(screen.getByRole("heading", { level: 1 })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
  });
});
