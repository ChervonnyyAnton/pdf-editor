# Contributing to PDF Editor

Contributions from people and AI agents are welcome: bug reports, ideas, documentation and pull requests. This guide applies to both. AI agents should also read [AGENTS.md](AGENTS.md), which lists the rules they must follow on every change.

## Ways to help

- **Report a bug.** Open an issue with the steps, the expected and actual result, the browser, and a small PDF that shows the problem if you can share one. Don't attach confidential documents.
- **Suggest a feature.** Open an issue that describes the task you want to do and why the current tools don't cover it.
- **Send a pull request.** Small, focused changes are easiest to review. For a larger change, open an issue first so the approach can be agreed.

## Repository map

| Path | What it is |
|---|---|
| `editor.mjs` | The whole browser application: settings, file intake, preview, placement, text and annotation drawing, disclaimer, export. |
| `index.html` | Markup, styles and the built-in default configuration (`<script id="defaultConfig">`). |
| `config.json`, `config-schema.json` | The default configuration (must equal the embedded copy; `npm run build` checks this) and its JSON Schema. |
| `build.mjs` | Builds the static site in `.pages/pdf-editor/`, copies pinned libraries, compiles the schema validator and writes the offline single file `pdf-editor.html`, which embeds everything. |
| `local/` | The `pdf-editor` CLI and MCP package. It drives the built site in headless Chromium, so the browser, CLI and MCP produce the same PDF. |
| `tests/` | Playwright tests, the requirement registries and the evidence and coverage tools. |
| `docs/` | Specification, function map, review and verification rules. |
| `HOWTO.md`, `llms.txt`, `agent/` | User guide, browser-agent instructions and a Playwright example. |

## Set up

You need Node.js 24 (22 or later for the `local/` package), Python 3 and Poppler (`pdftotext`, `pdftoppm`, `pdfsig`).

```sh
npm ci --omit=optional
npx playwright install chromium        # add firefox webkit for the full matrix
npm run serve                          # http://127.0.0.1:4174/pdf-editor/
```

## Make a change

1. Branch from `main`.
2. Find the requirement IDs your change affects (`E-Fxx`, `E-Nxx`, `QA-Nxx`) in the [specification](docs/specification.md) and the [common requirements](docs/common-requirements.md).
3. Write or update a test first. Browser behavior is tested through the real UI with Playwright; add the test title to `tests/requirements-app.json` under its requirement.
4. Make the smallest change that fully solves the problem. Keep browser, CLI and MCP behavior identical.
5. Update the documentation that describes the behavior: the specification, `HOWTO.md`, `llms.txt`, `local/README.md` and the schema, as relevant.
6. If you added, removed or moved functions in `editor.mjs`, run `node tests/update-function-map.mjs`. It updates the coordinates in [docs/function-map.md](docs/function-map.md) and prints any definition that needs a new row.

## Checks

Run these before opening a pull request:

```sh
npm run lint
PDF_CODE_COVERAGE=1 PDF_TEST_REPORT=reports/build-tests.json npm test
npm run verify:evidence -- --coverage
```

First-party browser code must keep 100% Istanbul coverage of functions, lines, statements and branches. Coverage exclusion comments are not allowed. For CLI or MCP changes, also run the installed-package test:

```sh
npm pack ./local --pack-destination /tmp/pkg
npm run test:local -- /tmp/pkg/pdf-editor-local-*.tgz
```

The [test evidence guide](docs/test-evidence.md) describes the full release verification, including the three-browser matrix and k6.

## Pull requests

- Describe what changed and why, the requirement IDs, and how you verified it.
- Keep generated files (`.pages/`, `local/app/`, `reports/`, `*.tgz`) out of commits.
- CI runs lint, the browser tests with coverage, k6 and the installed package on Linux, macOS and Windows. A merge to `main` deploys GitHub Pages and re-tests the public site.

## Releases

Maintainers bump the version in `package.json`, `local/package.json` and the install links, merge to `main`, then run the **Local package** workflow with **publish** enabled. It tests the package on three operating systems and publishes it with `pdf-editor.html` as a GitHub release.

## Notes for AI agents

- Start with [AGENTS.md](AGENTS.md). Report the revision, the checked requirements, the actual results and open items.
- Use the UI labels in [llms.txt](llms.txt) to drive the app, and the commands above to verify. All commands are non-interactive.
- If the Playwright Chromium build is missing, set `CHROMIUM_PATH` to an installed Chromium executable instead of downloading another build.
- Never weaken a test, skip a requirement or add a coverage exclusion to get a green run. Say what you could not verify.
