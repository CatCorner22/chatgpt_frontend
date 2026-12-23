const palettes = [
  {
    accent: "#105d60",
    tint: "#e5f4f1",
    ground: "#101d24",
    panel: "#1a2a32",
    bright: "#78ebd1",
    etching: "#315956",
  },
  {
    accent: "#663979",
    tint: "#f4ecfa",
    ground: "#211c29",
    panel: "#302636",
    bright: "#efb5e7",
    etching: "#5c4059",
  },
  {
    accent: "#235538",
    tint: "#e9f4e9",
    ground: "#17221d",
    panel: "#233028",
    bright: "#d6ed8a",
    etching: "#465339",
  },
] as const;

export function studioDesign(app: boolean, accent: string, tint: string): string {
  const palette = palettes.find((p) => p.accent === accent && p.tint === tint) ?? palettes[0];
  return `
:root{
  color-scheme:dark;
  --studio-ground:${palette.ground};--studio-panel:${palette.panel};
  --studio-bright:${palette.bright};--studio-etching:${palette.etching};
  --studio-paper:#f5f4eb;--studio-copy:#cbd4cf;--studio-muted:#a7b8b0;
  --studio-rule:#ffffff24;
}
body{min-height:100vh;background:var(--studio-ground);color:var(--studio-paper)}
main{position:relative;isolation:isolate}
/* A pair of offset engraved ellipses sits behind the title. The print takes
   no layout space; the title and introduction may use the entire measure. */
main::before,main::after{content:"";position:absolute;pointer-events:none}
main::before{
  z-index:-1;inset-block-start:.4rem;inset-inline-end:clamp(.75rem,3vw,2rem);
  inline-size:min(43%,19rem);block-size:clamp(5.5rem,17vw,12rem);
  border-radius:50%;
  background:
    radial-gradient(ellipse 28% 33% at 69% 49%,var(--studio-ground) 0 96%,var(--studio-etching) 98% 100%,transparent 102%),
    repeating-radial-gradient(ellipse 64% 110% at 83% 67%,transparent 0 7px,var(--studio-etching) 7.5px 8.5px,transparent 9px 12px);
  mask-image:linear-gradient(110deg,transparent 3%,#000 50%);
}
main::after{
  inset-block-start:clamp(.38rem,2vw,1.5rem);inset-inline-start:clamp(1rem,5vw,3rem);
  inline-size:2.75rem;block-size:3px;
  background:linear-gradient(to right,var(--studio-bright) 0 61%,transparent 61% 70%,var(--studio-bright) 70% 76%,transparent 76% 85%,var(--studio-bright) 85%);
}
h1{color:var(--studio-paper);font-style:${app ? "normal" : "italic"};letter-spacing:-.035em}
main>p,section p{color:var(--studio-copy)}
section{
  border-radius:.65rem;
  background:linear-gradient(var(--studio-bright),var(--studio-bright)) 0 0/3rem 2px no-repeat var(--studio-panel);
  box-shadow:inset 0 0 0 1px var(--studio-rule),0 1rem 3rem #080d102b;
}
h2{color:var(--studio-paper);font-family:system-ui,sans-serif;font-weight:650;letter-spacing:-.035em}
a,button{
  color:#132020;background:var(--studio-bright);border-radius:2rem;
  font-weight:700;justify-content:center;
}
a[href="#top"]{
  color:var(--studio-bright);background:transparent;padding-inline-start:0;
  text-decoration:underline;text-underline-offset:.22em;
}
a:hover,button:hover,summary:hover{text-decoration:underline;text-underline-offset:.22em}
:focus-visible{outline:3px solid var(--studio-bright);outline-offset:4px}
details[open] summary,summary::marker{color:var(--studio-bright)}
summary,li label{border-color:var(--studio-rule)}
li label{font-weight:500}
input,progress{accent-color:var(--studio-bright)}
input[type=text]{border-color:#869a90;background:var(--studio-ground);color:var(--studio-paper)}
input:checked+span,small{color:var(--studio-muted)}
output{
  font-family:ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums;
  color:var(--studio-bright);cursor:default;
}
progress{height:.5rem;appearance:none;border:0;border-radius:1rem;background:var(--studio-ground);outline:1px solid #869a90}
progress::-webkit-progress-bar{border-radius:1rem;background:var(--studio-ground)}
progress::-webkit-progress-value{border-radius:1rem;background:var(--studio-bright)}
progress::-moz-progress-bar{border-radius:1rem;background:var(--studio-bright)}
::selection{background:var(--studio-bright);color:#132020}
@media (min-width:34rem) and (max-height:34rem){
  main::after{inset-block-start:.38rem;inset-inline-start:1rem}
  main::before{block-size:5rem;inline-size:min(24%,12rem)}
}
@media (forced-colors:active){
  main::before,main::after{display:none}
  section,a,button{border:1px solid}
  progress{appearance:auto}
}
`;
}
