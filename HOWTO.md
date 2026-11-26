# HOWTO — PDF Editor

> **Zweck:** Kurzanleitung zur Nutzung des PDF Editors

---

## 🚀 Schnellstart

1. **Öffne die App** — [GitHub Pages](https://chervonnyyanton.github.io/pdf-editor/) oder lokal mit `npm run serve`
2. **PDF hochladen** — Drag & Drop oder Datei auswählen
3. **Bearbeiten** — Text hinzufügen, Anmerkungen einfügen
4. **Disclaimer aktivieren** — Checkbox (empfohlen für Tests)
5. **Vorschau prüfen** — Alle Änderungen sichtbar
6. **PDF herunterladen** — Bearbeiten speichern

---

## 📋 Konfiguration bearbeiten

Die Konfiguration ist auf der Seite eingebettet und kann direkt editiert werden:

1. Klicke auf **"⚙️ Konfiguration bearbeiten"** in der Sidebar
2. Das Konfigurations-Editor-Fenster öffnet sich
3. Ändere Editier-Optionen, Anmerkungen, Export-Einstellungen
4. Klicke auf **"✅ Konfiguration speichern"**
5. Validierung prüft das JSON
6. UI aktualisiert sich automatisch

### Beispiel: Neue Schriftart hinzufügen

```json
{
  "editor": {
    "text": {
      "fonts": ["helvetica", "times", "courier", "zapfdingbats"]
    }
  }
}
```

### Beispiel: Disclaimer-Text ändern

```json
{
  "disclaimer": {
    "text": "🚫 DEMO — NICHT VERWENDEN!",
    "pdf": {
      "position": "bottom",
      "fontSize": "8pt"
    }
  }
}
```

---

## ✏️ Editier-Tools

### Text hinzufügen

1. Wähle **"Text hinzufügen"** aus der Toolbar
2. Klicke an die gewünschte Position auf dem PDF
3. Gib den Text ein
4. Wähle Schriftart, Größe, Farbe
5. Text wird am Klickpunkt platziert

**Konfigurierbar:**
- Schriftarten: helvetica (Default), times, courier
- Größen: 8pt bis 20pt
- Farben: Alle Hex-Farben (#000000 bis #ffffff)

### Anmerkungen einfügen

| Tool | Beschreibung | Standard |
|------|-------------|----------|
| Highlight | Text passage hervorheben | Gelb (#ffff00) |
| Underline | Unterstreichen | Blau (#0000ff) |
| Rechteck | Rechteck zeichnen | Schwarz |
| Kreis | Kreis zeichnen | Schwarz |
| Pfeil | Pfeil zeichnen | Schwarz |

### Disclaimer overlay

- **Aktivieren:** Checkbox in der Sidebar
- **Position:** Oben oder unten auf jeder Seite
- **Text:** Konfigurierbar in config.json
- **Stil:** Roter Banner, 9pt, halbtransparent

---

## 📄 PDF-Upload

### Drag & Drop
1. Ziehe eine PDF-Datei auf das Upload-Feld
2. PDF wird geladen und angezeigt
3. Seiten-Navigation erscheint

### Datei-Auswahl
1. Klicke auf **"PDF auswählen"**
2. Dateiauswahl-Dialog öffnet sich
3. Nur `.pdf` Dateien erlaubt
4. Dateigröße: Max. 50MB (Browser-abhängig)

---

## 🔍 Debug-Modus

Debug-Modus aktivieren:

1. **Button-Klick** — "🐛 Debug" in der Header-Leiste
2. **URL-Parameter** — `?debug=true` am Ende der URL hinzufügen

Im Debug-Modus:
- Interner Debug-Panel zeigt alle Aktionen
- Console.log-Ausgaben im Browser
- Error-Logging mit Stack-Trace
- Config-Validierungsdetails

---

## 🔄 Reset

Alle Änderungen verwerfen:

1. Klicke auf **"🔄 Zurücksetzen"**
2. PDF wird entladen
3. Alle Änderungen verworfen
4. Toast-Benachrichtigung bestätigt

---

## 📱 Responsives Verhalten

| Screen-Größe | Verhalten |
|--------------|-----------|
| > 1024px | Sidebar links, Vorschau rechts |
| 768px–1024px | Sidebar oben, Vorschau unten |
| < 768px | Vollbild-Layout, Scrollen |

---

## 🛡️ Fehlerbehandlung

Mehrschichtiges Fehlerbehandlungs-System:

1. **`safe()` Wrapper** — Fängt Errors in jeder kritischen Funktion
2. **Globale Error-Listener** — Fängt alle unhandled errors
3. **Toast-Benachrichtigungen** — Benutzerfreundliche Fehlermeldungen
4. **Debug-Panel** — Detaillierte Error-Logs

Fehler führen **niemals** zum Crash der App.

---

## 💾 Speicherung

- **localStorage** — Konfiguration wird automatisch gespeichert
- **Kein Server** — Alle Daten bleiben lokal
- **Kein Upload** — PDF bleibt im Browser

---

## ⚠️ Wichtige Hinweise

### Was der Editor KANN:
- ✅ Neue Textblöcke hinzufügen
- ✅ Anmerkungen einfügen (Highlight, Underline, Formen)
- ✅ Disclaimer overlay
- ✅ Seiten drehen
- ✅ Mehrere PDFs zusammenführen (in Entwicklung)

### Was der Editor NICHT kann:
- ❌ Vorhandenen Text löschen/editieren (pdf-lib Limitierung)
- ❌ Bilder entfernen (nur überdecken)
- ❌ Metadaten ändern (in Entwicklung)
- ❌ PDF komprimieren (in Entwicklung)

---

*Ready. Config-driven. Client-side.* 🚀
