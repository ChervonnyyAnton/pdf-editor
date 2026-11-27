# PDF Editor — Client-seitiger PDF-Bearbeiter

> **Typ:** Single-Page Application (SPA)  
> **Technologie:** Vanilla JS + PDF.js + pdf-lib
> **Deployment:** Statische Website über GitHub Actions
> **GitHub Pages:** https://chervonnyyanton.github.io/pdf-editor/
> **Architecture:** Config-driven, generisch, client-seitig

---

## 🎯 Zweck

Bearbeitung bestehender PDF-Dokumente. Text hinzufügen, Anmerkungen einfügen, Disclaimer overlay — alles client-seitig ohne Server.

## 📐 Architektur

```
┌─────────────────────────────────────────────────────────────────┐
│                         PDF Editor                               │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌─────────────────┐    ┌─────────────────────┐                │
│  │     Sidebar     │    │      Preview         │                │
│  │                 │    │                     │                │
│  │ • File Upload   │    │   PDF Viewer        │                │
│  │ • Edit Tools    │    │                     │                │
│  │ • Text Editor   │    │   ┌───────────────┐ │                │
│  │ • Annotations   │    │   │               │ │                │
│  │ • Disclaimer    │    │   │   PDF Content │ │                │
│  │ • Actions       │    │   │   + Overlay   │ │                │
│  │                 │    │   │               │ │                │
│  │ • Config Editor │    │   └───────────────┘ │                │
│  └─────────────────┘    └─────────────────────┘                │
│                                                                  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │                    PDF Library (pdf-lib + PDF.js)                │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │  Config: Embedded JSON (editable on-page)                   │  │
│  │  Schema: Editor options, annotations, export settings       │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

## 🔧 Technologien

| Komponente | Technologie | Quelle |
|------------|-------------|--------|
| PDF-Manipulation | pdf-lib | Lokale Build-Dateien |
| Preview | Canvas + PDF.js | Browser |
| UI | Vanilla JS | Embedded |
| Styling | CSS (single-file) | Embedded |
| Konfiguration | JSON | Embedded + localStorage |
| Download | Blob URL | Browser |

## 📁 Datei-Struktur

```
pdf-editor/
├── index.html              # Benutzeroberfläche
├── editor.mjs              # PDF-Anzeige, Bearbeitung und Export
├── build.mjs               # Statische Website für GitHub Pages
├── config.json             # Beispiel-Konfiguration
├── config-schema.json      # JSON Schema für Validierung
├── README.md               # Dokumentation
├── HOWTO.md                # Anleitung
├── R&R-CYCLE-RULES.md      # R&R Regeln
└── .gitignore              # Ignoriert Build- und Testergebnisse
```

## ✏️ Editier-Funktionen

### Text bearbeiten
- **Text hinzufügen** — Neue Textblöcke an beliebiger Position
- **Text formatieren** — Schriftart, Größe, Farbe konfigurierbar
- **Text platzieren** — Position in der Vorschau wählen und Text anwenden

### Anmerkungen
- **Highlight** — Text passage hervorheben (Farbe wählbar)
- **Underline** — Unterstreichen
- **Formen** — Rechteck, Ellipse, Pfeil

### Disclaimer
- **Overlay** — Text über das gesamte PDF legen
- **Checkbox** — Aktivieren/Deaktivieren
- **Position** — Oben oder unten
- **Layout** — `disclaimer.pdf` steuert Hintergrundfarbe, Deckkraft, Innenabstand und Breite. Die Breite kann als Prozentwert oder mit einer Maßeinheit wie `mm` angegeben werden.

## 🔄 Arbeitsablauf

1. **PDF hochladen** — Drag & Drop oder Datei auswählen
2. **PDF anzeigen** — Seiten werden gerendert
3. **Bearbeiten** — Text hinzufügen, Anmerkungen einfügen
4. **Disclaimer aktivieren** — Checkbox
5. **Vorschau prüfen** — Alle Änderungen sichtbar
6. **PDF speichern** — Editiertes PDF herunterladen

## 📊 Config-Driven Architecture

### Config-Struktur

```json
{
  "app": { "name": "PDF Editor", "version": "1.0.0", "lang": "de-AT" },
  "disclaimer": {
    "enabled": true,
    "text": "🚫 TEST — NICHT VERWENDEN!",
    "pdf": { "position": "top", "fontSize": "7pt", "color": "#d32f2f" }
  },
  "editor": {
    "text": {
      "enabled": true,
      "defaultFont": "helvetica",
      "defaultSize": "10pt",
      "fonts": ["helvetica", "times", "courier"],
      "sizes": ["8pt", "10pt", "12pt", "14pt", "16pt"]
    },
    "annotations": {
      "highlight": { "enabled": true, "defaultColor": "#ffff00" },
      "underline": { "enabled": true },
      "shape": { "enabled": true, "types": ["rect", "circle", "arrow"] }
    },
    "page": {
      "navigation": true,
      "zoom": true,
      "rotation": true
    }
  }
}
```

## 🚀 Deployment

Lokal sind Node.js 24 und Python 3 erforderlich.

```sh
npm ci --omit=optional
npm run serve
```

Die App läuft unter [http://127.0.0.1:4174/pdf-editor/](http://127.0.0.1:4174/pdf-editor/).
`npm run build` erzeugt die statische Website in `.pages/pdf-editor/`. In GitHub unter **Settings → Pages → Source** wird **GitHub Actions** als Quelle verwendet. Der Workflow testet die gebaute Website unter dem Projektpfad, veröffentlicht sie nach einem erfolgreichen Lauf auf `main` und prüft den PDF-Download auf der Pages-URL.

Für die PDF-Tests muss Poppler (`pdftotext`, `pdftoppm` und `pdfsig`) installiert sein.

```sh
npx playwright install chromium
npm test
```

Die GitHub-Workflows prüfen den PDF-Export auch mit Firefox und WebKit. Lokal lässt sich diese Prüfung nach `npx playwright install firefox webkit` mit `PDF_BROWSER_MATRIX=1 npm test` ergänzen.

[Vollständiger Prüfablauf und Berichte](docs/test-evidence.md)

## 🔐 Sicherheit

- Kein Server — alles client-seitig
- Keine externen APIs
- Bibliotheken und Schriften werden mit der Website ausgeliefert
- PDF-Daten werden nicht hochgeladen (bleiben im Browser)
- Config kann vom Benutzer editiert werden (auf der Seite)

## ⚠️ Limitierungen

pdf-lib kann **neuen Text hinzufügen** und **Anmerkungen einfügen**, aber:
- **Vorhandenen Text kann nicht editiert werden** — pdf-lib behandelt PDF-Text als schreibgeschützt
- **Vorhandene Elemente können nicht gelöscht werden** — Überzeichnung mit weißen Formen möglich
- Vorhandene Formularfelder bleiben erhalten.
- Passwortgeschützte PDF-Dateien werden nicht geöffnet.

---

*Ready to edit PDFs. Config-driven. Client-side. Zero server.*
