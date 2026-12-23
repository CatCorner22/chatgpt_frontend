import { useEffect, useState } from "react";
import { checkStarter } from "./starter-check";
import type { Kind, Starter } from "./starter";
import type { Check as CheckState } from "./design-review";

export function useStarterReport(kind: Kind, draft: Starter) {
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState<{
    kind: Kind;
    draft: Starter;
    attempt: number;
    result: CheckState;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    function finish(result: CheckState) {
      if (!controller.signal.aborted) setChecked({ kind, draft, attempt, result });
    }
    checkStarter(kind, draft, controller.signal).then(finish, () => finish("failed"));
    return () => controller.abort();
  }, [kind, draft, attempt]);
  // Do not expose the preceding design's result before the new effect runs.
  const report =
    checked?.draft === draft && checked.kind === kind && checked.attempt === attempt
      ? checked.result
      : null;
  return { report, retry: () => setAttempt((n) => n + 1) };
}
