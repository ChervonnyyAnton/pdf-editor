# Browser agent workflow

A browser agent can open a PDF through the standard interface, optionally add text, and save the browser download. The [browser-readable guide](../llms.txt) lists the visible controls, keyboard interactions, and preview readiness signals.

## Run the example

Install Node.js 24 and the project dependencies. Start the app from this repository in one terminal.

```sh
npm ci --omit=optional
npx playwright install chromium
npm run serve
```

Run the example from the repository in a second terminal.

```sh
node agent/edit-pdf.mjs input.pdf output.pdf "Internal note"
```

The example opens Chromium, turns off the default disclaimer, and waits for page one. The optional third argument places text in the center of the page. Choose a new output path. If a signed PDF requires confirmation, the example cancels the download and displays the prompt.

`APP_URL` can point to a trusted instance of the editor. `CHROMIUM_PATH` can point to an existing Chromium executable. Verify the app address before selecting a local PDF.

To edit PDFs from a local MCP client or terminal, use the [PDF Editor CLI and MCP package](../local/README.md).
