import { useRef, useState } from "react";
import { MAX_BROWSER_AUDIT_BYTES } from "@/lib/browser-audit";

/** Mounted for a single imported receipt. The comparison happens entirely on this device. */
export function BrowserAuditFileMatch({
  entry,
  kind = "html",
}: {
  entry: { bytes?: number; sha256: string };
  kind?: "html" | "owner-copy";
}) {
  const isCopy = kind === "owner-copy";
  const selection = useRef(0);
  const [message, setMessage] = useState("");
  async function compare(file: File) {
    const attempt = ++selection.current;
    setMessage("Comparing the selected file…");
    if (entry.bytes !== undefined && file.size !== entry.bytes) {
      setMessage("The file size changed. Run the browser checks on this version.");
      return;
    }
    if (isCopy && file.size > MAX_BROWSER_AUDIT_BYTES) {
      setMessage("Choose the approved copy JSON used by the runner, up to 5 MB.");
      return;
    }
    try {
      const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      const actual = Array.from(new Uint8Array(hash), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      if (attempt === selection.current) {
        if (isCopy) {
          setMessage(
            actual === entry.sha256
              ? "This approved copy file matches the one recorded in the receipt."
              : "This copy differs from the file recorded in the receipt. Run the check with this version.",
          );
        } else {
          setMessage(
            actual === entry.sha256
              ? "These HTML bytes match the receipt. Linked files and services need their own checks."
              : "The HTML contents changed. Run the browser checks on this version.",
          );
        }
      }
    } catch {
      if (attempt === selection.current)
        setMessage(
          "This browser could not compare the file. Open Focus in a secure browser and try again.",
        );
    }
  }
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer py-2 font-medium">
        {isCopy
          ? "Compare your approved copy with this receipt"
          : "Compare your HTML file with this receipt"}
      </summary>
      <p className="my-2 max-w-2xl text-muted-foreground">
        {isCopy
          ? "Choose the original JSON from the approved brief. Focus compares its bytes on this device."
          : "Choose the delivered HTML. Focus compares its contents locally with the file recorded by the runner."}
      </p>
      <input
        type="file"
        aria-label={isCopy ? "Compare approved copy JSON" : "Compare delivered HTML"}
        accept={isCopy ? ".json,application/json" : ".html,.htm,text/html"}
        className="my-2 block max-w-full"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void compare(file);
        }}
      />
      <p role="status" className="text-sm">
        {message}
      </p>
    </details>
  );
}
