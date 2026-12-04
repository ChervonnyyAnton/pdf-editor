# R&R + V&V Rules — PDF Editor

> **Cycle ID:** RR-PDF-EDITOR-001
> **Artifact:** `index.html`
> **Reference:** `config.json`, `config-schema.json`
> **Method:** Structural verification and manual validation


The [acceptance criteria](docs/specification.md) and [test evidence protocol](docs/test-evidence.md) define the release checks and how to record results. Use the scenarios below for a manual pass.

## Structural checks

### VG-01: Static GitHub Pages Build
| Check | Expected | Verification |
|-------|----------|--------------|
| Static output | Application and pinned browser assets in the Pages artifact | Run `npm run build` |
| Valid HTML5 | DOCTYPE, head, body present | File starts with `<!DOCTYPE html>` |
| CSS embedded | All styles in `<style>` | No external CSS references |
| JavaScript paths | Browser assets use project-relative URLs | Run `npm test` against the Pages artifact |

### VG-02: Config-Driven Architecture
| Check | Expected | Verification |
|-------|----------|--------------|
| Config embedded | JSON in the HTML document | Inspect the `defaultConfig` script element. |
| Config editable | Editor UI present | Config editor code present |
| Config saved to localStorage | Persistence works | `localStorage.setItem` found |
| Config validated on save | The active configuration survives invalid input | Exercise valid and invalid input through Save configuration. |
| Dynamic UI from config | No hardcoded editor options | Dynamic editor setup |

### VG-03: PDF Upload
| Check | Expected | Verification |
|-------|----------|--------------|
| File input | `<input type="file" accept=".pdf">` | File input present |
| Drag & Drop | Drop zone with event listeners | Drag/drop code present |
| PDF validation | File type and size check | Validation in upload handler |
| PDF loaded into memory | ArrayBuffer loaded | `PDFDocument.load()` call |

### VG-04: PDF Rendering (Preview)
| Check | Expected | Verification |
|-------|----------|--------------|
| pdf-lib loaded | Local asset | `pdf-lib.min.js` in `<head>` |
| Canvas rendering | PDF rendered to canvas | PDF.js page rendering |
| Page navigation | Prev/Next buttons | Navigation UI + logic |
| Zoom controls | Zoom in/out | Zoom UI + logic |
| Page geometry | The preview follows the source page CropBox and rotation | Open fixtures with different page sizes, cropping, and rotation. |

### VG-05: Text Editing
| Check | Expected | Verification |
|-------|----------|--------------|
| Text tool enabled | Config-driven toggle | `editor.text.enabled` checked |
| Font selection | Configurable fonts | Font dropdown from config |
| Size selection | Configurable sizes | Size dropdown from config |
| Color selection | Text color picker | Color input |
| Text placement | Click to place text | Click handler on canvas |
| Text rendering in PDF | `doc.drawText()` used | pdf-lib text drawing |

### VG-06: Annotations
| Check | Expected | Verification |
|-------|----------|--------------|
| Highlight tool | Enabled via config | `editor.annotations.highlight.enabled` |
| Underline tool | Enabled via config | `editor.annotations.underline.enabled` |
| Shape tools | Enabled via config | `editor.annotations.shape.enabled` |
| Annotation rendering | Annotations in output | pdf-lib annotation drawing |

### VG-07: Disclaimer System
| Check | Expected | Verification |
|-------|----------|--------------|
| Disclaimer checkbox | Activate/deactivate | Checkbox present |
| PDF overlay | Disclaimer on PDF pages | Disclaimer drawing code |
| Preview overlay | Disclaimer in preview | Disclaimer rendered in canvas |
| Configurable text | Text from config | Config disclaimer text used |

### VG-08: PDF Export (Download)
| Check | Expected | Verification |
|-------|----------|--------------|
| PDFDocument.save() | Modified PDF saved | `pdfDoc.save()` call |
| Blob creation | Blob URL for download | `Blob` + `URL.createObjectURL` |
| Download trigger | `<a download>` or `window.open` | Download mechanism present |
| Source preservation | An unchanged file exports byte for byte with the disclaimer disabled. Edited PDF fixtures preserve content, forms, and attachments. Edited signed PDFs require confirmation before removing invalidated signatures. | Compare hashes for a no-op export and inspect edited fixtures. |

