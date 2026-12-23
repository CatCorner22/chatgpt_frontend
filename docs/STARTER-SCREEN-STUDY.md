# What two screen sizes missed

December 23, 2026 · Personal Workbench · new checklists and information pages

## Question

If a generated page fits on a small phone and a laptop, will its heading and main action still fit when the user turns the phone sideways? What happens when an offered repair changes the hierarchy of a checklist?

## Observations

The baseline was commit `30679b57`. In Chromium 157 on Windows, 20 authored projects met the old 320 × 640 and 1280 × 800 targets after taking any offered repair. Eighteen missed a layout target at one or more of 599 × 360, 600 × 360, 768 × 430, and 1024 × 600.

Holding height constant exposed a different problem. At 430 px tall, the public hearing page had a 55 px heading at 599 px wide and a 173 px heading at 600 px wide. Two repair rules met at 600 px. The action remained visible. At 600 × 360 on the trail checklist the bottom of Add was at 493 px, which required scrolling. A tall heading and a control below the fold are distinct observations. Neither alone establishes an accessibility failure.

## Changes

- Use a continuous type scale for compact repairs. On short, wide screens let the heading span the page and put the action or checklist beside the introduction. Leave DOM order intact.
- Keep the original selected. Show a specific issue, let the owner switch versions, and rerun the visitor task on disposable copies at all eight sizes. Hold back the proposal if any task fails or overflow appears.
- Keep **Landscape** available for hands-on inspection. A short viewport has little room, so leave vertical scrolling available. The first item can move lower when the owner chooses a form above the list.
- Run `npm run build:personal-workbench` followed by `node personal-workbench/smoke.mjs` with Chromium available to Playwright. The smoke test opens real downloads, checks neighboring widths and a separate landscape size, and applies increased text spacing. It also tries keyboard actions and verifies that the file matches the selected preview.

## Separate comparison

A second set of five checklist and five website briefs was frozen before running either build. Each brief was opened at 568 × 320, 640 × 375, 812 × 375, 915 × 412, 720 × 540, 912 × 620, 414 × 736, and 1280 × 800. This sample emphasizes short screens. A fit requires a heading at most 35% of screen height and the entire primary button on the first screen. Measurements round up to a CSS pixel.

| Selection                             | Baseline | Revised |
| ------------------------------------- | -------: | ------: |
| Original download                     |    27/80 |   47/80 |
| Use the offered repair when available |    52/80 |   80/80 |

Across the two builds, the 34 distinct export trials kept the supplied content, showed no horizontal document overflow at the eight sizes, and passed the desktop keyboard task. With repairs selected, six comparisons placed the first entry lower, by up to 101 px. The ten projects provide repeated measurements, not 80 independent user opinions. System fonts and browser engines can change wrapping. Observe users on actual devices before drawing conclusions about ease of use or design quality.

## Why these checks

- [Althomali and colleagues, ICST 2022](https://philmcminn.com/publications/althomali2022.pdf) found that some repairs introduced additional layout faults. This motivated retesting other screens before presenting a change.
- W3C explains [reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html), [text spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html), and [text resizing](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html). The 35% rule and first-screen button target are separate Focus design choices.
- [TeleGen](https://aclanthology.org/2026.findings-emnlp.1860/) studies how evidence from running a task can help repair generated applications. Keep a specific failure and rerun the task. No telemetry leaves the browser during these starter checks.
