# Browser function map

This map lists all 194 definitions in `editor.mjs`, using line and column numbers from the Istanbul static inventory. See the [editor specification](specification.md) for acceptance criteria.

`reports/function-coverage.json` records each definition's name, coordinates, call count, and passing tests. See [test evidence](test-evidence.md) for reproduction steps.

## Interface and state

| Coordinates | Function or callback | Contract | Requirements |
|---|---|---|---|
| 5:18 | assetUrl | Resolves a local asset URL relative to the browser module. | E-N01, E-N06 |
| 9:16 | prepareWorker | Loads the local worker module once, starts it from a data: URL (which also works from file://), and permits retry after failure. | E-F02, E-N03 |
| 12:65 | Worker loading | Checks the HTTP response and creates the PDF.js worker that every document shares. | E-F02, E-N03 |
| 19:14 | Worker failure | Clears the failed worker load so it can be retried. | E-F03, E-N03 |
| 34:14 | byId | Finds a UI element by ID. | E-F01 |
| 84:10 | toast | Shows a notification in the live region and removes it after a delay. | E-F19, E-N04 |
| 91:50 | Notification limit | Removes older notices so at most three are on screen. | E-F19, E-N04 |
| 92:27 | Notification frame | Makes the notification visible on the next animation frame. | E-F19 |
| 94:16 | Notification timer | Removes a success notice after 3.3 s and an error or warning after 8 s. | E-F19 |
| 97:10 | log | Adds a timestamped event to the bounded diagnostic log when debugging is active. | E-F19 |
| 104:10 | setDebug | Updates log visibility, debug state, and the activation message. | E-F19 |
| 111:10 | parseConfig | Parses JSON, validates new settings against the configuration schema before saving, and merges nested defaults. Existing stored settings retain their legacy parsing rules. | E-F18 |
| 119:79 | Supported font | Checks whether the editor supports each configured font. | E-F18 |
| 120:79 | Valid font size | Checks whether the configured size is a positive integer in an accepted format. | E-F18 |
| 123:92 | Tool settings | Merges nested settings with their defaults. | E-F18 |
| 126:79 | Supported shape | Checks whether the renderer supports the configured shape. | E-F18 |
| 139:10 | loadConfig | Loads saved configuration, with the built-in version as the fallback for access or parse failures. | E-F01, E-F18 |
| 149:10 | addOptions | Creates list options from values and labels and selects a valid value. | E-F07, E-F18 |
| 150:42 | List option | Creates an Option from a value and label. | E-F18 |
| 151:21 | Option selection | Checks whether the preferred value exists in the list. | E-F18 |
| 154:10 | colorValue | Validates a six-digit RGB color and uses the fallback for invalid input. | E-F11, E-F14, E-F18 |
| 158:10 | applyConfig | Applies configured font, size, shape, tool, page command, disclaimer, and zoom settings. | E-F01, E-F05, E-F07, E-F14, E-F18 |
| 160:49 | Font labels | Maps configured font IDs to display options. | E-F18 |
| 161:34 | Font size units | Normalizes a configured size to a string in points. | E-F18 |
| 162:44 | Font size options | Populates the selector with normalized values and labels. | E-F18 |
| 165:77 | Shape options | Maps configured shape types to their labels. | E-F07, E-F18 |
| 172:26 | Active tool lookup | Finds the active tool button for fallback if the button becomes hidden. | E-F07, E-F18 |
| 178:56 | Zoom validation | Uses the preferred zoom when it exists in the visible list. | E-F05, E-F18 |
| 190:10 | toggleConfig | Toggles the JSON editor and reloads the active configuration on open. | E-F18 |
| 200:10 | reloadConfig | Restores the formatted active configuration. | E-F18 |
| 205:10 | showConfigError | Shows or clears the persistent configuration error and marks the text area invalid. | E-F18, E-N04 |
| 212:10 | saveConfig | Validates and saves settings, then updates the UI and PDF. Reports errors. | E-F18 |
| 232:5 | AssetData constructor | Keeps the PDF.js resource base URLs. | E-F02, E-N01 |
| 236:5 | AssetData.fetch | Loads a CMap, standard font or WASM file through the page fetch, so the single-file build can serve it. | E-F02, E-N01 |
| 243:10 | openPDF | Opens a copy of the input bytes with local CMaps, standard fonts, WASM, and ICC resources. | E-F02, E-F20, E-N01 |
| 258:10 | dispose | Destroys a PDF.js task and handles cleanup errors. | E-F03, E-F17, E-N03 |
| 259:41 | Task cleanup failure | Logs a PDF.js task cleanup error. | E-N03, E-F19 |
| 262:10 | updateControls | Updates availability of text application, download, undo, reset, navigation, and the current page number. | E-F01, E-F04, E-F11, E-F15–17 |
| 286:10 | fileSize | Formats the opened file size. | E-F02 |
| 294:58 | Signature permission names | Converts DocMDP, UR, and UR3 keys to PDF dictionary names. | E-F16 |
| 296:10 | documentSignatures | Finds signed values and associated permission entries in the source PDF. | E-F16, E-N02 |
| 299:72 | Signature value check | Finds a signature dictionary by ByteRange and retains the dictionary containing that value. | E-F16, E-N02 |
| 304:79 | Permission filter | Keeps certification and signature permission keys present in the PDF. | E-F16 |
| 308:10 | clearSignatures | Removes invalidated signature values, appearances, and permissions from the edited copy. | E-F16, E-N02 |
| 329:16 | loadFile | Validates and opens a file. Replaces the session only when the latest request succeeds. | E-F02–03, E-N03 |
| 396:10 | clearPreview | Cancels rendering, releases the temporary document, and clears the raster, status, and placement. | E-F03, E-F17, E-F20 |
| 411:10 | pdfColor | Converts hexadecimal RGB components to a PDF drawing color. | E-F09, E-F11, E-F14 |
| 412:49 | RGB channel | Converts a pair of hex digits to a color component between 0 and 1. | E-F09, E-F14 |
| 417:10 | lengthInPoints | Converts supported physical lengths to points and detects invalid lengths. | E-F14 |
| 424:10 | disclaimerSettings | Reads UI values and normalizes disclaimer dimensions, opacity, and background. | E-F14 |
| 447:10 | cleanText | Normalizes the disclaimer symbol and removes excluded code points. | E-F14 |
| 451:16 | loadFont | Loads and caches the TTF on demand and clears failed loads for retry. | E-F12, E-N03 |
| 452:58 | TTF response | Checks the HTTP response and returns font bytes for embedding. | E-F12, E-N03 |
| 455:14 | TTF failure | Clears the failed request from the cache so it can be retried. | E-F12, E-N03 |
| 462:16 | fontFor | Selects and caches a PDF font that covers the text. Reports missing glyphs. | E-F12 |
| 468:23 | supported | Checks if the selected font covers the full input. | E-F12 |
| 470:42 | Character support | Accepts a newline or a character covered by the font. | E-F12 |
| 481:26 | Fontkit adapter | Passes prepared glyphs to the PDF encoder or uses standard OpenType layout. | E-F12 |
| 482:44 | Adapted font creation | Registers a DejaVu Sans adapter for embedding font subsets. | E-F12 |
| 486:13 | encode | Encodes prepared glyph IDs through the font subset and releases the current run. | E-F12 |
| 501:10 | drawnTextWidth | Measures output line width using the chosen font's PDF encoding. | E-F13, E-F14 |
| 509:10 | shapeBidiLine | Reorders a line in paragraph context according to UAX #9, mirrors symbols, and shapes script-specific runs. | E-F12–14 |
| 511:43 | Source line index | Maps a line position to its logical index in the paragraph. | E-F12–13 |
| 534:45 | Mirrored character | Substitutes a mirrored character for an odd direction level when a mapping exists. | E-F12 |
| 537:62 | Single-script run | Extracts a source segment for OpenType shaping. | E-F12 |
| 548:10 | bidiLineWidth | Measures width from positioned glyphs at a specified physical size. | E-F13–14 |
| 551:33 | Glyph run width | Sums horizontal advances after shaping. | E-F13–14 |
| 554:10 | fontAscent | Computes font ascent in points from standard or embedded Unicode font metrics. | E-F13–14 |
| 560:10 | drawBidiText | Writes positioned glyphs in rotated coordinates with the logical ActualText. | E-F12–14 |
| 595:10 | point | Maps a visible position to PDF coordinates using the viewport. | E-F08, E-F11, E-F14 |
| 598:19 | exact | Rounds a PDF coordinate to a millionth of a point, so the window size cannot change the bytes. | E-N08 |
| 603:10 | viewportPoint | Maps the confirmed PDF anchor into the current preview to restore its guide and measure text. | E-F05, E-F08, E-F11 |
| 608:10 | arrowHead | Computes arrowhead endpoints shared by export and the placement check. | E-F08–09 |
| 611:59 | Arrowhead endpoint | Projects one side of the arrowhead from the shaft direction. | E-F08–09 |
| 616:16 | drawEdit | Writes text, a highlight, an underline, an ellipse, a rectangle, or an arrow to its page. | E-F09, E-F11–13 |
| 620:29 | Bidirectional layout selection | Checks for a line with resolved embedding levels. | E-F12 |
| 641:22 | line | Draws a shaft or arrowhead segment at the page scale. | E-F09 |
| 665:16 | creatorBannerRectangle | Reads the Creator disclaimer marker or matches PDF.js operators against the legacy frame geometry. | E-F14 |
| 676:18 | Legacy frame match | Allows coordinate tolerance when recognizing a legacy PDF frame. | E-F14 |
| 688:10 | bannerLayout | Selects space for the disclaimer using padding, CropBox, rotation, and any existing Creator banner. | E-F14 |
| 693:14 | fit | Fits the text and background size, padding, and position into the selected region. | E-F14 |
| 717:22 | Disclaimer overlap | Tests whether the rectangles intersect with a minimum gap. | E-F14 |
| 728:14 | Positive area | Keeps regions with positive width and height. | E-F14 |
| 729:14 | Region layout | Fits the disclaimer into an available region. | E-F14 |
| 729:55 | Region ranking | Orders regions by the largest readable font size, then width. | E-F14 |
| 734:16 | drawDisclaimer | Positions and draws a disclaimer independently on each page. | E-F14 |
| 774:10 | sha256 | Hashes bytes with SHA-256 in plain JavaScript, which also works where `crypto.subtle` is unavailable. | E-F21 |
| 777:26 | Prime test | Finds the first 64 primes for the SHA-256 constants. | E-F21 |
| 780:26 | Round constant | Derives a SHA-256 round constant from a cube root. | E-F21 |
| 781:36 | Initial hash | Derives a SHA-256 initial hash word from a square root. | E-F21 |
| 787:20 | Rotate right | Rotates a 32-bit word. | E-F21 |
| 800:45 | Hash update | Adds a compressed block to the running hash. | E-F21 |
| 802:18 | Hex digest | Formats a hash word as hexadecimal. | E-F21 |
| 833:10 | testSignatureSettings | Normalizes the signer, checks a UTC signing time, defaulting to now, and keeps the chosen style. | E-F21 |
| 844:10 | drawTestSignature | Draws the PDF-AS-style block, marked invalid, upright at the bottom of the last page and adds the signature field. | E-F21 |
| 861:18 | Signature text wrap | Wraps a cell's text at word breaks and then at characters. | E-F21 |
| 862:9 | Signature text width | Measures text for word wrapping. | E-F21 |
| 862:65 | Signature line split | Splits a line that is still wider than its cell. | E-F21 |
| 877:11 | Signature row | Wraps a label and value and sizes the row. | E-F21 |
| 883:48 | Signature height | Adds the row heights. | E-F21 |
| 917:69 | Widget corner | Maps a block corner onto the rotated page for the widget rectangle. | E-F21 |
| 941:10 | signTestSignature | Fills in the byte range and writes the CMS signature made with the published test key. | E-F21 |
| 947:19 | ASCII patch | Writes ASCII text into the saved bytes. | E-F21 |
| 947:62 | Character code | Converts a character to its byte. | E-F21 |
| 953:17 | Hex encoder | Formats bytes as hexadecimal. | E-F21 |
| 953:42 | Hex byte | Formats one byte. | E-F21 |
| 954:19 | Hex decoder | Parses hexadecimal into bytes. | E-F21 |
| 954:64 | Hex pair | Parses one byte. | E-F21 |
| 956:17 | DER encoder | Encodes a tag, its length, and its contents. | E-F21 |
| 962:71 | Certificate byte | Decodes the test certificate. | E-F21 |
| 1013:122 | Signature values | Collects the value texts that select the signature font. | E-F21 |
| 985:10 | getOutput | Snapshots edits, protects shared content arrays, and returns a cached output or the original bytes. | E-F15–16, E-F20, E-N02–03 |
| 992:21 | Output generation | Replays an immutable snapshot of the edits, rotations, and disclaimer. | E-F15, E-F16, E-F20, E-N02 |
| 1000:76 | Edited page lookup | Maps the annotation's page number to a page that needs new output. | E-F20, E-N02 |
| 1020:23 | Failed output cleanup | Allows the current output revision to be rebuilt after a failure. | E-F16, E-F20, E-N03 |
| 1026:10 | updateDocument | Invalidates the previous output after an edit and starts a new preview. | E-F06, E-F09, E-F11, E-F14–15, E-F20 |
| 1035:16 | annotationPaint | Prepares contrasting samples of the visible annotation appearances on the current viewport. | E-F08–09, E-F11, E-N02 |
| 1039:20 | paint | Uses PDF.js to render the annotations against the supplied backdrop within the raster cap. | E-F08–09, E-F11 |
| 1049:13 | Annotation operators | Includes the operators for annotation appearances and skips underlying page content. | E-F08–09, E-F11 |
| 1059:10 | coveredByAnnotation | Checks whether painted annotations obscure the backdrop across the clipped placement bounds. | E-F08–09, E-F11 |
| 1067:37 | Placement pixels | Reads the coverage samples inside the proposed placement area. | E-F08–09, E-F11 |
| 1069:23 | Backdrop comparison | Checks whether an underlying color changes the rendered sample. | E-F08–09, E-F11 |
| 1074:16 | renderPDFPreview | Renders the current page within pixel limits, displays only the finished current raster, and updates render errors. | E-F04–05, E-F20, E-N03, E-N05 |
| 1160:10 | selectTool | Selects a tool and its settings panel, color, canvas focusability, and accessible instruction. | E-F07, E-F10 |
| 1186:10 | updateFillOptions | Shows the fill choice for rectangles and ellipses and the fill color for a custom fill. | E-F07, E-F09 |
| 1192:10 | navigate | Moves by an allowed page offset and updates the preview. | E-F04 |
| 1201:10 | rotatePage | Updates and normalizes the current page's rotation increment. | E-F06 |
| 1210:10 | clearPlacement | Releases pointer capture and clears the point, starting position, keyboard cursor, and announcement. | E-F07–08, E-F10, E-F17 |
| 1221:10 | pointerPosition | Maps an event position into the visible page bounds. | E-F08 |
| 1223:22 | fraction | Clamps a fractional page coordinate to the range 0 to 1. | E-F08 |
| 1230:10 | showGuide | Displays the point or frame for the current gesture. | E-F08, E-F10 |
| 1231:21 | percent | Converts a fractional guide coordinate to a CSS percentage. | E-F08, E-F10 |
| 1240:40 | pointerdown | Starts a gesture with the primary pointer and captures it; with Select, selects the addition under it. | E-F08, E-F09, E-F22 |
| 1261:40 | pointermove | Updates the guide, or the dragged selection frame, with the active pointer's coordinates. | E-F08, E-F09, E-F22 |
| 1267:38 | pointerup | Places a text point, waits for the second point, completes a graphic, or finishes a Select drag. | E-F08, E-F09, E-F22 |
| 1283:42 | Pointer cancel | Ends the gesture and restores the selection frame. | E-F08, E-F22 |
| 1289:10 | tooSmall | Checks that a graphic has a visible extent for its type. | E-F08–10, E-F22 |
| 1299:10 | graphicCovered | Checks whether an existing PDF annotation would hide the whole graphic. | E-F08–10, E-F22 |
| 1310:10 | placeAnnotation | Validates length and shape type and records an annotation with color, page, and coordinates. | E-F08–10 |
| 1304:27 | Horizontal extent | Collects the horizontal coordinates of the proposed mark. | E-F08–09 |
| 1305:27 | Vertical extent | Collects the vertical coordinates of the proposed mark. | E-F08–09 |
| 1336:10 | editName | Names an edit for add and undo announcements. | E-F08–10, E-F19 |
| 1345:10 | editPoints | Returns an addition's anchor points in preview coordinates. | E-F22 |
| 1346:20 | Preview point | Converts a PDF point to preview coordinates. | E-F22 |
| 1350:10 | editHandles | Returns the handles of an addition: none for text, two ends for lines, four corners for areas. | E-F22 |
| 1354:29 | Box corner | Builds a corner from the x and y of the two ends. | E-F22 |
| 1357:10 | editAt | Finds the topmost addition and handle at a point on the current page. | E-F22 |
| 1362:60 | Handle hit | Checks whether a point is within reach of a handle. | E-F22 |
| 1377:10 | draggedPoints | Computes an addition's points after a move, kept on the page, or after a handle drag. | E-F22 |
| 1381:19 | clamp | Limits a value to a range. | E-F22 |
| 1384:31 | Horizontal points | Collects the x coordinates of an addition. | E-F22 |
| 1385:31 | Vertical points | Collects the y coordinates of an addition. | E-F22 |
| 1388:27 | Moved point | Offsets one point by the clamped move. | E-F22 |
| 1397:10 | dragEdit | Validates a drag like a new addition and replaces the addition with its moved or resized copy. | E-F22 |
| 1409:34 | PDF point | Converts a preview point back to PDF coordinates. | E-F22 |
| 1419:10 | showSelection | Draws the selection frame and handles, or hides them when nothing on the page is selected. | E-F22 |
| 1428:21 | percent | Converts a preview coordinate to a CSS percentage. | E-F22 |
| 1432:42 | Handle position | Describes a handle by its center. | E-F22 |
| 1432:90 | Selection element | Creates the frame, sized to the addition, or a fixed-size handle. | E-F22 |
| 1442:10 | selectEdit | Selects an addition and announces it with its page. | E-F22, E-N04 |
| 1448:36 | Preview keys | Moves the keyboard cursor, confirms placement, or cancels the gesture; with Select, hands the key to selectionKey. | E-F10, E-F22, E-N04 |
| 1479:10 | selectionKey | Cycles, moves, resizes or clears the selection from the keyboard. | E-F22, E-N04 |
| 1480:42 | Additions on page | Lists the additions on the current page. | E-F22 |
| 1501:39 | Exact drag event | Drags between page fractions; the CLI and MCP use it with the same code as the pointer. | E-F22, E-N08 |
| 1510:40 | Exact point event | Chooses a point given as page fractions; the CLI and MCP use it to place edits exactly. | E-F10, E-N08 |
| 1512:10 | choosePoint | Sets the text anchor, the first corner, or places the annotation at a point, for the keyboard and the exact point event. | E-F10, E-N04, E-N08 |
| 1524:10 | showPosition | Shows the guide and announces the position as percentages of the page. | E-F10, E-N04 |
| 1532:10 | fitAnnotationText | Wraps and fits the text block using font metrics. Reports insufficient space. | E-F13 |
| 1533:21 | measure | Returns line width at the selected font and size. | E-F13 |
| 1534:21 | noSpace | Returns an error explaining that the available space is too small. | E-F13 |
| 1543:24 | Wrapped line insertion | Stores the logical line and its paragraph offset after wrapping. | E-F12–13 |
| 1547:27 | Line measurement in context | Measures a segment in its source paragraph or with standard font metrics. | E-F12–13 |
| 1575:16 | applyText | Prepares and applies a draft snapshot once to its session. Clears the draft if it stayed unchanged. | E-F11–13, E-N03 |
| 1602:44 | Text line coverage | Tests each nonblank wrapped line for coverage using visual whitespace, font metrics and baseline. | E-F11–13 |
| 1616:45 | Text width | Measures the widest line to record the text box. | E-F11, E-F22 |
| 1621:49 | Logical annotation text | Combines wrapped lines to validate the embedded font. | E-F12–13 |
| 1641:10 | updateDisclaimerLabel | Synchronizes the disclaimer switch label with the current disclaimer text. | E-F14 |
| 1645:16 | exportPDF | Downloads the current session's output with a safe filename and handles errors, locking, and URL cleanup. | E-F16, E-N03 |
| 1666:20 | URL revocation | Releases the download URL after 30 seconds. | E-F16, E-N03 |
| 1677:10 | resetEditor | Restores the empty editor state. | E-F17, E-N03 |
| 1698:38 | Drop-zone click | Opens the native file chooser. | E-F02, E-N04 |
| 1699:40 | Drop-zone keys | Opens the file chooser with Enter or Space and controls the default browser action. | E-F02, E-N04 |
| 1704:41 | Drag over | Allows the drop and highlights the drop zone. | E-F02 |
| 1708:42 | Drag leave | Clears the drop-zone highlight. | E-F02 |
| 1709:37 | File drop | Clears the highlight and passes the first dropped file to the loader. | E-F02 |
| 1714:38 | File input change | Loads the selected file and clears the input so the same file can be selected again. | E-F02, E-F03 |
| 1721:23 | Previous page | Passes an offset of −1 to navigation. | E-F04 |
| 1722:19 | Next page | Passes an offset of +1 to navigation. | E-F04 |
| 1729:68 | Tool selection | Selects the tool from its data-tool value and announces the change. | E-F07, E-F19 |
| 1731:41 | Disclaimer change | Updates the label, invalidates the PDF, and starts rendering. | E-F14, E-F20 |
| 1739:47 | Zoom change | Saves the selected zoom and renders the current page. | E-F05 |
| 1743:47 | Debug toggle | Toggles diagnostic mode and calls setDebug. | E-F19 |
| 1750:43 | Undo addition | Removes the latest annotation and updates the output. | E-F15 |
| 1758:10 | syncPreviewWidth | Renders the preview again when container width changes in fit-to-width mode. | E-F05 |
| 1763:10 | setSidebarWidth | Clamps sidebar width, updates CSS and ARIA separator state, and resyncs fit-width preview. | E-F05, E-N04 |
| 1772:10 | stopSidebarResize | Ends sidebar pointer dragging and clears resizing state. | E-N04 |
| 1776:48 | Sidebar resize start | Begins sidebar drag on primary pointer press and captures pointer events. | E-N04 |
| 1782:48 | Sidebar resize move | Updates sidebar width while dragging the splitter. | E-N04 |
| 1788:44 | Sidebar resize keys | Adjusts sidebar width with ArrowLeft, ArrowRight, Home, and End keys. | E-N04 |
| 1796:45 | Sidebar resize reset | Restores default sidebar width on splitter double-click. | E-N04 |
