import type { Design } from "./starter.ts";

export function boardStyle(design: Design, accent: string, tint: string) {
  const ink = /^#[\da-f]{6}$/i.test(accent) ? accent : "#105d60";
  const wash = /^#[\da-f]{6}$/i.test(tint) ? tint : "#e5f4f1";
  return `
main { max-width: 80rem; }
#board {
  --highlight: var(--studio-bright, var(--print-accent, ${ink}));
  --paper: var(--studio-panel, var(--print-paper, white));
  --board-text: var(--studio-paper, var(--print-ink, #182f37));
  --subtle: var(--studio-copy, var(--print-secondary, #455f66));
  --edge: var(--studio-rule, var(--print-rule, #c7dddc));
  --soft: var(--studio-ground, var(--print-wash, color-mix(in srgb, ${wash} 62%, white)));
  --corner: ${design === "Print" ? "0" : design === "Studio" ? ".42rem" : ".8rem"};
  container: board / inline-size; min-width: 0; padding: clamp(.85rem, 2.4vw, 1.65rem);
}
#board [hidden], #board-message:empty, .lane ul:not(:empty) + .lane-empty { display: none !important; }
#board form { margin: 0; }
#board button, #board select, #board input { min-width: 0; max-width: 100%; justify-content: center; }
#board button { padding: .5rem .85rem; }
#board button:disabled { opacity: .55; cursor: default; }
#board button:not(#add-task,#edit-save,#replace-yes) {
  background: transparent; border: 1px solid var(--edge); color: var(--highlight);
}
#board button:not(:disabled):hover { text-decoration: underline; text-underline-offset: .18em; }
#board .row { gap: .5rem; }
#board input[type=text] { flex: 1 1 7rem; padding: .5rem .75rem; }
#board input::placeholder { color: var(--subtle); }
#board .board-tools, #board-transfer, #board-replace { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .9rem; }
.board-tools { margin: .8rem 0 1.15rem; }
.board-tools output { cursor: default; font-size: .94rem; color: var(--highlight); font-variant-numeric: tabular-nums; }
.board-tools progress { margin: 0; min-width: 0; height: .56rem; flex: 1 1 2rem; }
#board .board-lanes { display: grid; gap: .9rem; align-items: start; }
.lane {
  background: var(--soft); padding: .68rem; border-radius: var(--corner); min-width: 0;
}
.lane h2 {
  display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin: .25rem .15rem .8rem;
  font-size: 1.1rem; font-weight: 680; line-height: 1.35; letter-spacing: -.02em;
}
.lane h2::before {
  content: ""; width: .72rem; height: .72rem; box-sizing: border-box;
  border: 2px solid var(--highlight); border-radius: 50%;
}
#doing-heading::before { background: linear-gradient(90deg,var(--highlight) 50%,transparent 50%); }
#done-heading::before { background: var(--highlight); }
.lane h2 span { margin-left: auto; color: var(--subtle); font: 600 .85rem/1.35 ui-monospace, monospace; }
.lane ul { display: grid; gap: .55rem; }
.lane li {
  display: flex; align-items: center; flex-wrap: wrap; gap: .65rem .45rem;
  background: var(--paper); padding: .78rem; color: var(--board-text); min-width: 0;
  border: 1px solid var(--edge); border-radius: var(--corner);
  box-shadow: 0 .18rem .45rem #0f323605;
}
.task-title { flex: 1 0 100%; min-width: 0; font-weight: 580; line-height: 1.45; white-space: pre-wrap; }
#done .task-title { text-decoration: line-through; text-decoration-color: var(--highlight); color: var(--subtle); }
#board .task-status {
  font: 570 .93rem/1.4 system-ui,sans-serif; background-color: var(--paper); color: var(--board-text);
  border: 1px solid var(--subtle); border-radius: var(--corner); padding: .4rem .35rem;
  flex: 1 1 6.1rem; min-height: 44px; cursor: pointer;
}
#board .lane li button { border: 0; padding: .45rem; font-size: .94rem; }
#board .lane-empty {
  padding: .7rem; border: 1px dashed var(--edge); border-radius: var(--corner);
  color: var(--subtle); font-size: .94rem; text-align: center; margin: 0;
}
#board-message { font-weight: 600; margin-bottom: 0; }
#board-hint { display: block; color: var(--subtle); margin-top: .9rem; }
#board-transfer { margin-top: 1.2rem; }
#board-replace p { flex-basis: 100%; margin-bottom: 0; }
#task-dialog {
  color: var(--board-text); background: var(--paper); border: 1px solid var(--edge);
  padding: 1.2rem; width: min(28rem, 94%); border-radius: var(--corner);
}
#task-dialog::backdrop { background: #081c24a6; }
#task-dialog h2 { font-size: 1.4rem; margin-bottom: 1.1rem; }
#rename { display: block; margin: .4rem 0 1.4rem; width: 100%; }
#edit-delete { margin-inline-start: auto; }
@container board (min-width: 37rem) {
  #board .board-lanes { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container board (max-width: 39rem) {
  .lane li { padding: .6rem; }
  .lane { padding: .5rem; }
}
@media (min-width: 34rem) and (max-height: 34rem) {
  main { grid-template-columns: minmax(0,.8fr) minmax(0,1.5fr); }
  .board-tools { margin: .5rem 0; }
}
${design === "Print" ? print : design === "Studio" ? studio : ""}
@media (forced-colors: active) {
  .lane, .lane li, #board button, #board select { border: 1px solid ButtonText; }
  .board-tools progress { appearance: auto; }
  #board :focus-visible { outline-color: Highlight; }
}
`;
}

const studio = `
.lane li {
  background: linear-gradient(var(--highlight),var(--highlight)) right .85rem top / 1.35rem 2px no-repeat var(--paper);
}
#board .task-status { background-color: var(--soft); }
`;
const print = `
.lane { padding: 0; border-top: 3px double var(--highlight); background: none; }
.lane h2 { margin: .65rem 0; font-size: 1.27rem; }
.lane li { box-shadow: none; border: 0; border-top: 1px solid var(--edge); padding-inline: 0; }
`;
