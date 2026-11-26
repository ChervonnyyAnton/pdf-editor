# R&R + V&V Rules — PDF Editor

> **Cycle ID:** RR-PDF-EDITOR-001
> **Artifact:** `apps/pdf-editor/index.html`
> **Reference:** `apps/pdf-editor/config.json`, `apps/pdf-editor/config-schema.json`
> **Method:** Verification (structural checks) + Validation (manual test scenarios)
> **Ruleset:** Version 1.0.0

---

## 1. Verification Gates (Structural Checks)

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
| Config embedded | JSON object in JS | `grep` for config variable |
| Config editable | Editor UI present | Config editor code present |
| Config saved to localStorage | Persistence works | `localStorage.setItem` found |
| Config validated on save | Schema validation | JSON Schema validation code |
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
| A4 proportions | Correct aspect ratio | Page dimensions correct |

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
| Comment tool | Enabled via config | `editor.annotations.comment.enabled` |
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
| Original content preserved | Unmodified content intact | Only additions, no removal |

### VG-09: Error Handling
| Check | Expected | Verification |
|-------|----------|--------------|
| `safe()` wrapper | Critical functions wrapped | `function safe(fn, name)` |
| Global error listener | Error handling | `window.addEventListener('error')` |
| Unhandled rejection | Promise rejection handling | `unhandledrejection` listener |
| Toast notifications | User feedback | `showToast()` for errors |
| No silent failures | All errors logged | Console + debug panel |

### VG-10: Debug Mode
| Check | Expected | Verification |
|-------|----------|--------------|
| Debug toggle | Button in header | `toggleDebug()` function |
| Debug panel | Internal panel | `#debugPanel` element |
| URL param | `?debug=true` | URLSearchParams check |
| Dual output | Panel + console.log | `logDebug()` writes both |

### VG-11: Accessibility
| Check | Expected | Verification |
|-------|----------|--------------|
| ARIA labels | All interactive elements | `aria-label` on inputs, buttons |
| Skip link | "Zum Inhalt springen" | Skip link present |
| Focus-visible | Outline on focus | `:focus-visible` CSS rule |
| Semantic roles | `role` attributes | `role="form"`, `role="main"` |

---

## 2. Validation Scenarios (Manual Tests)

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
| 2. Click on PDF | Text input appears | |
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

### VS-04: Add Comment
| Step | Expected | Result |
|------|----------|--------|
| 1. Select comment tool | Comment tool active | |
| 2. Click on PDF | Comment appears | |
| 3. Enter comment text | Text input | |
| 4. Preview | Comment visible | |
| 5. Download | Comment in PDF | |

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
| 2. Upload oversized file | Error shown (max 50MB) | |
| 3. Invalid config JSON | Validation error, no crash | |
| 4. pdf-lib failure | Error toast, app continues | |

### VS-08: Debug Mode
| Step | Expected | Result |
|------|----------|--------|
| 1. Activate debug | Panel appears | |
| 2. Upload PDF | Log entry in panel | |
| 3. Add text | Log entry with details | |
| 4. Download PDF | Log entry with filename | |
| 5. Console check | All logs in DevTools | |

### VS-09: Reset
| Step | Expected | Result |
|------|----------|--------|
| 1. Make changes | PDF modified | |
| 2. Click reset | PDF unloaded | |
| 3. Preview empty | "No PDF loaded" shown | |
| 4. Toast shown | Success notification | |

### VS-10: Accessibility
| Step | Expected | Result |
|------|----------|--------|
| 1. Keyboard nav | Tab order logical | |
| 2. Screen reader | Labels announced | |
| 3. Focus-visible | Outline visible | |
| 4. ARIA labels | All elements labeled | |

---

## 3. Quality Gates Summary

| Gate | Weight | Status |
|------|--------|--------|
| Single-File Architecture | 10 | |
| Config-Driven | 15 | |
| PDF Upload | 10 | |
| PDF Rendering | 10 | |
| Text Editing | 15 | |
| Annotations | 10 | |
| Disclaimer | 10 | |
| PDF Export | 10 | |
| Error Handling | 10 | |
| Debug Mode | 5 | |
| Accessibility | 5 | |
| **Total** | **110** | |

**Pass Criteria:** 88/110 gates PASS, no critical gates failing.

---

## 4. Cycle Log

| Cycle | Date | Checks | Issues | Status |
|-------|------|--------|--------|--------|
| 001 | TBD | TBD | TBD | TBD |

---

*Config-driven. Client-side. Zero server.* ✅
