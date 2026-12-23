import { useRef, useState } from "react";
import { type Kind, type Starter } from "./starter";
import { loadStarter, saveStarter } from "./walk";

type Entry = {
  current: Starter;
  past: Starter[];
  future: Starter[];
  group?: string | undefined;
  at?: number | undefined;
};
export type HistoryButtons = { undo: (() => void) | undefined; redo: (() => void) | undefined };
export const historyLimit = 24;
export function record(previous: Entry, current: Starter, at: number, group?: string): Entry {
  const combine =
    group && group === previous.group && previous.at !== undefined && at - previous.at < 950;
  return {
    current,
    past: combine ? previous.past : [...previous.past, previous.current].slice(-historyLimit),
    future: [],
    group,
    at,
  };
}
export function move(entry: Entry, direction: "past" | "future"): Entry {
  const next = entry[direction].at(-1);
  if (!next) return entry;
  const other = direction === "past" ? "future" : "past";
  return {
    ...entry,
    current: next,
    [direction]: entry[direction].slice(0, -1),
    [other]: [...entry[other], entry.current],
    group: undefined,
    at: undefined,
  };
}
const start = (kind: Kind): Entry => ({ current: loadStarter(kind), past: [], future: [] });
export function usePlans() {
  const [plans, setPlans] = useState(() => ({
    app: start("app"),
    board: start("board"),
    directory: start("directory"),
    website: start("website"),
  }));
  const [unsaved, setUnsaved] = useState<Partial<Record<Kind, boolean>>>({});
  const [repairs, setRepairs] = useState<Partial<Record<Kind, string | null>>>({});
  const latest = useRef(plans);
  function apply(kind: Kind, entry: Entry) {
    latest.current = { ...latest.current, [kind]: entry };
    setPlans(latest.current);
    setRepairs((prev) => ({ ...prev, [kind]: null }));
    const ok = saveStarter(kind, entry.current);
    setUnsaved((prev) => ({ ...prev, [kind]: !ok }));
  }
  function change(kind: Kind, next: Starter, group?: string) {
    apply(kind, record(latest.current[kind], next, performance.now(), group));
  }
  function history(kind: Kind): HistoryButtons {
    const active = plans[kind];
    return {
      undo: active.past.length ? () => apply(kind, move(latest.current[kind], "past")) : undefined,
      redo: active.future.length
        ? () => apply(kind, move(latest.current[kind], "future"))
        : undefined,
    };
  }
  return { plans, unsaved, change, history, repairs, setRepairs };
}
