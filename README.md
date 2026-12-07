# PDF Editor

PDF Editor opens existing PDFs in your browser. You can add text and annotations, rotate individual pages, and include an optional disclaimer. The preview shows the same version you will download.

[Open PDF Editor](https://chervonnyyanton.github.io/pdf-editor/) · [User guide](HOWTO.md) · [Browser agent workflow](llms.txt)

## Same result everywhere

PDF Editor can be used in four ways: the web app on GitHub Pages, the offline single file, the local CLI and the MCP server for AI agents. They run the same editor code, so only the way you work with it differs. For the same PDF and the same edits, every one of them produces the same file, byte for byte, and the tests check this on every change.

## Offline single file

`pdf-editor.html` is the whole editor in one file, with every library, font and PDF.js resource embedded. Download it from the [latest release](https://github.com/ChervonnyyAnton/pdf-editor/releases/latest) or from [GitHub Pages](https://chervonnyyanton.github.io/pdf-editor/pdf-editor.html), then open it from disk in any current browser. It makes no network requests. Settings saved from a file are stored by the browser for local files, which some browsers share between all local pages or clear.

## Test signature (fake, invalid)

For test data, PDF Editor can sign the last page with a **fake signature**. It looks like the Austrian PDF-AS signature block produced by [A-Trust PDF Sign](https://www.a-trust.at/pdfsign) with ID Austria (formerly Handy-Signatur): signer, UTC signing time, issuer, serial number, verification note and notice. The PDF also carries a real PAdES signature structure (`ETSI.CAdES.detached`), so signature panels and tools such as `pdfsig` can read it.

**The signature is invalid and has no legal effect.** It is made with a test key that is published in this repository, so anyone can produce it. Its certificate is self-signed and named `MUSTER Testsignatur – UNGÜLTIG`, so validators report it as untrusted. The block says so in German and English and uses a TEST mark instead of any official logo. It is not an electronic signature under eIDAS. Use it only to test software and workflows with test data. For a real signature, use [A-Trust PDF Sign](https://www.a-trust.at/pdfsign) or the [signature services of oesterreich.gv.at](https://www.oesterreich.gv.at/de/landingpages/pdf_signatur_services), and verify signatures at [signaturpruefung.gv.at](https://www.signaturpruefung.gv.at).

Choose the **Style**. *Clearly fake* draws a MUSTER banner and a TEST mark. *Close to real* draws the neutral PDF-AS layout, without a banner, logo or trust claim, to test how document management systems and LLM classifiers handle signature blocks. Both styles use the same invalid test certificate and say that the signature has no legal effect (“Testsignatur ohne Rechtswirkung”). Never use either style to deceive anyone.

Turn on “Add an invalid test signature”, enter a signer and, optionally, a signing time such as `2026-12-07T10:15:00Z`; empty means now. The same input and signing time give the same file in every interface.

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
