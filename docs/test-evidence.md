# Reproduce and inspect the evidence

Acceptance criteria are recorded in the [application specification](specification.md) and [shared requirements](common-requirements.md). The files `tests/requirements-app.json` and `tests/requirements-common.json` map requirement IDs to Playwright tests and, where needed, load test or publication evidence.

## Local verification

The required environment includes Node.js 24, Chromium, Firefox, and WebKit for Playwright, k6 1.3.0, and Poppler. From the project root on Ubuntu:

```sh
npm ci --omit=optional
npx playwright install --with-deps chromium firefox webkit
sudo apt-get install -y poppler-utils
npm run lint
npm run build
PDF_BROWSER_MATRIX=1 PDF_CODE_COVERAGE=1 PDF_TEST_REPORT=reports/build-tests.json npm test
npm run perf
npm run verify:evidence
```

Playwright serves the app under its project subpath. Istanbul instruments first-party code in responses to local Chromium. The GitHub Pages build contains the original, uninstrumented source. The analyzer starts with the static list of functions at zero and merges snapshots from passing tests.

- `reports/build-tests.json` records tests, engines, outcomes, runtimes, and retries.
- `reports/function-coverage.json` links definitions to their files, lines, columns, execution counts, and passing tests. `reports/istanbul-coverage.json` contains the original maps and counters.
- `reports/requirements-build.json` gives each requirement's status and supporting results. `pending-pages` indicates that local verification passed and the published revision awaits verification.
- `reports/k6/result.json` and `reports/k6/performance.html` contain the 25-second HTTP profile and its threshold checks.

Playwright clears the selected output directory on each run. Give focused reruns their own `--output` and pass that directory to the analyzer with `PDF_COVERAGE_DIR`. The command `npm run verify:evidence -- --coverage` checks the four code coverage metrics independently of acceptance and publication checks. It lists the source locations of uncovered statements, functions, and branches.

## Verify the published revision

GitHub Actions publishes the artifact after tests, k6, and the 100% threshold for functions, lines, statements, and branches. A separate job reruns the matrix on the deployment URL. Each browser project checks SHA-256 integrity of the public HTML and assets, then preserves verified sample PDF downloads. Workflow artifacts include `build-evidence`, `coverage-evidence`, and `public-pdf-samples`.

`reports/requirements-final.json` records local and release criteria. Verification fails if a declared requirement remains open or one of the four coverage metrics falls below 100%. The verification compares original maps and recalculates results from counters, including the public verification stage. The browsers, accessibility rules, and fixture corpus define the evidence scope.

## External PDF corpus

`tests/corpus-editor.spec.ts` accepts additional PDFs, opens them in the browser, compares the unchanged download byte for byte, and adds a text annotation. It then uses Poppler to compare text, fonts, and rasters of unmodified pages. Pass paths through these environment variables:

```sh
PDF_EDITOR_CORPUS='["/path/to/first.pdf","/path/to/second.pdf"]' \
PDF_EDITOR_ENCRYPTED=/path/to/encrypted.pdf \
npx playwright test tests/corpus-editor.spec.ts --project=chromium
```

`corpus-evidence.json` records SHA-256 hashes of the inputs, exports, and rasters from each unchanged page. The default matrix uses small reproducible PDFs created by tests and a separate encrypted fixture.
