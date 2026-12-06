# Browser function map

This map lists all 135 definitions in `editor.mjs`, using line and column numbers from the Istanbul static inventory. See the [editor specification](specification.md) for acceptance criteria.

`reports/function-coverage.json` records each definition's name, coordinates, call count, and passing tests. See [test evidence](test-evidence.md) for reproduction steps.

## Interface and state

| Coordinates | Function or callback | Contract | Requirements |
|---|---|---|---|
| 30:14 | byId | Finds a UI element by ID. | E-F01 |
| 71:10 | toast | Shows a notification in the live region and removes it after a delay. | E-F19, E-N04 |
| 76:27 | Notification frame | Makes the notification visible on the next animation frame. | E-F19 |
| 77:16 | Notification timer | Removes the notification after the configured delay. | E-F19 |
| 80:10 | log | Adds a timestamped event to the bounded diagnostic log when debugging is active. | E-F19 |
| 87:10 | setDebug | Updates log visibility, debug state, and the activation message. | E-F19 |
| 213:10 | updateControls | Updates availability of text application, download, undo, reset, navigation, and the current page number. | E-F01, E-F04, E-F11, E-F15–17 |
| 882:10 | selectTool | Selects a tool and its settings panel, color, canvas focusability, and accessible instruction. | E-F07, E-F10 |
| 906:10 | updateFillOptions | Shows the fill choice for rectangles and ellipses and the fill color for a custom fill. | E-F07, E-F09 |
| 1158:10 | updateDisclaimerLabel | Synchronizes the disclaimer switch label with the current disclaimer text. | E-F14 |
| 1244:68 | Tool selection | Selects the tool from its data-tool value and announces the change. | E-F07, E-F19 |
| 1257:47 | Debug toggle | Toggles diagnostic mode and calls setDebug. | E-F19 |

## Settings

| Coordinates | Function or callback | Contract | Requirements |
|---|---|---|---|
| 94:10 | parseConfig | Parses JSON, validates new settings against the configuration schema before saving, and merges nested defaults. Existing stored settings retain their legacy parsing rules. | E-F18 |
| 102:79 | Supported font | Checks whether the editor supports each configured font. | E-F18 |
| 103:79 | Valid font size | Checks whether the configured size is a positive integer in an accepted format. | E-F18 |
| 106:92 | Tool settings | Merges nested settings with their defaults. | E-F18 |
| 109:79 | Supported shape | Checks whether the renderer supports the configured shape. | E-F18 |
| 122:10 | loadConfig | Loads saved configuration, with the built-in version as the fallback for access or parse failures. | E-F01, E-F18 |
| 132:10 | addOptions | Creates list options from values and labels and selects a valid value. | E-F07, E-F18 |
| 133:42 | List option | Creates an Option from a value and label. | E-F18 |
| 134:21 | Option selection | Checks whether the preferred value exists in the list. | E-F18 |
| 137:10 | colorValue | Validates a six-digit RGB color and uses the fallback for invalid input. | E-F11, E-F14, E-F18 |
| 141:10 | applyConfig | Applies configured font, size, shape, tool, page command, disclaimer, and zoom settings. | E-F01, E-F05, E-F07, E-F14, E-F18 |
| 143:49 | Font labels | Maps configured font IDs to display options. | E-F18 |
| 144:34 | Font size units | Normalizes a configured size to a string in points. | E-F18 |
| 145:44 | Font size options | Populates the selector with normalized values and labels. | E-F18 |
| 149:77 | Shape options | Maps configured shape types to their labels. | E-F07, E-F18 |
| 156:26 | Active tool lookup | Finds the active tool button for fallback if the button becomes hidden. | E-F07, E-F18 |
| 162:56 | Zoom validation | Uses the preferred zoom when it exists in the visible list. | E-F05, E-F18 |
| 174:10 | toggleConfig | Toggles the JSON editor and reloads the active configuration on open. | E-F18 |
| 178:10 | reloadConfig | Restores the formatted active configuration. | E-F18 |
| 182:10 | saveConfig | Validates and saves settings, then updates the UI and PDF. Reports errors. | E-F18 |

## Document intake

