# Focus Personal Workbench v11

From the repository root, use Node.js 24 and run `npm ci` followed by `npm run build:personal-workbench`. Open `artifacts/personal-workbench/Focus-Personal-Workbench.html` in Chromium. For a stable browser origin on your own computer, serve the artifact directory with `python -m http.server 8000 --bind 127.0.0.1 --directory artifacts/personal-workbench` and open `http://127.0.0.1:8000/Focus-Personal-Workbench.html`. A local file or loopback server has no hosting fee.

## Choose a path

The Garden Path shows your current step. Select a step to go back or choose **Project** to switch paths. The tab remembers your place and new-project drafts through refresh when session storage is available. Reopen source files and confirm the edit plan again after a refresh.

- **New app** offers a checklist, task board, or searchable directory. Each keeps its own draft in this tab.
  - For **Task board**, type one task per line. A task can end with `| Doing` or `| Done`. Other tasks start in To do. Use the status selector to move a card. Edit lets you rename or delete it. Undo restores the last change.
  - Open the downloaded board in its own tab to use **Download board data**. Save before closing or reloading. **Restore board data** reads this separate JSON backup, asks before replacing the tasks, and lets you undo the replacement. This backup holds your running board. The original HTML keeps the starting tasks.
  - For a checklist, enter one item per line. Try adding and checking off an item in the preview.
  - For a directory, enter one name per line or use `Name | Category | Details`. Open **Paste spreadsheet rows** to preview two or three columns from a spreadsheet or CSV. An optional header uses Name, Category, and Details. Quote commas in CSV values. Each entry needs to fit on one line. Append or replace up to 4,000 characters, then undo the last import before editing the entries or leaving the plan.
  - The directory searches all three fields. Try a category, sort the results, then type a search with no matches. **Clear filters** restores the full list in its original order and returns to the search field. Focus checks those actions at eight sizes. Comparison copies let you try recovering from an empty search.
- **New website** creates a one-page site. Enter one detail per line. A vertical bar between a topic and its answer creates a disclosure.
- **Edit existing app or website** opens a trial plan and the React/Vite source workflow. Other frameworks have a developer handoff.

For new projects, try **Full width**, **Phone**, or **Landscape** before choosing **Download HTML**. Landscape holds the preview at 600 × 360. On a narrow screen you can scroll across that preview. Switching sizes keeps your place in the running example. The download saves the same HTML as the preview. Use **Revision review** to compare two versions of a task. The review notebook is shared across paths.

## Save and reopen a project

You can also choose an unchanged HTML file downloaded from this version under **Open saved project**. Focus reads an embedded project record as data, regenerates the page, and compares the entire file before opening it in Plan. It never runs imported markup. Keep your editable JSON for later versions, unfinished drafts, or pages edited outside Focus. A repaired page reopens as its editable draft and runs new preview checks.

Use **Save project** in Plan or Preview for a local `.focus.json` file. It saves the editable content, design, layout, and optional cover photo, including unfinished work. Return to **Project** and select **Open saved project**. Verify the project name and starter before replacing your draft. You can save the current draft first, cancel, or undo the replacement immediately in Plan. The editor keeps the latest 24 changes separately for each starter until you reload or close the tab. Successive keystrokes in a field count as one edit when less than 950 milliseconds apart.

Project files contain your text and embedded photo. Keep them private. The file excludes the browser checks, temporary interactions, chosen repair, revision notes, and uploaded source files. Preview runs new checks when you reopen it. To keep the exact working page, also choose **Download HTML** after selecting your preferred version.

## Shape the layout

- In Plan, choose a design, color palette, and heading style. **Flow** keeps the introduction above the main content. **Split** puts the introduction alongside it on wider screens. The scaled live preview shows your draft at 1,100 or 390 CSS pixels. Open Preview to interact with it.
- Add a JPEG, WebP, or PNG up to 10 MiB, 40 megapixels, and 16,384 pixels per side. Your browser re-encodes it locally as a JPEG with a maximum dimension of 1,600 pixels. Transparent pixels become white. The original file stays unchanged. Choose the top, center, or bottom crop, or select **Entire photo**. Describe meaningful photos and leave decorative ones blank.
- In Preview, choose **Explore layouts**. Check six combinations for the current design, or choose **Check all 18 layouts** to include Classic, Studio, and Print. A suggestion must fit more screens, preserve every previous fit, and keep the first entry within reach.
- Select **Tested screen** to see the exact dimensions of any of the eight checks. Switch between **Show original layout** and **Show selection** to compare where the main action lands. **Save layout results** downloads the measurements without project text or the photo. Alternatives include verified repairs. Applying a choice reruns checks. Canceling preserves the current version.

