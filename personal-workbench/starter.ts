import { printDesign } from "./print-design.ts";
import { studioDesign } from "./studio-design.ts";
import { directory } from "./directory.ts";
import { directoryStyle } from "./directory-style.ts";
import { compositionStyle } from "./composition.ts";
import { isPhotoSource } from "./photo.ts";
import { board } from "./board.ts";
import { boardStyle } from "./board-style.ts";
import { htmlEnvelope } from "./html-envelope.ts";

export type Kind = "app" | "website" | "directory" | "board";
export const primaryAction = {
  app: "Add",
  board: "Add task",
  website: "See details",
  directory: "Search entries",
} as const;
export const designs = ["Classic", "Studio", "Print"] as const;
export type Design = (typeof designs)[number];
export type Starter = {
  title: string;
  summary: string;
  entries: string;
  color: keyof typeof colors;
  design?: Design;
  layout?: "Flow" | "Split";
  typeface?: "Original" | "Serif" | "Sans";
  photo?: { src: string; alt: string } | undefined;
  focal?: "Top" | "Center" | "Bottom" | "Fit" | undefined;
};
export function designOf(draft: Starter): Design {
  return designs.find((choice) => choice === draft.design) ?? "Classic";
}
export const colors = {
  Lagoon: ["#105d60", "#e5f4f1"],
  Plum: ["#663979", "#f4ecfa"],
  Woodland: ["#235538", "#e9f4e9"],
} as const;
export const examples: Record<Kind, Starter> = {
  board: {
    title: "Garden club",
    summary: "Get ready for the Saturday plant swap.",
    entries: [
      "Label the seedlings | To do",
      "Print the garden maps | To do",
      "Collect spare pots | Doing",
      "Reserve the greenhouse | Done",
    ].join("\n"),
    color: "Woodland",
  },
  directory: {
    title: "Open studio weekend",
    summary: "Find a workshop, see a demonstration, or step inside a working studio.",
    entries: [
      "Indigo dye lab | Workshops | Saturday at 10 am · Bring a cotton scarf to the courtyard.",
      "Wood type posters | Demos | Saturday at noon · Watch a hand-fed press in the print room.",
      "Clay and glaze | Open studios | Both days · Visit the pottery team in the east wing.",
      "Cyanotype garden | Workshops | Sunday at 9 am · Make a botanical print in the greenhouse.",
      "Bookbinding | Demos | Sunday at 2 pm · Learn a three-hole stitch in the library.",
      "Glass and light | Open studios | Both days · Meet the stained glass artists upstairs.",
    ].join("\n"),
    color: "Plum",
    design: "Studio",
  },
  app: {
    title: "Trail day",
    summary: "Pack for a morning on the trail.",
    entries: "Fill the water bottles\nPack snacks and a rain jacket\nDownload the trail map",
    color: "Lagoon",
  },
  website: {
    title: "The wildflower club",
    summary: "Join our Saturday walks to learn the names of the flowers along the river.",
    entries:
      "When we meet | Every Saturday at 9 a.m. in April and May.\nWhere to start | Find our guide at the footbridge by the east gate.\nWhat to bring | Wear walking shoes and bring water and a notebook.",
    color: "Woodland",
  },
};

export function validStarter(draft: Starter) {
  return Boolean(draft.title.trim() && draft.summary.trim() && draft.entries.trim());
}

