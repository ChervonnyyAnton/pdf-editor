# Changelog

## 3.3.0

### New

- **Wider, resizable toolbar sidebar.** The desktop sidebar now defaults to `460px` and can be resized between `300px` and `min(720px, 65vw)` via the vertical splitter (`#sidebarResizer`) using pointer drag, keyboard (`ArrowLeft`/`ArrowRight`, `Shift` for larger steps, `Home`/`End`), or double-click to reset.

### Fixed

- Removed the `.tool-btn` CSS transition so active-tool state changes immediately without transient mid-transition contrast failures.

## 3.2.1

### Fixed

- The same page fractions now give the same PDF bytes in any browser window size, so the web app and the single file match the CLI and MCP byte for byte. Preview pixels depend on the window, and their floating-point noise reached the PDF coordinates; coordinates are now rounded to a millionth of a point.

## 3.2.0

### New

- **Move, resize and reshape additions.** With Select, drag a text, highlight, underline or shape to move it, or drag a corner or end to resize or reshape it, until you reset the editor. Text only moves, and an underline stays horizontal. Keyboard: Enter selects the next addition on the page, the arrow keys move it, Alt with the arrow keys moves its end or corner, Shift takes larger steps, Escape clears the selection. The CLI and MCP accept a `drag` operation with `from` and `to` page fractions and use the same code.
- **Test signature style.** “Style” chooses *Clearly fake* (MUSTER banner and TEST mark, the default) or *Close to real*: the neutral PDF-AS layout without banner, logo or trust claim, for testing how document management systems and LLM classifiers handle signature blocks. Both use the same invalid test certificate and state that the signature has no legal effect. The CLI accepts `--signature-style`, and MCP accepts `testSignature.style`.

### Fixed

- A browser test read the page before it was drawn again after Reset.

## 3.1.0

### New

- **Test signature (fake, invalid).** “Add an invalid test signature” signs the last page for test data. The visible block follows the Austrian PDF-AS signature block used by A-Trust PDF Sign and ID Austria (formerly Handy-Signatur). The PDF carries a PAdES `ETSI.CAdES.detached` signature made with a published test key and a self-signed `MUSTER Testsignatur – UNGÜLTIG` certificate, so validators report it as untrusted. The block states in German and English that the signature is fake, invalid and only for test data and testing. The CLI accepts `--test-signature` and `--signed-at`, and MCP accepts `testSignature`. With the same signing time every interface produces the same bytes.

## 3.0.0

### New

- **Shape fill.** Rectangles and ellipses can be filled with the outline color or another color. The CLI and MCP accept `fillColor` (a hex color or `same`).
- **Offline single file.** `pdf-editor.html` contains the whole editor, with every library, font and PDF.js resource embedded. Open it from disk; it makes no network requests. It is published on GitHub Pages and attached to each release.
- **Footer** with a copyright notice, a link to the repository and an invitation to contribute.

### Improved

- Color pickers show the selected color. Disabled buttons look disabled.
- Adding or undoing an annotation and rotating a page are announced with the edit and page number. Errors and warnings stay on screen for 8 seconds.
- Configuration errors appear under the text area, mark it invalid and move focus to it. Opening the configuration panel scrolls to it and focuses the text area.
- Reset asks for confirmation before discarding edits. Rotate and Reset have distinct icons.
- Keyboard focus returns to the text box after applying text, to the page after the last undo, and to the other page button when Previous or Next reaches the end.
- At most three notifications are on screen at a time.
- The offline single file runs PDF.js in a background worker, so large PDFs no longer freeze the page, and its notices list every embedded license.
- The CLI and MCP place edits at exact page fractions, up to the page edge, through the same code as keyboard placement. A text operation without a font, size or color uses the configured default instead of the previous operation's style.
- Larger touch targets on phones, and the preview no longer scrolls inside the page on narrow screens.
- The settings schema checks fonts, sizes, colors and lengths more strictly.
- PDFs with a damaged page tree are rejected with a clear message instead of exporting the wrong pages.

### For contributors

- [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, checks and pull requests for people and AI agents.
- `node tests/update-function-map.mjs` keeps the function map in step with the source.
- The installed-package test reads the version from the package and checks that the app and the CLI share it.