| Coordinates | Function or callback | Contract | Requirements |
|---|---|---|---|
| 5:18 | assetUrl | Resolves a local asset URL relative to the browser module. | E-N01, E-N06 |
| 8:16 | prepareWorker | Loads the local worker module, provides a URL to PDF.js, and permits retry after failure. | E-F02, E-N03 |
| 11:65 | Worker loading | Checks the HTTP response and makes the worker available to PDF.js. | E-F02, E-N03 |
| 15:14 | Worker failure | Clears the failed worker load so it can be retried. | E-F03, E-N03 |
| 197:10 | openPDF | Opens a copy of the input bytes with local CMaps, standard fonts, WASM, and ICC resources. | E-F02, E-F20, E-N01 |
| 209:10 | dispose | Destroys a PDF.js task and handles cleanup errors. | E-F03, E-F17, E-N03 |
| 210:41 | Task cleanup failure | Logs a PDF.js task cleanup error. | E-N03, E-F19 |
| 232:10 | fileSize | Formats the opened file size. | E-F02 |
| 275:16 | loadFile | Validates and opens a file. Replaces the session only when the latest request succeeds. | E-F02–03, E-N03 |
| 1194:10 | resetEditor | Restores the empty editor state. | E-F17, E-N03 |
| 1213:38 | Drop-zone click | Opens the native file chooser. | E-F02, E-N04 |
| 1214:40 | Drop-zone keys | Opens the file chooser with Enter or Space and controls the default browser action. | E-F02, E-N04 |
| 1219:41 | Drag over | Allows the drop and highlights the drop zone. | E-F02 |
| 1223:42 | Drag leave | Clears the drop-zone highlight. | E-F02 |
| 1224:37 | File drop | Clears the highlight and passes the first dropped file to the loader. | E-F02 |
| 1229:38 | File input change | Loads the selected file and clears the input so the same file can be selected again. | E-F02, E-F03 |

## Preview

| Coordinates | Function or callback | Contract | Requirements |
|---|---|---|---|
| 342:10 | clearPreview | Cancels rendering, releases the temporary document, and clears the raster, status, and placement. | E-F03, E-F17, E-F20 |
| 798:16 | renderPDFPreview | Renders the current page within pixel limits, displays only the finished current raster, and updates render errors. | E-F04–05, E-F20, E-N03, E-N05 |
| 912:10 | navigate | Moves by an allowed page offset and updates the preview. | E-F04 |
| 1236:23 | Previous page | Passes an offset of −1 to navigation. | E-F04 |
| 1237:19 | Next page | Passes an offset of +1 to navigation. | E-F04 |
| 1253:47 | Zoom change | Saves the selected zoom and renders the current page. | E-F05 |
| 1269:35 | Window resize | Renders the preview again in fit-to-width mode. | E-F05 |

## Placement

| Coordinates | Function or callback | Contract | Requirements |
|---|---|---|---|
| 541:10 | point | Maps a visible position to PDF coordinates using the viewport. | E-F08, E-F11, E-F14 |
| 546:10 | viewportPoint | Maps the confirmed PDF anchor into the current preview to restore its guide and measure text. | E-F05, E-F08, E-F11 |
| 929:10 | clearPlacement | Releases pointer capture and clears the point, starting position, keyboard cursor, and announcement. | E-F07–08, E-F10, E-F17 |
| 940:10 | pointerPosition | Maps an event position into the visible page bounds. | E-F08 |
| 942:22 | fraction | Clamps a fractional page coordinate to the range 0 to 1. | E-F08 |
| 949:10 | showGuide | Displays the point or frame for the current gesture. | E-F08, E-F10 |
| 950:21 | percent | Converts a fractional guide coordinate to a CSS percentage. | E-F08, E-F10 |
| 959:40 | pointerdown | Starts a gesture with the primary pointer and captures it. | E-F08, E-F09 |
| 972:40 | pointermove | Updates the guide with the active pointer's coordinates. | E-F08, E-F09 |
| 976:38 | pointerup | Places a text point, waits for the second point, or completes a graphic. | E-F08, E-F09 |
| 988:10 | placeAnnotation | Validates length and shape type and records an annotation with color, page, and coordinates. | E-F08–10 |
| 1023:36 | Preview keys | Moves the keyboard cursor, confirms placement, or cancels the gesture. | E-F10, E-N04 |
| 551:10 | arrowHead | Computes arrowhead endpoints shared by export and the placement check. | E-F08–09 |
| 554:59 | Arrowhead endpoint | Projects one side of the arrowhead from the shaft direction. | E-F08–09 |
| 759:16 | annotationPaint | Prepares contrasting samples of the visible annotation appearances on the current viewport. | E-F08–09, E-F11, E-N02 |
| 763:20 | paint | Uses PDF.js to render the annotations against the supplied backdrop within the raster cap. | E-F08–09, E-F11 |
| 773:13 | Annotation operators | Includes the operators for annotation appearances and skips underlying page content. | E-F08–09, E-F11 |
| 783:10 | coveredByAnnotation | Checks whether painted annotations obscure the backdrop across the clipped placement bounds. | E-F08–09, E-F11 |
| 791:37 | Placement pixels | Reads the coverage samples inside the proposed placement area. | E-F08–09, E-F11 |
| 793:23 | Backdrop comparison | Checks whether an underlying color changes the rendered sample. | E-F08–09, E-F11 |
| 1001:27 | Horizontal extent | Collects the horizontal coordinates of the proposed mark. | E-F08–09 |
| 1002:27 | Vertical extent | Collects the vertical coordinates of the proposed mark. | E-F08–09 |
| 1128:44 | Text line coverage | Tests each nonblank wrapped line for coverage using visual whitespace, font metrics and baseline. | E-F11–13 |

