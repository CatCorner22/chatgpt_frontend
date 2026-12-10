import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StudioWelcome } from "@/components/StudioWelcome";

afterEach(cleanup);

function BriefForm({ onStart, busy = false }: { onStart: () => void; busy?: boolean }) {
  const [brief, setBrief] = useState("");
  return (
    <StudioWelcome
      brief={brief}
      onBrief={setBrief}
      onStart={onStart}
      busy={busy}
      error=""
      quick
      onQuick={() => {}}
      experience="website"
      onExperience={() => {}}
      integration="new"
      onIntegration={() => {}}
    />
  );
}

describe("starting a design brief", () => {
  it("explains the minimum up front and focuses an invalid brief after submission", () => {
    const onStart = vi.fn();
    render(<BriefForm onStart={onStart} />);
    const input = screen.getByRole("textbox", { name: "Your idea, in your words" });
    const start = screen.getByRole("button", { name: "Find my direction" });

    expect(input).toHaveAccessibleDescription(/at least 10 characters/i);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(start).toBeEnabled();
    start.focus();
    fireEvent.click(start);
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(/Enter your idea.*10 characters/i);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your idea");
    expect(onStart).not.toHaveBeenCalled();
  });

  it("rejects padded nine-character input and accepts ten without changing the draft", () => {
    const onStart = vi.fn();
    render(<BriefForm onStart={onStart} />);
    const input = screen.getByRole("textbox");
    const start = screen.getByRole("button", { name: "Find my direction" });
    fireEvent.change(input, { target: { value: " 123456789 " } });
    fireEvent.click(start);
    expect(onStart).not.toHaveBeenCalled();
    expect(input).toHaveFocus();
    expect(input).toHaveAccessibleDescription(/Add more detail.*10 characters/i);

    fireEvent.change(input, { target: { value: " 1234567890 " } });
    expect(input).toHaveValue(" 1234567890 ");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(start);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("lets a user recover with a suggested idea and blocks duplicate work while busy", () => {
    const onStart = vi.fn();
    const { rerender } = render(<BriefForm onStart={onStart} />);
    fireEvent.click(screen.getByRole("button", { name: "Find my direction" }));
    fireEvent.click(screen.getByRole("button", { name: /Coffee shop/i }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Find my direction" }));
    expect(onStart).toHaveBeenCalledTimes(1);

    rerender(<BriefForm onStart={onStart} busy />);
    const pending = screen.getByRole("button", { name: /Finding your directions/i });
    expect(pending).toBeDisabled();
    fireEvent.submit(pending.closest("form")!);
    expect(onStart).toHaveBeenCalledTimes(1);
  });
});
