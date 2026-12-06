# PDF Editor agent instructions

`editor.mjs` contains the browser application. `index.html` defines the interface and built-in configuration. See `config.json` for an example and `config-schema.json` for the supported settings. The public build lives in `.pages/pdf-editor/` and is served at `/pdf-editor/`.

- Read [CONTRIBUTING.md](CONTRIBUTING.md) for the repository map, setup, checks and pull request rules that apply to every contributor, human or AI.
- After moving functions in the app source, run `node tests/update-function-map.mjs` and add rows for any new definitions.
- Before reviewing or editing, identify the affected requirements `E-Fxx`, `E-Nxx`, and `QA-Nxx`. [Specification](docs/specification.md) · [Common requirements](docs/common-requirements.md) · [Function map](docs/function-map.md)
- Follow the [Review and Remediation Rules](docs/review-and-remediation.md) when finding and fixing defects.
- Follow the [Validation and Verification Rules](docs/validation-and-verification.md) for acceptance, testing, and deployment verification.
- Test mappings are in `tests/requirements-app.json` and `tests/requirements-common.json`. See the [Test evidence protocol](docs/test-evidence.md) for commands and report formats.

Report the revision, checked requirements, actual results, and open items. Maintain 100% Istanbul coverage of first-party browser code for functions, lines, statements, and branch outcomes.