### VG-09: Error Handling
| Check | Expected | Verification |
|-------|----------|--------------|
| File, render, and export failures | The editor reports the error and permits recovery | Exercise an invalid file, preview failure, and export retry. |
| Notifications | The editor reports actionable failures in a live region | Inspect the status after invalid input. |

### VG-10: Debug Mode
| Check | Expected | Verification |
|-------|----------|--------------|
| Debug toggle | Button in header | Toggle Debug and inspect the panel. |
| Debug panel | Internal panel | `#debugPanel` element |
| URL param | `?debug=true` | URLSearchParams check |
| Diagnostic events | Bounded timestamped log | Open a PDF with Debug enabled and inspect the panel. |

### VG-11: Accessibility
| Check | Expected | Verification |
|-------|----------|--------------|
| ARIA labels | All interactive elements | `aria-label` on inputs, buttons |
| Skip link | **Skip to content** | Skip link present |
| Focus-visible | Outline on focus | `:focus-visible` CSS rule |
| Semantic roles | `role` attributes | `role="form"`, `role="main"` |

---

## Manual validation scenarios

### VS-01: Basic Upload — Flow
| Step | Expected | Result |
|------|----------|--------|
| 1. Load app | No errors | |
| 2. Upload PDF | File selector or drag & drop | |
| 3. PDF renders | Page visible in preview | |
| 4. Navigate pages | If multi-page, prev/next works | |
| 5. No disclaimer | PDF shown clean (disclaimer off) | |
| 6. Download PDF | Same as original | |

### VS-02: Add Text
| Step | Expected | Result |
|------|----------|--------|
| 1. Select text tool | Text tool active | |
| 2. Click on PDF | Text placement point appears | |
| 3. Enter text | Text entered | |
| 4. Select font/size/color | Options from config | |
| 5. Confirm | Text placed on PDF | |
| 6. Preview | Text visible in preview | |
| 7. Download | Text in exported PDF | |

### VS-03: Add Highlight Annotation
| Step | Expected | Result |
|------|----------|--------|
| 1. Select highlight tool | Highlight tool active | |
| 2. Click/drag on PDF | Highlight area defined | |
| 3. Preview | Highlight visible | |
| 4. Download | Highlight in PDF | |

### VS-04: Add a shape
| Step | Expected | Result |
|------|----------|--------|
| 1. Choose Shape and select an arrow | Shape tool is active | |
| 2. Place the start and end points | An arrow shows in the preview | |
| 3. Download and reopen the output | The arrow is visible on the edited page | |
| 4. Undo the annotation | The arrow disappears | |

### VS-05: Disclaimer Overlay
| Step | Expected | Result |
|------|----------|--------|
| 1. Disclaimer off | PDF clean | |
| 2. Disclaimer on | Red banner on PDF | |
| 3. Preview | Disclaimer in preview | |
| 4. Download | Disclaimer in PDF | |

### VS-06: Config Editing
| Step | Expected | Result |
|------|----------|--------|
| 1. Open config editor | Editor opens | |
| 2. Edit text options | Font/size/color changed | |
| 3. Save config | Validation passes | |
| 4. New options applied | UI updates | |
| 5. Refresh | Config reloaded | |

### VS-07: Error Handling
| Step | Expected | Result |
|------|----------|--------|
| 1. Upload non-PDF file | Error shown, file rejected | |
| 2. Upload oversized file | Error shown (max 50 MiB) | |
| 3. Invalid config JSON | Validation error, no crash | |
| 4. pdf-lib failure | Error toast, app continues | |

### VS-08: Debug Mode
| Step | Expected | Result |
|------|----------|--------|
| 1. Activate debug | Panel appears | |
| 2. Upload PDF | Log entry in panel | |
| 3. Choose Text tool | The log includes the selected tool | |
| 4. Try to open a corrupt PDF | The log includes the opening error | |

### VS-09: Reset
| Step | Expected | Result |
|------|----------|--------|
| 1. Make changes | PDF modified | |
| 2. Click reset | PDF unloaded | |
| 3. Preview empty | Upload prompt is shown | |
| 4. Toast shown | Success notification | |

### VS-10: Accessibility
| Step | Expected | Result |
|------|----------|--------|
| 1. Keyboard nav | Tab order logical | |
| 2. Screen reader | Labels announced | |
| 3. Focus-visible | Outline visible | |
| 4. ARIA labels | All elements labeled | |
