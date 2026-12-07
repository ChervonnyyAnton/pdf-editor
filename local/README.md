# PDF Editor CLI and MCP

Add text, highlights, underlines, and shapes to a PDF, rotate pages, or add a disclaimer. The CLI and MCP server drive the bundled PDF Editor browser application in headless Chromium. They use the same PDF processing code and configuration as the web interface.

## Install

Use Node.js 22 or later. Playwright supplies headless Chromium for supported Linux, macOS, and Windows systems.

```sh
npm install -g https://github.com/ChervonnyyAnton/pdf-editor/releases/download/v3.2.1/pdf-editor-local-3.2.1.tgz
pdf-editor install-browser
```

On Linux, `pdf-editor install-browser --with-deps` also installs Chromium's system libraries when needed. Package and browser installation require internet access. Editing runs offline with the bundled application and its fonts. Each invocation starts an isolated Chromium context and a temporary loopback server that serves only application assets. Input and output files stay on the local filesystem.

To build from source, run these commands from the repository root.

```sh
npm ci
npm pack ./local
npm install -g ./pdf-editor-local-3.2.1.tgz
pdf-editor install-browser
```

## Edit a PDF

```sh
pdf-editor inspect input.pdf
pdf-editor config > settings.json
pdf-editor edit input.pdf edited.pdf --disclaimer off --operations operations.json
pdf-editor edit input.pdf signed-test.pdf --disclaimer off --test-signature "Max Mustermann" --signed-at 2026-12-07T10:15:00Z
```

The `inspect` command reports one-based page numbers, the visible page width and height in points, and the current rotation. Save an ordered array of commands in `operations.json`.

```json
[
  { "type": "text", "page": 1, "at": [0.2, 0.3], "text": "Internal note", "size": 12 },
  { "type": "highlight", "page": 1, "from": [0.2, 0.45], "to": [0.6, 0.49] },
  { "type": "arrow", "page": 1, "from": [0.25, 0.7], "to": [0.65, 0.77], "color": "#006050" },
  { "type": "rectangle", "page": 1, "from": [0.1, 0.8], "to": [0.4, 0.88], "color": "#155724", "fillColor": "#c2efd1" },
  { "type": "rotate", "page": 2, "degrees": 90 }
]
```

Coordinates are fractions from 0 to 1, with `[0, 0]` at the visible top left and `[1, 1]` at the visible bottom right. A rotation changes the coordinate system for subsequent operations on that page. Omitting `page` selects page 1. Points are exact: the CLI hands them to the editor's own placement code, the one its keyboard controls use. Text can use `font` (`helvetica`, `times`, or `courier`), a point `size` exposed by the active settings, and `color`; each one you omit takes the configured default, not the previous operation's value. `highlight`, `underline`, `rectangle`, `ellipse`, and `arrow` take `from` and `to`. Text and marks accept `color` as `#RRGGBB`. `rectangle` and `ellipse` also accept `fillColor`: `#RRGGBB`, or `"same"` to fill with the outline color. Omit it for an outline only. `rotate` accepts clockwise turns of 90, 180, or 270 degrees. `drag` takes `from` and `to` and works like the Select tool: `from` on a corner or end of an addition, such as the `from` or `to` it was placed with, resizes or reshapes it, and `from` elsewhere on it moves the whole addition, kept on the page. Text only moves. The topmost addition at `from` on that page is dragged; a point on no addition fails. `{"type":"undo"}` removes the last text or annotation across pages.

`--config settings.json` applies the same configuration as the editor settings panel. `pdf-editor config --schema` prints its JSON schema. The web settings enable the disclaimer by default. Choose `--disclaimer off` for a clean edit, or omit `--operations` and turn the disclaimer off to export an exact copy.

`--test-signature NAME` adds a **fake, invalid** signature to the last page: a block in the layout of the Austrian PDF-AS signature block and a PAdES signature made with a published test key. It is for test data only and has no legal effect; see [Test signature](../README.md#test-signature-fake-invalid). `--signed-at` sets its UTC signing time; without it the signature uses the current time. `--signature-style realistic` draws the neutral layout for classifier tests instead of the default MUSTER banner (`sample`); it is still marked as a test without legal effect. The same input and signing time give the same bytes as the browser.

The editor accepts unencrypted PDFs up to 50 MiB, and the output path must be new. A changed signed PDF requires `--allow-remove-signatures` to save a copy without digital signatures. Review an added disclaimer's position because a large opaque overlay can cover existing content.

## Use with OpenCode or an MCP client

Run `pdf-editor mcp` as a local stdio server. An OpenCode project can use this `opencode.json`.

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "pdf-editor": {
      "type": "local",
      "command": ["pdf-editor", "mcp"],
      "enabled": true
    }
  }
}
```

Use the executable's absolute path if the MCP host has a different `PATH`. If you installed Chromium with a custom `PLAYWRIGHT_BROWSERS_PATH`, pass the same variable through the MCP host. Supply absolute file paths to specify exactly which files the client may read or create.

| Tool | Parameters |
| --- | --- |
| `pdf_editor_inspect` | `input` PDF path. |
| `pdf_editor_edit` | `input` and new `output` PDF paths, optional `operations` array, `config` object, `disclaimer` (`default`, `on`, or `off`), `allowRemoveSignatures` (defaults to `false`), and `testSignature` (`{ "signer": "…", "signedAt": "2026-12-07T10:15:00Z", "style": "sample" }`, `style` `sample` or `realistic`, fake and invalid, for test data only). |
| `pdf_editor_config` | Optional `schema` boolean. |

## Verify an installed package

From the repository root, build a tarball and run the installed-package smoke. It installs the tarball with lifecycle scripts disabled and exercises the CLI and the real MCP protocol.

```sh
npm ci
npm pack ./local
npm run test:local -- ./pdf-editor-local-3.2.1.tgz
```
