# PDF Editor

PDF Editor opens existing PDFs in your browser. You can add text and annotations, rotate individual pages, and include an optional disclaimer. The preview shows the same version you will download.

[Open PDF Editor](https://chervonnyyanton.github.io/pdf-editor/) · [User guide](HOWTO.md) · [Browser agent workflow](llms.txt)

## Same result everywhere

PDF Editor can be used in four ways: the web app on GitHub Pages, the offline single file, the local CLI and the MCP server for AI agents. They run the same editor code, so only the way you work with it differs. For the same PDF and the same edits, every one of them produces the same file, byte for byte, and the tests check this on every change.

## Offline single file

`pdf-editor.html` is the whole editor in one file, with every library, font and PDF.js resource embedded. Download it from the [latest release](https://github.com/ChervonnyyAnton/pdf-editor/releases/latest) or from [GitHub Pages](https://chervonnyyanton.github.io/pdf-editor/pdf-editor.html), then open it from disk in any current browser. It makes no network requests. Settings saved from a file are stored by the browser for local files, which some browsers share between all local pages or clear.

## CLI and MCP

Use the bundled browser engine from a terminal or a local MCP client. [Install PDF Editor CLI and MCP](local/README.md)

## Run locally

You need Node.js 24 and Python 3.

```sh
npm ci --omit=optional
npm run serve
```

Open [http://127.0.0.1:4174/pdf-editor/](http://127.0.0.1:4174/pdf-editor/). `npm run build` generates the static site in `.pages/pdf-editor/`. The GitHub Actions workflow verifies the build and can publish it to GitHub Pages. Choose **Settings → Pages → Source → GitHub Actions** in the repository to enable it.

## Documents and settings

PDF.js renders the pages and pdf-lib writes the edited copy. The static build includes both libraries and the fonts. The document and your edits stay in the browser. The browser stores configuration changes when you save settings through the interface.

PDF Editor supports unencrypted PDFs up to 50 MiB. The text tool adds new blocks and preserves existing text. When you export changes to a signed document, the editor asks before creating a copy without digital signatures.

[Sample configuration](config.json) · [JSON schema](config-schema.json)

## Browser agents

[`llms.txt`](llms.txt) describes the visible controls, preview readiness signals, and workflow. The published site serves it at `/pdf-editor/llms.txt`.

The [Playwright quick start](agent/README.md) shows how an agent opens a local file, optionally adds text, and saves the download.

## Run checks

Install the Poppler tools used by the PDF tests, including `pdftotext`, `pdftoppm`, and `pdfsig`.

```sh
npm run lint
npx playwright install chromium firefox webkit
PDF_BROWSER_MATRIX=1 npm test
```

[Test evidence and release verification](docs/test-evidence.md)

## Contributing

People and AI agents are welcome to contribute. Open an issue for a bug or an idea, or send a pull request. The [contributing guide](CONTRIBUTING.md) explains the repository layout, setup, checks and review process. AI agents should also follow [AGENTS.md](AGENTS.md).
