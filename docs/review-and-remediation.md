# PDF Editor review and remediation rules

## Review

1. Establish the scope and baseline revision. Read the diff, callers, inputs, and observable results. Identify requirement IDs and their mapped tests. [Function map](function-map.md) · [Specification](specification.md)
2. Prioritize incorrect output, data loss, network disclosure, load failures, and export regressions. Check normal use, boundaries, dependency failures, and retries.
3. For each finding, record `file:line`, the requirement ID, reproduction conditions, expected and actual behavior, impact, and evidence. Label unverified hypotheses.
4. Prioritize by impact. P0 covers data loss, disclosure, or major unavailability. P1 covers a critical flow failure or incorrect PDF. P2 covers a reproducible defect on a limited path. P3 covers a concrete maintainability improvement. Sort findings by severity and provide the evidence.

## Editor checks

- Follow session identity from selecting a file through worker setup, parsing, first-page load, rendering, edits, and export. Once the file changes or is reset, an old operation must leave the new session and its messages intact.
- Check PDF.js task disposal, cancellation of stale renders, and invalidation of outdated results within the same session.
- For geometry, check `MediaBox`, `CropBox`, `UserUnit`, rotation, and scale. Compare pointer and keyboard coordinates with the exported PDF. Verify that edits stay on their intended pages.
- Check that controlled fixtures preserve source pages, text, fonts, attachments, forms, and metadata. An unchanged PDF exports byte for byte. Examine the source, downloaded file, and reopened result.
- Exercise worker, font, rendering, and save failures, damaged and encrypted files, replacement during an operation, and successful retries. Include size boundaries and repeated PDF extensions.

## Remediation

1. Add a failing test for a reproduced defect through the normal entry point or reachable dependency boundary. Confirm the failure on the baseline and record the reason.
2. Fix the cause at a shared layer and retain compatibility with existing configurations and files. Exercise partial failures, retries, or concurrent operations when relevant.
3. Before removing unreachable code, confirm the invariant in callers, validation, or the pinned dependency contract. Explain the removal and its effect on the Istanbul baseline.
4. Simulate dependency failures by controlling the network, clock, File API, or library call. Run the full application handler, await an observable completion, then inspect application state and the PDF.
5. Update the specification, function map, and requirement mappings when a contract or definition location changes. Keep meaningful test assertions, coverage maps, and raw counters intact.

After a fix, confirm the scenario, run the related regressions, and apply the [validation and verification rules](validation-and-verification.md). Link each fix to its verification and report open findings.