### Compare reading settings

In **Explore layouts**, wait for the standard results, then choose **Check reading settings**. Each candidate uses the same HTML throughout. Focus repeats the task at all eight sizes with a 150% root font size and, separately, with wider letter, word, line, and paragraph spacing. It never shrinks the text to pass this check. Choose a setting and a tested screen. **Review first issue** starts with task or horizontal scrolling problems. **Next issue** steps through the remaining cases. **Show original layout** updates the scores, screen choices, and preview together.

Compare the two counts. A fit includes the task, horizontal fit, heading height, and position of the primary action. First entry counts screens with at least 32 pixels of space below the start of the content. For example, moving Add above a checklist can bring the button into view and move the first item down. Focus lists gains and losses separately. You choose whether that tradeoff is worthwhile. A suggested layout must preserve all existing fits, avoid pushing the action or entry farther out of reach, and pass every task and width check. You can inspect any layout, cancel an unfinished run, or return to standard settings.

**Save layout results** keeps the standard measurements in version 1 and adds large and spaced rows in version 2 when the extra checks have finished. It leaves out project text, photos, and frame identifiers. **Download HTML** always uses the selected design without the testing styles. These are browser simulations of two text preferences. They do not establish accessibility, account for every zoom behavior, or judge the visual quality of a design.

To exercise all four built-in drafts from the repository root, run `node personal-workbench/reading-smoke.mjs` after building and installing Chromium. In the offline kit, pass a new output directory as the first argument to use the adjacent Examples folder, save measured alternatives, and compare the actual downloads with their previews.

## Compare designs

Choose **Compare designs** in the preview of a new app or website. Classic keeps the earlier styling. Studio uses a dark background, bright controls, and a line pattern. Print uses serif headings and fine rules. All three use the same planned content, palette, and controls. Existing drafts without a saved design open in Classic.

Each pair starts with the two original layouts, even if you selected a repair in the main preview. That keeps the form in the same position in both copies. On a narrow screen or in Landscape, use A and B to switch between them. Changing size keeps your work in each copy.

1. For a checklist, add an item and check off that new item. For an information page, use **See details** and **Back to top**. Focus follows those two actions separately in each copy.
2. Expand the screen results to compare the automatic checks at eight sizes. You can record which example made the next step clearer, felt easier, or had more character. A tie and an undecided answer are both valid. Focus never picks a winner from the counts.
3. Choose **Save comparison** for a local text file before changing the pair or leaving. It includes the observations, screen results, and live task progress. Project text, test entries, and comparison code stay out of that report. The comparison only works on generated starters. It never opens an uploaded project in a frame.
4. Keep your current design to retain the selected repair and main preview. Choosing the alternative resets the repair, returns to the normal preview, and runs fresh checks. The selected design stays with that draft in the tab when session storage is available. **Download HTML** always uses the main preview. It excludes the comparison observer and the temporary test entries.

## Automatic checks in Preview

Focus tries each new starter in temporary sandboxed browser frames at eight sizes in CSS pixels. These cover 320 × 640, 599 × 640, 600 × 640, 600 × 360, 768 × 640, 844 × 390, 1024 × 600, and 1280 × 800. Focus tries to reject a blank checklist item, recover, add an item, and mark it complete. On a website it follows the details link, toggles a section if present, and goes back to the top. These checks use synthetic clicks. Try the visible preview with your keyboard, too.

Focus looks for sideways scrolling, a title taller than 35% of the screen, or an Add or See details button below the first screen. It can bring the input above the list and adjust the heading and introductory type without changing your words. A repair has to resolve the layout issue, pass the task at all eight sizes, avoid sideways scrolling, and keep the first entry in reach if it moves down. These thresholds are design choices. They do not measure visual taste or certify accessibility. See the [screen-size study](../docs/STARTER-SCREEN-STUDY.md) for the evidence and limits.

Open **What Focus tested** to compare measurements. **Preview repair** selects the repaired page for download. **Show original** restores the original. Switching versions restarts the preview. Focus remembers your selection between steps, checks it again when you return, and clears it on edits or reload. A timeout or unsuccessful check leaves the original available. Focus never runs uploaded project code in these checks.

## Try a change

