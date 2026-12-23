import { AppWindow, PanelsTopLeft, PencilRuler } from "lucide-react";
import { colors, examples, type Kind, type Starter } from "./starter";
export const choices = {
  app: {
    label: "New app",
    text: "Build an interactive checklist with progress tracking.",
    icon: AppWindow,
  },
  website: {
    label: "New website",
    text: "Create a one-page site with expandable details.",
    icon: PanelsTopLeft,
  },
  edit: {
    label: "Edit existing app or website",
    text: "Try reversible changes on a React page or prepare a developer handoff.",
    icon: PencilRuler,
  },
};
export type Project = keyof typeof choices;
export type Stop = "choose" | "plan" | "preview" | "review";
export type Walk = { project: Project | null; stop: Stop };
export const stops: Stop[] = ["choose", "plan", "preview", "review"];
const storageKey = "focus.personal.walk.v1";

export function readWalk(): Walk {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
    if (
      saved &&
      ((typeof saved.project === "string" && Object.hasOwn(choices, saved.project)) ||
        (saved.project === null && saved.stop === "review")) &&
      stops.includes(saved.stop)
    )
      return { project: saved.project, stop: saved.stop };
  } catch {
    // A private tab can still use the entire path in memory.
  }
  return { project: null, stop: "choose" };
}

export function saveWalk(walk: Walk) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(walk));
  } catch {
    // The path is still available until the tab is reloaded.
  }
}

export function loadStarter(kind: Kind): Starter {
  try {
    const saved = JSON.parse(sessionStorage.getItem("focus.personal.starter." + kind) || "null");
    if (
      saved &&
      typeof saved.title === "string" &&
      typeof saved.summary === "string" &&
      typeof saved.entries === "string" &&
      typeof saved.color === "string" &&
      Object.hasOwn(colors, saved.color)
    )
      return saved;
  } catch {
    // The starter is usable with memory-only storage, too.
  }
  return examples[kind];
}
