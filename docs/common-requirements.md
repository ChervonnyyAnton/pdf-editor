# Shared requirements for PDF Creator and PDF Editor

The initial specification was recorded on November 26, 2026.

## Purpose and scope

Both projects are static browser applications. Creator generates documents from a form and template. Editor opens PDFs and adds text and annotations. Each application's specification describes inputs, processing, outputs, and errors by component.

The test matrix covers Chromium, Firefox, and WebKit on Linux at desktop and narrow viewport widths. Narrow widths are measured in CSS pixels. Physical phones, OS-specific embedded browsers, hardware printers, and other PDF viewers require separate qualification. Archival profiles and digital signatures require dedicated validation beyond parsing and visual rendering.

## Shared nonfunctional requirements

| ID | Property | Acceptance criteria | Evidence |
| --- | --- | --- | --- |
| QA-N01 | Local document processing | The browser generates the result without sending document data over HTTP. UI and library requests use the same origin. | Observe browser requests during generation, editing, export, and reopening the download. |
| QA-N02 | Static build portability | The app works under its own subpath on HTTP and public HTTPS. The entry page, browser code, fonts, and worker load from relative paths. The artifact includes the deployed resources individually. | Inspect the artifact and run Playwright locally and on GitHub Pages after deployment. |
| QA-N03 | Supported browsers and dimensions | The critical open or create, preview, and download flow works in all three engines. Controls fit at 320 and 390 CSS pixels without horizontal page scrolling. | Playwright browser projects and viewport checks. |
| QA-N04 | Accessibility | Selected WCAG A/AA axe rules report no violations in Chromium for the specified form and panel states. Accessible names match visible actions. The main flow, including Editor placement, works with the keyboard. In Firefox, check contrast manually if the scanner itself fails. | Axe and keyboard interactions through export and inspection of the result. |
| QA-N05 | Resource failure recovery | If a required Creator font or the Editor worker is unavailable, the UI shows an understandable error. Retrying after the resource becomes available succeeds and preserves the current fields or file selection. | Simulate a request failure and verify the resulting PDF after a successful retry. |
| QA-N06 | Page loading | A local k6 run ramps up to three concurrent users and holds for 15 seconds. It returns HTTP 200, p95 response below 1 s, p99 below 2 s, errors below 1%, and p95 waiting below 1 s. | `npm run perf`, k6 thresholds, and saved results qualify the local test profile. |
| QA-N07 | Release regression checks | GitHub Actions verifies the build before deployment. Post-deployment critical tests use the published pages. Sample PDF downloads are available as workflow artifacts. | Workflow YAML checks, job results, and saved PDFs. |
| QA-N08 | Coverage traceability | Each requirement ID has a concrete verification. Full acceptance requires evidence for all observable criteria. Skipped tests and missing results leave requirements open. | A requirements report links tests and results and computes the coverage reproducibly. |
| QA-N09 | First-party code coverage | All first-party browser functions, methods, and anonymous callbacks count in the static baseline. Release requires 100% of functions, lines, statements, and branches, with nonzero counters. Libraries and tests have separate origins. | Istanbul counters derived from static source analysis and passing tests. A zero counter or map mismatch blocks release. |
| QA-N10 | Output integrity | The downloaded PDF opens. Verify the page number or count, text, and where applicable, placement, colors, and preservation of original content. | Independent Poppler parsing or PDF rendering and pixel comparison. |

## Coverage measurements

1. Requirements coverage divides the number of fully verified requirements by the total, including nonfunctional requirements.
2. Function coverage divides first-party functions with a nonzero count by their static total. The baseline includes functions the browser has yet to compile, plus all anonymous handlers and callbacks.
3. Istanbul measures lines, statements, and branches separately. Release requires 100% for all four metrics. The matrix lists engines, inputs, and reproduced failures.
