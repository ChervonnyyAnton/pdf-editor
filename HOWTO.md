# HOWTO — PDF Editor

> **Zweck:** Kurzanleitung zur Nutzung des PDF Editors

---

## 🚀 Schnellstart

1. **Öffne die App** — [GitHub Pages](https://chervonnyyanton.github.io/pdf-editor/) oder lokal mit `npm run serve`
2. **PDF öffnen** — Drag & Drop oder Datei auswählen
3. **Bearbeiten** — Text hinzufügen, Anmerkungen einfügen
4. **Disclaimer aktivieren** — Checkbox (empfohlen für Tests)
5. **Vorschau prüfen** — Alle Änderungen sichtbar
6. **PDF herunterladen** — Die aktuelle Fassung lokal speichern

Für einen bytegenauen Export des Originals lass die Seiten unverändert und deaktiviere das Disclaimer-Overlay. Bei signierten PDFs fragt Editor vor dem Download einer bearbeiteten Kopie ohne digitale Signaturen nach.

---

## 📋 Konfiguration bearbeiten

Die Konfiguration ist auf der Seite eingebettet und kann direkt editiert werden:

1. Klicke auf **"⚙️ Konfiguration bearbeiten"** in der Sidebar
2. Das Konfigurations-Editor-Fenster öffnet sich
3. Ändere die Einstellungen für Text, Anmerkungen oder den Disclaimer.
4. Klicke auf **"✅ Konfiguration speichern"**
5. Validierung prüft das JSON
6. UI aktualisiert sich automatisch

### Beispiel: Schriftart und Schriftgröße voreinstellen

```json
{
  "editor": {
    "text": {
      "defaultFont": "times",
      "defaultSize": "12pt"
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

1. Wähle **„Text“** aus der Werkzeugleiste.
2. Klicke an die gewünschte Position auf dem PDF
3. Gib den Text ein
4. Wähle Schriftart, Größe, Farbe
5. Klicke auf **„Text auf PDF anwenden“**, um den Text am gewählten Punkt einzufügen.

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
- **Text:** Direkt in der Seitenleiste oder über die Konfiguration änderbar.
- **Stil:** Farbe, Größe, Hintergrund und Deckkraft stehen in `disclaimer.pdf`.
- **Platzierung:** Belegt ein Creator-Disclaimer die gewünschte Stelle, sucht Editor freien Platz auf der Seite.

---

## 📄 PDF-Upload

### Drag & Drop
1. Ziehe eine PDF-Datei auf das Upload-Feld
2. PDF wird geladen und angezeigt
3. Seiten-Navigation erscheint

### Datei-Auswahl
1. Klicke auf das Feld **„PDF hierher ziehen oder klicken“**.
2. Dateiauswahl-Dialog öffnet sich
3. Nur `.pdf` Dateien erlaubt
4. Dateigröße bis 50 MiB.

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
| Über 900 CSS px | Seitenleiste und Vorschau lassen sich getrennt scrollen. |
| Bis 900 CSS px | Die Seitenleiste steht über der Vorschau. |

---

## 🛡️ Fehlerbehandlung

Editor zeigt Fehler beim Öffnen, Bearbeiten oder Exportieren als Benachrichtigung an. Bei Fehlern der Vorschau erscheint die Meldung im Vorschaubereich. Im Debug-Modus lassen sich einige Fehlerdetails im Protokoll nachlesen.

---

## 💾 Speicherung

- **localStorage** — Die Schaltfläche zum Speichern übernimmt die Konfiguration für spätere Sitzungen.
- **Kein Server** — Alle Daten bleiben lokal
- **Kein Upload** — PDF bleibt im Browser

---

## ⚠️ Wichtige Hinweise

### Was der Editor KANN:
- ✅ Neue Textblöcke hinzufügen
- ✅ Anmerkungen einfügen (Highlight, Underline, Formen)
- ✅ Disclaimer overlay
- ✅ Seiten drehen

### Was der Editor NICHT kann:
- ❌ Vorhandenen Text löschen/editieren (pdf-lib Limitierung)
- ❌ Bilder entfernen (nur überdecken)

---

*Ready. Config-driven. Client-side.* 🚀
