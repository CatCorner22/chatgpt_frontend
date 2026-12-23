# Focus Personal Workbench

From the repository root, use Node.js 24 and run `npm ci` followed by `npm run build:personal-workbench`. Open `artifacts/personal-workbench/Focus-Personal-Workbench.html` in Chromium. For a stable browser origin on your own computer, serve the artifact directory with `python -m http.server 8000 --bind 127.0.0.1 --directory artifacts/personal-workbench` and open `http://127.0.0.1:8000/Focus-Personal-Workbench.html`. A local file or loopback server has no hosting fee.

## Try a change

Open the included Field Notes example or select a matching React/Vite page and CSS module from your project. Confirm the roles, inspect the proposed change, and use the commands in the downloaded bundle to apply and undo it on an isolated copy.

## Compare revisions

Enter a visitor task and the two widths you will use each time. Capture the starting page and repeat after editing. You can record all observations manually. To measure whole-document overflow and uncaught page-load errors automatically, download the capture script from the review, or use the tracked copy with a running local preview.

```sh
node personal-workbench/capture-preview.mjs http://localhost:5173 375 1280 > focus-before.json
```

Install Chromium with `npx playwright-core install chromium` or set `CHROMIUM_PATH` to an installed Chromium executable. The collector expects a locally self-contained page. Import the JSON into the appropriate phase. Test the actual task by keyboard, inspect the accessible names of its controls, and exercise an error and its recovery where applicable. These observations supply the remaining comparisons.

Record a failed attempt before trying a repair. Once the revision passes all selected checks, it can become the next baseline. The review and its history are saved in this browser profile. Download the JSON for a portable record. Uploaded source files and the selected PDF remain in tab memory.

## Source

The guide indexes chapters, references, and appendices from *Frontend Everything*, tenth edition, December 20, 2026. Search its headings and topic vocabulary. Selecting your original PDF opens the cited pages locally. The checked-in index contains bibliographic metadata and topic terms. To regenerate it, install the Python package `pypdf` and run `python personal-workbench/index-guide.py /path/to/frontend-everything-tenth-edition.pdf`.

The revision workflow draws specifically on chapters 39j–39m, pages 582–599. The book reports several measures of preference and an eight-brief revision experiment. Focus records outcomes for the selected task and keeps untested checks visible. A passing review covers only the recorded conditions.