## Text and fonts

| Coordinates | Function or callback | Contract | Requirements |
|---|---|---|---|
| 397:16 | loadFont | Loads and caches the TTF on demand and clears failed loads for retry. | E-F12, E-N03 |
| 398:58 | TTF response | Checks the HTTP response and returns font bytes for embedding. | E-F12, E-N03 |
| 401:14 | TTF failure | Clears the failed request from the cache so it can be retried. | E-F12, E-N03 |
| 408:16 | fontFor | Selects and caches a PDF font that covers the text. Reports missing glyphs. | E-F12 |
| 414:23 | supported | Checks if the selected font covers the full input. | E-F12 |
| 416:42 | Character support | Accepts a newline or a character covered by the font. | E-F12 |
| 427:26 | Fontkit adapter | Passes prepared glyphs to the PDF encoder or uses standard OpenType layout. | E-F12 |
| 428:44 | Adapted font creation | Registers a DejaVu Sans adapter for embedding font subsets. | E-F12 |
| 432:13 | encode | Encodes prepared glyph IDs through the font subset and releases the current run. | E-F12 |
| 447:10 | drawnTextWidth | Measures output line width using the chosen font's PDF encoding. | E-F13, E-F14 |
| 455:10 | shapeBidiLine | Reorders a line in paragraph context according to UAX #9, mirrors symbols, and shapes script-specific runs. | E-F12–14 |
| 457:43 | Source line index | Maps a line position to its logical index in the paragraph. | E-F12–13 |
| 480:45 | Mirrored character | Substitutes a mirrored character for an odd direction level when a mapping exists. | E-F12 |
| 483:62 | Single-script run | Extracts a source segment for OpenType shaping. | E-F12 |
| 494:10 | bidiLineWidth | Measures width from positioned glyphs at a specified physical size. | E-F13–14 |
| 497:33 | Glyph run width | Sums horizontal advances after shaping. | E-F13–14 |
| 500:10 | fontAscent | Computes font ascent in points from standard or embedded Unicode font metrics. | E-F13–14 |
| 506:10 | drawBidiText | Writes positioned glyphs in rotated coordinates with the logical ActualText. | E-F12–14 |
| 563:29 | Bidirectional layout selection | Checks for a line with resolved embedding levels. | E-F12 |
| 1058:10 | fitAnnotationText | Wraps and fits the text block using font metrics. Reports insufficient space. | E-F13 |
| 1059:21 | measure | Returns line width at the selected font and size. | E-F13 |
| 1060:21 | noSpace | Returns an error explaining that the available space is too small. | E-F13 |
| 1069:24 | Wrapped line insertion | Stores the logical line and its paragraph offset after wrapping. | E-F12–13 |
| 1073:27 | Line measurement in context | Measures a segment in its source paragraph or with standard font metrics. | E-F12–13 |
| 1101:16 | applyText | Prepares and applies a draft snapshot once to its session. Clears the draft if it stayed unchanged. | E-F11–13, E-N03 |
| 1143:49 | Logical annotation text | Combines wrapped lines to validate the embedded font. | E-F12–13 |