function escapeText(text: string) {
  return text.trim().replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

// Only this fixed program runs in the exported checklist. All owner copy goes into text nodes.
const checklistScript = `
const form = document.querySelector("form");
const input = document.querySelector("#item");
const list = document.querySelector("ul");
function refresh() {
  const done = list.querySelectorAll(":checked").length;
  const total = list.children.length;
  document.querySelector("output").textContent = done + " of " + total + " complete";
  const progress = document.querySelector("progress");
  progress.max = total;
  progress.value = done;
}
list.addEventListener("change", refresh);
input.addEventListener("input", () => input.setCustomValidity(""));
form.addEventListener("submit", event => {
  event.preventDefault();
  const value = input.value.trim();
  if (!value) {
    input.setCustomValidity("Enter an item.");
    if (document.hasFocus()) input.reportValidity();
    return;
  }
  const item = document.createElement("li");
  const label = document.createElement("label");
  const box = document.createElement("input");
  box.type = "checkbox";
  const text = document.createElement("span");
  text.textContent = value;
  label.append(box, text);
  item.append(label);
  list.append(item);
  input.value = "";
  if (document.hasFocus()) input.focus();
  refresh();
});
refresh();`;

function checklist(lines: string[], formFirst: boolean) {
  const tasks = lines.map(
    (line) => `<li><label><input type="checkbox"><span>${escapeText(line)}</span></label></li>`,
  );
  const list = `<ul>${tasks.join("\n")}</ul>`;
  const form = `<form><label for="item">New item</label>
      <div class="row"><input id="item" type="text" required maxlength="150"><button>Add</button></div>
    </form>`;
  return `<section>
    <output aria-live="polite"></output>
    <progress aria-label="Checklist progress"></progress>
    ${formFirst ? form + list : list + form}
    <small>Reloading starts a fresh list.</small>
  </section><script>${checklistScript}</script>`;
}

// Fragment links in srcdoc inherit the embedding document's base URL.
// Keep native fragment history in the standalone file.
const frameNavigation = `
if (location.href === "about:srcdoc") {
  for (const link of document.querySelectorAll('a[href^="#"]')) {
    link.addEventListener("click", event => {
      event.preventDefault();
      const target = document.getElementById(link.hash.slice(1));
      if (event.isTrusted) target.focus({preventScroll: true});
      target.scrollIntoView({block: "start"});
    });
  }
}`;

function information(lines: string[]) {
  let first = true;
  const sections = lines.map((line) => {
    const divider = line.indexOf("|");
    if (divider < 1 || !line.slice(0, divider).trim() || !line.slice(divider + 1).trim())
      return `<p>${escapeText(line)}</p>`;
    const open = first ? " open" : "";
    first = false;
    return `<details${open}><summary>${escapeText(line.slice(0, divider))}</summary><p>${escapeText(line.slice(divider + 1))}</p></details>`;
  });
  return `<a href="#details">See details ↓</a>
    <section id="details" tabindex="-1"><h2>Details</h2>${sections.join("\n")}</section>
    <a href="#top">Back to top ↑</a><script>${frameNavigation}</script>`;
}

export type Adjustment = {
  formFirst: boolean;
  compact: boolean;
};

// Use the space beside the introduction on short, wide screens. The heading
// spans both columns and the document order is also the keyboard order.
function landscape(app: boolean) {
  return `@media (min-width:34rem) and (max-height:34rem){
  main{display:grid;grid-template-columns:minmax(0,1fr) ${app ? "minmax(0,1.3fr)" : "auto"};gap:1rem 1.25rem;align-items:start;max-width:62rem;padding:1rem}
  h1{grid-column:1/-1;font-size:1.75rem}
  main>p{margin:0;font-size:1rem;line-height:1.5}
  section{min-width:0;padding:1rem;margin:0${app ? "" : ";grid-column:1/-1"}}
  ${app ? "form{margin:.75rem 0}progress{margin:.5rem 0}" : "main>a{justify-self:start}h2{font-size:1.5rem}"}
}`;
}

export function buildStarter(kind: Kind, draft: Starter, adjustment?: Adjustment) {
  const title = escapeText(draft.title);
  const photo =
    draft.photo && isPhotoSource(draft.photo.src)
      ? `<img class="cover-photo" alt="${escapeText(draft.photo.alt).replaceAll('"', "&quot;")}" src="${draft.photo.src}">\n`
      : "";
  const [accent, tint] = colors[draft.color];
  const lines = draft.entries.split(/\r\n?|\n/).filter((line) => line.trim());
  const app = kind !== "website";
  const design = designOf(draft);
  const theme = design === "Studio" ? studioDesign : design === "Print" ? printDesign : null;
  const size = app ? "clamp(2rem,7vw,3.25rem)" : "clamp(2.65rem,9vw,5.5rem)";
  // A single fluid scale avoids the previous one-pixel jump at 600px.
  const heading = adjustment?.compact ? "clamp(1.75rem,1.25rem + 2.5vw,2.75rem)" : size;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:${tint};color:#182f37;font:1rem/1.55 system-ui,sans-serif;overflow-wrap:anywhere}
main{max-width:${app ? "43rem" : "56rem"};margin:auto;padding:clamp(1rem,5vw,3rem)}
h1,h2,p,ul{margin:0}
h1,h2{color:${accent};line-height:1.06;letter-spacing:-.035em}
h1{font:${app ? "700" : "500"} ${heading}/${app ? "1.1 system-ui" : ".98 Georgia,serif"}}
h2{font:500 2rem Georgia,serif}
p{margin:.85rem 0;max-width:58ch}
main>p{${adjustment?.compact ? "font-size:1rem;line-height:1.5" : "font-size:1.15rem"}}
section{background:white;box-shadow:0 10px 30px #193e4a0b;border-radius:1.1rem;padding:clamp(1rem,4vw,2rem);margin:1.3rem 0}
:focus-visible{outline:3px solid #994400;outline-offset:4px}
a,button{display:inline-flex;align-items:center;font:inherit;font-weight:650;color:white;background:${accent};padding:.65rem 1rem;border:0;border-radius:.5rem;min-height:44px;cursor:pointer;text-decoration:none}
a:last-child{color:${accent};background:none;padding-left:0;text-decoration:underline}
summary,label,output{font-weight:600;cursor:pointer}
summary,li label{border-bottom:1px solid #dce4e5;padding:.9rem 0}
summary{display:list-item}
details[open] summary{color:${accent}}
summary::marker{color:${accent}}
ul{list-style:none;padding:0}
li label{display:flex;gap:.9rem;align-items:center}
input,progress{accent-color:${accent}}
input[type=checkbox]{margin:0;width:1.3rem;height:1.3rem;flex:none}
input:checked+span{text-decoration:line-through;color:#50636a}
progress{width:100%;display:block;margin:.75rem 0}
form{margin:1.5rem 0 .75rem}
.row{display:flex;gap:.6rem;margin-top:.4rem;flex-wrap:wrap}
input[type=text]{min-width:0;flex:1 1 8rem;border:1px solid #70898b;border-radius:.5rem;font:inherit;min-height:44px;padding:.5rem}
${landscape(app)}${theme ? theme(app, accent, tint) : ""}${kind === "directory" ? directoryStyle(design, accent, tint) : ""}${compositionStyle(kind, draft, adjustment)}${kind === "board" ? boardStyle(design, accent, tint) : ""}
</style>
</head>
<body><main id="top" tabindex="-1">
<h1>${title}</h1>
<p>${escapeText(draft.summary)}</p>
${photo}${kind === "board" ? board(lines) : kind === "directory" ? directory(lines) : app ? checklist(lines, adjustment?.formFirst ?? false) : information(lines)}
</main>${htmlEnvelope(kind, draft, adjustment)}</body></html>`;
}
