# Changelog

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
- Keyboard focus returns to the text box after applying text and to the page after the last undo.
- Larger touch targets on phones, and the preview no longer scrolls inside the page on narrow screens.
- The settings schema checks fonts, sizes, colors and lengths more strictly.
- PDFs with a damaged page tree are rejected with a clear message instead of exporting the wrong pages.

### For contributors

- [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, checks and pull requests for people and AI agents.
- `node tests/update-function-map.mjs` keeps the function map in step with the source.
- The installed-package test reads the version from the package and checks that the app and the CLI share it.