Open the included Field Notes example or select a matching React/Vite page and CSS module from your project. Confirm the roles, inspect the proposed change, and use the commands in the downloaded bundle to apply and undo it on an isolated copy.

## Compare revisions

Enter a visitor task and the two widths you will use each time. Capture the starting page and repeat after editing. You can record all observations manually. To measure whole-document overflow and uncaught page-load errors automatically, download the capture script from the review, or use the tracked copy with a running local preview.

```sh
node personal-workbench/capture-preview.mjs http://localhost:5173 375 1280 REVIEW_ID baseline 1 > focus-baseline-1.json
```

Under **Measure a local preview**, select Baseline or Revision before copying the command. Use the latest capture script. Each new import must match the phase, attempt, widths, and review ID. The command uses a dash for legacy reviews without a task ID. Existing saved observations remain readable. Older capture files need a fresh run. These labels prevent accidental mix-ups. Verify that you opened the intended build and page.

Install Chromium with `npx playwright-core install chromium` or set `CHROMIUM_PATH` to an installed Chromium executable. The collector expects a locally self-contained page. Capture first, then test the actual task by keyboard, inspect the accessible names of its controls, and exercise an error and its recovery where applicable. Replacing checks keeps notes and requires fresh manual observations for that phase.

Record a failed attempt before trying a repair. Once the revision passes all selected checks, it can become the next baseline. The review and its history are saved in this browser profile. Download the JSON for a portable record. Uploaded source files and the selected PDF remain in tab memory.

### Check a local action by keyboard

For a disposable test copy, select **Test one action by keyboard** when starting the review. Choose an ordinary button, a link to the same origin, or an unchecked checkbox. Enter its exact accessible name. For a button or link, enter the exact text you expect to appear, such as “Open until six”. Choose an action without real-world effects. Use sample data and avoid submissions and destructive actions.

Open **Measure a local preview**. Save the script and **Download keyboard task** file together as `capture-preview.mjs` and `focus-task.json`. Run the displayed command in that folder with `--try-keyboard`. The task is stored as data in JSON. It never becomes a shell command or a script. Keep the task file, capture, and exported review private if your labels or text are sensitive.

The checker uses a fresh Chromium context at each width. It looks for one matching control, tries up to 40 Tab presses, and activates the focused control with Enter or Space. It checks for new visible text or a newly checked state. Keyboard mode limits HTTP requests to GET and HEAD on the local origin, and closes WebSockets. Local JavaScript and GET handlers can still have effects. Use a trusted, standalone test page. Never run this against production.

An inconclusive result remains incomplete. Rerun a fresh capture when an action is ambiguous, interrupted, or already satisfied. Real keyboard testing of one action cannot establish full task completion, visual focus quality, or screen reader support. Record your own observations before promoting a revision.

### Check recovery from a form error

Choose **Revision review**, keep **Include error recovery** selected, and enable **Test one action by keyboard**. Under **Control type**, choose **Form error and recovery**. Use **Fill in the Field Notes example** for the included React/Vite sample. Otherwise give the exact field and button names, the message after an empty submission, and the confirmation after correction. Choose one of the two fixed samples. Never use real contact details.

Use a trusted, disposable local copy with an initially blank native text or email input and a single submit button. The form must cancel native submission locally, have no explicit action, target, or method, and display both results on the page. The collector requires both `--try-keyboard` and `--try-recovery`. It takes the browser offline for this action. Local event handlers can still have effects.

Run the command shown for each phase and import the matching capture. Focus attempts a blank submission, looks for the error, returns to the field, types the sample, and checks for a new confirmation and a cleared error. A stale error, premature success, ambiguous controls, or an interrupted check cannot earn a pass. Review both widths and complete the manual checks separately. Keep the task and capture files private. They include the labels and expected messages you supplied.

## Source

The guide indexes chapters, references, and appendices from _Frontend Everything_, tenth edition, December 20, 2026. Search its headings and topic vocabulary. Selecting your original PDF opens the cited pages locally. The checked-in index contains bibliographic metadata and topic terms. To regenerate it, install the Python package `pypdf` and run `python personal-workbench/index-guide.py /path/to/frontend-everything-tenth-edition.pdf`.

The revision workflow draws specifically on chapters 39j–39m, pages 582–599. The book reports several measures of preference and an eight-brief revision experiment. Focus records outcomes for the selected task and keeps untested checks visible. A passing review covers only the recorded conditions.
