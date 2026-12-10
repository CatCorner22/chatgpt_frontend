import type { State } from "./studio-state";

/** Shared by the renderer, saved-state migration, and the composition picker. */
export const PAGE_COMPOSITIONS = [
  {
    id: "studio",
    title: "Studio",
    description: "An expressive opening, with room for an image and a clear offer.",
  },
  {
    id: "editorial",
    title: "Editorial",
    description: "A deliberate reading rhythm. Ideas and detail lead the page.",
  },
  {
    id: "product",
    title: "Product",
    description: "A direct proposition, followed by capabilities and a next step.",
  },
  {
    id: "comparison",
    title: "Comparison",
    description: "Show your offers and their details together before the main action.",
  },
  {
    id: "showcase",
    title: "Showcase",
    description:
      "Give one image room to speak. Lead visitors from a clear statement to the details.",
  },
  {
    id: "journal",
    title: "Journal",
    description:
      "A strong lead with a compact section index. Help readers find what matters to them.",
  },
] as const;

export type PageComposition = (typeof PAGE_COMPOSITIONS)[number]["id"];

const taskLabel = /^(?:(?:main|primary|visitor|user|customer)\s+)*(?:task|goal)\s*:\s*/i;
const visitorAction =
  /^(?:(?:visitors?|readers?|users?|customers?|people)\s+(?:need to|want to|should|must|can)|(?:help|let)\s+(?:visitors?|readers?|users?|customers?|people))\s+/i;

function taskComposition(task: string): PageComposition {
  if (/^compare\b/i.test(task)) return "comparison";
  if (/^read\s+\S|^learn\s+(?:how|about|to|from)\b/i.test(task)) return "editorial";
  return "studio";
}

/** Only a fresh authored website receives a starting recommendation. */
export function initialBriefComposition({
  brief,
  purpose,
  integration,
  page,
  content,
  libraryId,
}: Pick<
  State,
  "brief" | "purpose" | "integration" | "page" | "content" | "libraryId"
>): PageComposition {
  if (libraryId || content || page.composition !== "studio") return page.composition;
  if (integration !== "new" || purpose.experience === "app") return "studio";
  if (purpose.goal) return purpose.goal === "read and learn" ? "editorial" : "studio";

  const sentences = brief
    .split(/[.!?;\n]+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const markedTasks = sentences.flatMap((sentence) => {
    const task = sentence.replace(taskLabel, "").replace(visitorAction, "");
    return task === sentence ? [] : [task.replace(/^(?:to\s+)?(?:be able to\s+)?/i, "")];
  });
  // A labelled goal outranks background copy. Multiple different goals need an owner decision.
  const tasks = markedTasks.length ? markedTasks : sentences.slice(0, 1);
  const recommendations = new Set(tasks.map(taskComposition));
  const [onlyRecommendation] = recommendations;
  return recommendations.size === 1 && onlyRecommendation ? onlyRecommendation : "studio";
}

export function isPageComposition(value: unknown): value is PageComposition {
  return PAGE_COMPOSITIONS.some((choice) => choice.id === value);
}

export function usesOptionComparison(page: unknown) {
  return (
    !!page && typeof page === "object" && "composition" in page && page.composition === "comparison"
  );
}

export const COMPARISON_HANDOFF =
  "Show the options together before the primary action. Use the supplied feature titles and descriptions in their original order, with every supplied price and time visible beside its option. At a narrow width, stack the options and keep each description with its name. Keep each option informational. When the owner supplies a primary destination, use a single navigation link after the list. This link opens the destination. Verify any reservation or payment separately with that service. Check the displayed options against the complete owner copy on phone and desktop.";