## Edits and disclaimer

| Coordinates | Function or callback | Contract | Requirements |
|---|---|---|---|
| 357:10 | pdfColor | Converts hexadecimal RGB components to a PDF drawing color. | E-F09, E-F11, E-F14 |
| 358:49 | RGB channel | Converts a pair of hex digits to a color component between 0 and 1. | E-F09, E-F14 |
| 363:10 | lengthInPoints | Converts supported physical lengths to points and detects invalid lengths. | E-F14 |
| 370:10 | disclaimerSettings | Reads UI values and normalizes disclaimer dimensions, opacity, and background. | E-F14 |
| 393:10 | cleanText | Normalizes the disclaimer symbol and removes excluded code points. | E-F14 |
| 559:16 | drawEdit | Writes text, a highlight, an underline, an ellipse, a rectangle, or an arrow to its page. | E-F09, E-F11–13 |
| 584:22 | line | Draws a shaft or arrowhead segment at the page scale. | E-F09 |
| 608:16 | creatorBannerRectangle | Reads the Creator disclaimer marker or matches PDF.js operators against the legacy frame geometry. | E-F14 |
| 619:18 | Legacy frame match | Allows coordinate tolerance when recognizing a legacy PDF frame. | E-F14 |
| 631:10 | bannerLayout | Selects space for the disclaimer using padding, CropBox, rotation, and any existing Creator banner. | E-F14 |
| 636:14 | fit | Fits the text and background size, padding, and position into the selected region. | E-F14 |
| 660:22 | Disclaimer overlap | Tests whether the rectangles intersect with a minimum gap. | E-F14 |
| 671:14 | Positive area | Keeps regions with positive width and height. | E-F14 |
| 672:14 | Region layout | Fits the disclaimer into an available region. | E-F14 |
| 672:55 | Region ranking | Orders regions by the largest readable font size, then width. | E-F14 |
| 677:16 | drawDisclaimer | Positions and draws a disclaimer independently on each page. | E-F14 |
| 921:10 | rotatePage | Updates and normalizes the current page's rotation increment. | E-F06 |
| 1246:41 | Disclaimer change | Updates the label, invalidates the PDF, and starts rendering. | E-F14, E-F20 |
| 1264:43 | Undo addition | Removes the latest annotation and updates the output. | E-F15 |

## Export

| Coordinates | Function or callback | Contract | Requirements |
|---|---|---|---|
| 240:58 | Signature permission names | Converts DocMDP, UR, and UR3 keys to PDF dictionary names. | E-F16 |
| 242:10 | documentSignatures | Finds signed values and associated permission entries in the source PDF. | E-F16, E-N02 |
| 245:72 | Signature value check | Finds a signature dictionary by ByteRange and retains the dictionary containing that value. | E-F16, E-N02 |
| 250:79 | Permission filter | Keeps certification and signature permission keys present in the PDF. | E-F16 |
| 254:10 | clearSignatures | Removes invalidated signature values, appearances, and permissions from the edited copy. | E-F16, E-N02 |
| 716:10 | getOutput | Snapshots edits, protects shared content arrays, and returns a cached output or the original bytes. | E-F15–16, E-F20, E-N02–03 |
| 722:21 | Output generation | Replays an immutable snapshot of the edits, rotations, and disclaimer. | E-F15, E-F16, E-F20, E-N02 |
| 729:72 | Edited page lookup | Maps the annotation's page number to a page that needs new output. | E-F20, E-N02 |
| 744:23 | Failed output cleanup | Allows the current output revision to be rebuilt after a failure. | E-F16, E-F20, E-N03 |
| 750:10 | updateDocument | Invalidates the previous output after an edit and starts a new preview. | E-F06, E-F09, E-F11, E-F14–15, E-F20 |
| 1162:16 | exportPDF | Downloads the current session's output with a safe filename and handles errors, locking, and URL cleanup. | E-F16, E-N03 |
| 1183:20 | URL revocation | Releases the download URL after 30 seconds. | E-F16, E-N03 |
