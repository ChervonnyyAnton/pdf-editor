# Use PDF Editor

## Open and save a PDF

1. Open [PDF Editor](https://chervonnyyanton.github.io/pdf-editor/) or start it locally with `npm run serve`.
2. Drop a PDF on **Drag a PDF here or click to choose a file**, or activate that control to open the file picker. The size limit is 50 MiB.
3. Choose a tool, edit the page, and inspect the preview.
4. Review **Enable disclaimer** before exporting. Use the sidebar to change the disclaimer text, color, and position. Check the preview after changing the settings because a large opaque disclaimer can cover page content.
5. Save the result with **Download PDF**.

To download the exact original bytes, leave the document unchanged and turn off the disclaimer. With edits to a signed PDF, you can confirm download of a copy without digital signatures or cancel.

## Place text and annotations

Choose **Text tool**, click a point in the preview, and enter your text. The selected point stays at the same PDF coordinates when the preview resizes or you change zoom. Set the font, size, and color if needed. Select **Apply text to PDF** to place the block.

| Control | Action |
| --- | --- |
| **Select** | Drag an addition on the current page to move it, or drag a corner or end handle to resize or reshape it. Text only moves and an underline stays horizontal. With the keyboard, Enter selects the next addition, the arrow keys move it, Alt with the arrow keys moves its end or corner, Shift takes larger steps and Escape clears the selection. |
| **Highlight** | Drag a rectangle or click its start and end points. |
| **Underline** | Choose the start and end points of an underline. |
| **Shape** | Choose a rectangle, ellipse, or arrow, then place its start and end points. For a rectangle or ellipse, **Fill** chooses no fill, the outline color, or **Other color** with its own **Fill color**. |
| **Rotate page** | Rotate the current page by 90 degrees. |
| **Undo last annotation** | Undo the most recent text or annotation. |

Existing PDF annotations, including form fields and stamps, appear above additions to page content. If an opaque annotation covers the entire placement area, choose another position and apply the edit again. The editor keeps the text draft and allows partially covered placements.

For keyboard placement, choose a tool and focus **PDF preview**. Use the arrow keys to move the point and hold Shift for larger steps. Enter confirms the point and focuses the text field when using the text tool. For annotations, confirm the start and end points separately. Escape cancels the current placement.

## Change settings

1. Open **Edit configuration** in the sidebar.
2. Edit the JSON in **JSON configuration**. Use the [sample](config.json) and [schema](config-schema.json) as references.
3. Select **Save configuration**. The editor validates new settings against the schema and stores them locally for this website. Invalid settings leave your current configuration intact.

`editor.text` controls fonts, sizes, and the starting color. `editor.annotations` controls Highlight, Underline, and Shape. `editor.page` controls navigation, zoom, and rotation. Saving with `zoom: false` immediately locks the preview at `defaultZoom`. `disclaimer` controls the initial checkbox and text, and `disclaimer.pdf` controls the appearance. If a Creator notice occupies the preferred position, the editor looks for another spot for the disclaimer.

Keep the required `app` object. An empty object is valid. Its fields, `_description`, `_version`, `editor.annotations.comment`, and `export` are metadata. The editor exports PDF through the libraries included in the build.

## End a session

**Reset editor** unloads the PDF, discards edits, and can cancel a pending file load. If the document changes during export, start the download again. If the preview displays an error, resolve its cause and select **Refresh preview**. Use **Debug** or `?debug=true` to access the diagnostic log.

[Browser agents and runnable example](README.md#browser-agents)
