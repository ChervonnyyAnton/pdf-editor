# PDF Editor validation and verification rules

## Validation

1. Before editing, list the affected `E-Fxx`, `E-Nxx`, and `QA-Nxx` IDs. Describe the inputs, action, observable result, and failure conditions. Check the scenarios in `tests/requirements-app.json` and `tests/requirements-common.json`.
2. Verify observable results. For exports, download the PDF with Playwright and inspect it with Poppler, pdf-lib, or PDF.js. Compare the pages, text, metadata, bytes, geometry, or raster pixels relevant to the requirement.
3. For failure scenarios, check the error, preserved state, and subsequent successful retry. For asynchronous operations, signal completion explicitly in the test and inspect the result after the handler finishes.
4. For HTML and asset changes, check keyboard use, narrow viewports, accessibility, network requests, and launch under the project's URL prefix. Record versions and conditions for browser and external document matrices.

| Change | Observable result |
|---|---|
| Loading and concurrency | Active file, page count, bytes, and notifications after a held or failed dependency. Wait for old operations through their promise or an observable signal. |
| Geometry and tools | Coordinates, dimensions, and colors in the PDF when changing `CropBox`, `UserUnit`, rotation, zoom, or placement method. Check undo and neighboring pages. |
| PDF integrity | The unchanged export is byte-identical. After editing, inspect text, fonts, metadata, forms, and attachments. Compare unchanged pages through Poppler. See [test evidence](test-evidence.md) for the optional external corpus. |
| Accessibility and privacy | File selection, keyboard placement, visible focus, narrow views, and same-origin PDF.js assets. Verify that selected file data stays in the browser. |

## Verification

The standard environment uses Node.js 24, locked dependencies, Playwright Chromium, Firefox, and WebKit, Poppler, and k6 1.3.0. The local test URL is `http://127.0.0.1:4174/pdf-editor/`.

```sh
npm ci --omit=optional
npx playwright install --with-deps chromium firefox webkit
npm run lint
npm run build
PDF_BROWSER_MATRIX=1 PDF_CODE_COVERAGE=1 PDF_TEST_REPORT=reports/build-tests.json npm test
npm run perf
npm run verify:evidence
```

- During development, begin with a focused file or test using `npm test -- …`. Give it a separate `--output` and `PDF_TEST_REPORT` so the full-run artifacts remain available.
- `npm run verify:evidence -- --coverage` uses current instrumented Chromium results. It requires 100% of functions, lines, statements, and branch outcomes, matching source maps, and zero Istanbul skips. Behavioral regressions and full requirements use the browser matrix.
- For documentation-only changes, check links, filenames, commands, and consistency with project rules. Run full verification before declaring browser code, test, build, dependency, or CI changes ready for release.
- `pending-pages` means verification of the deployed revision is pending. After deployment, CI tests the published URL, checks the SHA-256 manifest, saves sample PDFs, and runs `npm run verify:evidence -- --pages`. The successful Pages job confirms publication. [Test evidence protocol](test-evidence.md)

## Handoff evidence

Report the revision, requirement IDs, commands and exit codes, test pass, failure and skip counts, retries, and all four coverage figures. Attach verifiable output or point to `reports/build-tests.json`, `reports/istanbul-coverage.json`, and `reports/requirements-build.json`. For Pages, add the run, `requirements-final.json`, and saved PDFs. For checks you could not run, state the cause and the remaining unverified behavior.
