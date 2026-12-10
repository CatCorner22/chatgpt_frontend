import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { flushRouterDrafts } from "@/hooks/useDraftExitSave";
import { QualityWorkbench } from "@/components/QualityWorkbench";

vi.mock("@/components/AppHeader", () => ({
  AppHeader: () => <header>Focus</header>,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));
afterEach(cleanup);

describe("quality workbench evidence", () => {
  it("counts a mismatched brief and skips an unrequested copy check", async () => {
    render(<QualityWorkbench />);
    const report = {
      kind: "north-star-browser-audit",
      version: 1,
      target: "file:///book.html",
      entryHtml: { bytes: 42, sha256: "a".repeat(64) },
      startedAt: "2026-12-10T18:00:00Z",
      scenarios: [
        {
          id: "tablet-768",
          label: "Tablet",
          viewport: { width: 768, height: 900 },
          preferences: {},
          findings: [],
          screenshots: {},
        },
      ],
      summary: { scenarioCount: 1, failureCount: 0, unknownCount: 0 },
      limitations: [],
      frozenFile: [
        {
          id: "task-fact",
          status: "fails",
          measured: "The repair price changed.",
        },
      ],
      frozenFileEvidence: {
        version: 2,
        scope: "authored-first-page",
        scenarioId: "tablet-768",
        htmlSha256: "a".repeat(64),
        expectedContentSha256: "b".repeat(64),
      },
    };
    const upload = (data: unknown) => {
      const json = JSON.stringify(data);
      const file = new File([json], "report.json");
      Object.defineProperty(file, "text", { value: async () => json });
      fireEvent.change(screen.getByLabelText("Browser audit JSON file"), {
        target: { files: [file] },
      });
    };
    upload(report);
    expect(await screen.findByRole("heading", { name: "Approved copy comparison" })).toBeVisible();
    expect(screen.getByText(/The repair price changed/)).toBeVisible();
    expect(screen.getByText(/1 finding needs attention/)).toBeVisible();
    expect(screen.getByLabelText("Compare approved copy JSON")).toBeInTheDocument();
    const measured = "No independent owner content was supplied.";
    upload({
      ...report,
      frozenFile: [{ id: "task-fact", status: "could-not-measure", measured }],
      frozenFileEvidence: { ...report.frozenFileEvidence, expectedContentSha256: null },
    });
    expect(await screen.findByText(measured, { exact: false })).toBeVisible();
    const comparison = within(screen.getByRole("region", { name: "Approved copy comparison" }));
    expect(comparison.getByText("Not applicable.")).toBeVisible();
    expect(screen.getByText(/0 findings need attention · 0 not measured/)).toBeVisible();
    expect(screen.queryByLabelText("Compare approved copy JSON")).toBeNull();
  });
  it("finds static sample defects without pretending layout checks ran", () => {
    render(<QualityWorkbench />);
    fireEvent.click(screen.getByRole("button", { name: "Flawed sample" }));
    expect(screen.getByRole("heading", { name: "3 findings to work through." })).toBeTruthy();
    expect(screen.getByText("Native autoplay attribute present")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Not measured 7/ })).toBeTruthy();
    expect(screen.queryByText(/1600px content/)).toBeNull();
  });
  it("protects pasted HTML on departure without storing the source or blocking a sample", () => {
    const writes = vi.spyOn(Storage.prototype, "setItem");
    try {
      render(<QualityWorkbench />);
      fireEvent.click(screen.getByRole("button", { name: "Reference sample" }));
      expect(flushRouterDrafts()).toBe(true);
      fireEvent.change(screen.getByLabelText("Page HTML"), {
        target: { value: "<p>Private draft</p>" },
      });
      expect(flushRouterDrafts()).toBe(false);
      expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(false);
      expect(writes).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Clear" }));
      expect(flushRouterDrafts()).toBe(true);
    } finally {
      writes.mockRestore();
    }
  });

  it("keeps a private page in the editor when someone studies a sample", () => {
    render(<QualityWorkbench />);
    const editor = screen.getByLabelText("Page HTML");
    const mine = "<main><h1>Saturday pottery classes</h1></main>";
    fireEvent.change(editor, { target: { value: mine } });
    fireEvent.click(screen.getByRole("button", { name: "Check this HTML" }));
    fireEvent.click(screen.getByRole("button", { name: "Flawed sample" }));
    expect(editor).toHaveValue(mine);
    expect(screen.getByRole("heading", { name: "3 findings to work through." })).toBeVisible();
    expect(flushRouterDrafts()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Reference sample" }));
    expect(editor).toHaveValue(mine);
    fireEvent.click(screen.getByRole("button", { name: "Check this HTML" }));
    expect(screen.getByText(/Your page · Static markup only/)).toBeVisible();
  });

  it("only shares repairs and receipts for the version that was checked", () => {
    render(<QualityWorkbench />);
    fireEvent.click(screen.getByRole("button", { name: "Flawed sample" }));
    fireEvent.change(screen.getByLabelText("Page HTML"), {
      target: { value: "<main><h1>Saturday pottery classes</h1></main>" },
    });
    expect(screen.getByRole("button", { name: "Download receipt" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Copy repairs" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Check changes" }));
    expect(screen.getByRole("button", { name: "Download receipt" })).toBeEnabled();
  });

  it("identifies stale results and clears the editor and receipt together", () => {
    render(<QualityWorkbench />);
    fireEvent.click(screen.getByRole("button", { name: "Reference sample" }));
    expect(
      screen.getByRole("heading", {
        name: "No defects found by these static checks.",
      }),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Page HTML"), {
      target: { value: "<p>A new page</p>" },
    });
    expect(
      screen.getByText("The HTML changed. These results describe the previous version."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect((screen.getByLabelText("Page HTML") as HTMLTextAreaElement).value).toBe("");
    expect(screen.queryByText("Your inspection receipt")).toBeNull();
  });
});
