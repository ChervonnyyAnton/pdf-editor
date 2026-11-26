import { getDocument, GlobalWorkerOptions } from './assets/pdf.min.mjs';

const assetUrl = file => new URL('./assets/' + file, import.meta.url).href;
let workerModule;

async function prepareWorker() {
    // PDF.js permanently falls back to a failed import if its first worker
    // request fails. Hand it a complete, local module and allow fetch retries.
    workerModule ||= fetch(assetUrl('pdf.worker.min.mjs')).then(async response => {
        if (!response.ok) throw new Error('PDF-Vorschau konnte nicht geladen werden');
        const script = await response.blob();
        return URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    }).catch(error => {
        workerModule = undefined;
        throw error;
    });
    GlobalWorkerOptions.workerSrc = await workerModule;
}

const { PDFArray, PDFDocument, PDFName, StandardFonts, breakTextIntoLines, degrees, isStandardFont, rgb } = window.PDFLib;
const byId = id => document.getElementById(id);
const canvas = byId('pdfCanvas');
const paper = byId('previewPaper');
const guide = byId('canvasGuide');
const previewError = byId('previewError');
const preview = byId('main-preview');
const fileInput = byId('fileInput');
const uploadZone = byId('uploadZone');
const toolButtons = Array.from(document.querySelectorAll('[data-tool]'));
const applyButton = document.querySelector('[aria-label="Text auf PDF anwenden"]');
const defaultConfig = JSON.parse(byId('defaultConfig').textContent);
const fonts = {
    helvetica: ['Helvetica', StandardFonts.Helvetica],
    times: ['Times Roman', StandardFonts.TimesRoman],
    courier: ['Courier', StandardFonts.Courier]
};
const tools = {
    select: 'Auswählen', text: 'Text', highlight: 'Markieren',
    underline: 'Unterstreichen', shape: 'Form'
};

let config = structuredClone(defaultConfig);
let session;
let currentPage = 0;
let currentTool = 'select';
let zoom = '1';
let uploadVersion = 0;
let uploadTask;
let renderVersion = 0;
let renderTask;
let previewTask;
let previewBytes;
let view;
let drag;
let textPoint;
let placementStart;
let keyboardPoint;
let debug = new URLSearchParams(location.search).get('debug') === 'true';
let fontBytes;

function toast(message, type = 'success') {
    const element = document.createElement('div');
    element.className = 'toast ' + type;
    element.textContent = message;
    byId('toast-container').append(element);
    requestAnimationFrame(() => element.classList.add('show'));
    setTimeout(() => element.remove(), 3300);
}

function log(message) {
    if (!debug) return;
    const panel = byId('debugPanel');
    panel.textContent = (panel.textContent + '\n' + new Date().toLocaleTimeString('de-AT') + ' ' + message).slice(-16000);
    panel.scrollTop = panel.scrollHeight;
}

function setDebug() {
    byId('debugToggle').classList.toggle('active', debug);
    byId('debugToggle').setAttribute('aria-pressed', String(debug));
    byId('debugPanel').classList.toggle('visible', debug);
    if (debug) log('Debug-Modus aktiviert');
}

function parseConfig(raw) {
    const parsed = JSON.parse(raw);
    if (!parsed?.app || !parsed.editor || typeof parsed.disclaimer?.text !== 'string') {
        throw new Error('Erforderliche Schlüssel fehlen: app, editor, disclaimer.text');
    }
    const defaults = structuredClone(defaultConfig);
    const supplied = parsed.editor;
    const text = { ...defaults.editor.text, ...supplied.text };
    if (!Array.isArray(text.fonts) || !text.fonts.length || !text.fonts.every(font => Object.hasOwn(fonts, font)) ||
        !Array.isArray(text.sizes) || !text.sizes.length || !text.sizes.every(size => /^\d{1,2}(pt)?$/.test(size) && parseInt(size) > 0)) {
        throw new Error('Ungültige Schriftarten oder Schriftgrößen');
    }
    const annotations = Object.fromEntries(Object.entries(defaults.editor.annotations).map(([name, settings]) =>
        [name, { ...settings, ...supplied.annotations?.[name] }]));
    const shapeTypes = annotations.shape.types;
    if (!Array.isArray(shapeTypes) || !shapeTypes.length || !shapeTypes.every(type => ['rect', 'circle', 'arrow'].includes(type))) {
        throw new Error('Ungültige Formen');
    }
    return {
        ...parsed,
        editor: { ...supplied, text, annotations, page: { ...defaults.editor.page, ...supplied.page } },
        disclaimer: { ...parsed.disclaimer, pdf: { ...defaults.disclaimer.pdf, ...parsed.disclaimer.pdf } }
    };
}

function loadConfig() {
    try {
        const stored = localStorage.getItem('pdfEditorConfig');
        config = stored ? parseConfig(stored) : structuredClone(defaultConfig);
    } catch (error) {
        config = structuredClone(defaultConfig);
        log('Gespeicherte Konfiguration wird ignoriert: ' + error.message);
    }
}

function addOptions(select, values, selected) {
    select.replaceChildren(...values.map(([value, label]) => new Option(label, value)));
    if (values.some(([value]) => value === selected)) select.value = selected;
}

function colorValue(value, fallback) {
    return /^#[\da-f]{6}$/i.test(value) ? value : fallback;
}

function applyConfig({ resetZoom = false } = {}) {
    const text = config.editor.text;
    addOptions(byId('textFont'), text.fonts.map(font => [font, fonts[font][0]]), text.defaultFont);
    const sizes = text.sizes.map(size => parseInt(size) + 'pt');
    addOptions(byId('textSize'), sizes.map(size => [size, size]), parseInt(text.defaultSize) + 'pt');
    byId('textColor').value = colorValue(text.defaultColor, '#000000');

    const shapeLabels = { rect: 'Rechteck', circle: 'Ellipse', arrow: 'Pfeil' };
    addOptions(byId('shapeType'), config.editor.annotations.shape.types.map(type => [type, shapeLabels[type]]));
    for (const button of toolButtons) {
        const tool = button.dataset.tool;
        const settings = tool === 'text' ? text : config.editor.annotations[tool];
        button.hidden = settings?.enabled === false;
    }
    if (toolButtons.find(button => button.dataset.tool === currentTool)?.hidden) selectTool('select');
    byId('zoomSelect').disabled = config.editor.page.zoom === false;

    if (resetZoom) {
        const select = byId('zoomSelect');
        const preferred = String(config.editor.page.defaultZoom);
        select.value = Array.from(select.options).some(option => option.value === preferred) ? preferred : '1';
        zoom = select.value;
    }
    const { disclaimer } = config;
    byId('disclaimerCheckbox').checked = disclaimer.enabled !== false;
    byId('disclaimerText').value = disclaimer.text;
    byId('disclaimerPosition').value = disclaimer.pdf.position === 'bottom' ? 'bottom' : 'top';
    byId('disclaimerColor').value = colorValue(disclaimer.pdf.color, '#d32f2f');
    updateDisclaimerLabel();
    updateControls();
}

function toggleConfig() {
    if (byId('configEditor').classList.toggle('visible')) reloadConfig();
}

function reloadConfig() {
    byId('configTextarea').value = JSON.stringify(config, null, 2);
}

function saveConfig() {
    try {
        const raw = byId('configTextarea').value;
        const nextConfig = parseConfig(raw);
        localStorage.setItem('pdfEditorConfig', raw);
        config = nextConfig;
    } catch (error) {
        toast('Konfiguration konnte nicht gespeichert werden: ' + error.message, 'error');
        return;
    }
    applyConfig();
    updateDocument();
    toast('Konfiguration gespeichert');
}

function openPDF(bytes) {
    return getDocument({
        data: bytes.slice(),
        isEvalSupported: false,
        cMapUrl: assetUrl('cmaps/'),
        cMapPacked: true,
        standardFontDataUrl: assetUrl('standard_fonts/'),
        wasmUrl: assetUrl('wasm/'),
        iccUrl: assetUrl('iccs/')
    });
}

function dispose(task) {
    if (task) void task.destroy().catch(error => log(error.message));
}

function updateControls() {
    const loaded = Boolean(session);
    byId('exportBtn').disabled = !loaded || session.exporting || session.applyingText;
    applyButton.disabled = !view || session.applyingText;
    byId('refreshBtn').disabled = !loaded;
    byId('resetBtn').disabled = !loaded;
    byId('undoBtn').disabled = !loaded || session.edits.length === 0;
    byId('cardPageNav').style.display = loaded ? 'block' : 'none';
    byId('noFileMessage').style.display = loaded ? 'none' : 'block';
    paper.style.display = loaded && previewError.hidden ? 'inline-block' : 'none';
    if (!loaded) return;

    const navigation = config.editor.page.navigation !== false;
    byId('pageInfo').textContent = 'Seite ' + (currentPage + 1) + ' / ' + session.source.numPages;
    document.querySelector('[aria-label="Vorherige Seite"]').disabled = !navigation || currentPage === 0;
    document.querySelector('[aria-label="Nächste Seite"]').disabled = !navigation || currentPage === session.source.numPages - 1;
    document.querySelector('[aria-label="Seite drehen"]').disabled = config.editor.page.rotation === false;
}

function fileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1024 ** 2).toFixed(1) + ' MB';
}

async function loadFile(file) {
    const request = ++uploadVersion;
    dispose(uploadTask);
    uploadTask = undefined;
    const status = uploadZone.querySelector('.upload-text');
    status.textContent = session ? 'PDF geladen: ' + session.name : 'PDF hierher ziehen oder klicken';
    if (!file.name.toLowerCase().endsWith('.pdf')) {
        toast('Nur PDF-Dateien erlaubt', 'error');
        return;
    }
    if (file.size > 50 * 1024 ** 2 || file.size === 0) {
        toast(file.size ? 'Datei zu groß (max. 50 MB)' : 'PDF konnte nicht geladen werden: Die Datei ist leer', 'error');
        return;
    }

    status.textContent = 'PDF wird geladen…';
    let task;
    try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (request !== uploadVersion) return;
        const document = await PDFDocument.load(bytes, { updateMetadata: false });
        if (!document.getPageCount()) throw new Error('Das PDF hat keine Seiten');
        if (request !== uploadVersion) return;

        await prepareWorker();
        if (request !== uploadVersion) return;
        task = uploadTask = openPDF(bytes);
        const source = await task.promise;
        await source.getPage(1);
        if (request !== uploadVersion) return;
        uploadTask = undefined;
        clearPreview();
        dispose(session?.task);
        session = { bytes, name: file.name, source, task, edits: [], rotations: new Map() };
        currentPage = 0;
        byId('textInput').value = '';
        selectTool('select');
        status.textContent = 'PDF geladen: ' + file.name;
        uploadZone.classList.add('has-file');
        byId('fileName').textContent = file.name;
        byId('fileSize').textContent = ' (' + fileSize(file.size) + ')';
        byId('fileInfo').style.display = 'block';
        updateControls();
        toast('PDF geladen: ' + file.name);
        log('PDF geladen: ' + source.numPages + ' Seiten');
        void renderPDFPreview();
    } catch (error) {
        if (request !== uploadVersion) return;
        dispose(task);
        uploadTask = undefined;
        status.textContent = session ? 'PDF geladen: ' + session.name : 'PDF hierher ziehen oder klicken';
        const hint = /encrypt|password/i.test(error.message) ? ': Passwortgeschützte PDF-Dateien werden nicht unterstützt' : '';
        toast('PDF konnte nicht geladen werden' + hint, 'error');
        log(error.message);
    }
}

function clearPreview() {
    renderVersion++;
    renderTask?.cancel();
    renderTask = undefined;
    dispose(previewTask);
    previewTask = undefined;
    previewBytes = undefined;
    view = undefined;
    delete canvas.dataset.page;
    previewError.hidden = true;
    canvas.width = canvas.height = 1;
    canvas.removeAttribute('aria-busy');
    clearPlacement();
}

function pdfColor(hex) {
    return rgb(...hex.slice(1).match(/../g).map(component => parseInt(component, 16) / 255));
}

const pointsPerUnit = { pt: 1, px: 0.75, mm: 72 / 25.4, cm: 72 / 2.54, in: 72 };

function lengthInPoints(value) {
    const match = typeof value === 'string' && /^(\d+(?:\.\d+)?)\s*(pt|px|mm|cm|in)$/i.exec(value.trim());
    if (!match) return undefined;
    const points = Number(match[1]) * pointsPerUnit[match[2].toLowerCase()];
    return Number.isFinite(points) ? points : undefined;
}

function disclaimerSettings() {
    const { pdf } = config.disclaimer;
    const text = byId('disclaimerCheckbox').checked ? byId('disclaimerText').value.trim() : '';
    if (!text) return { text };
    const colorContext = document.createElement('canvas').getContext('2d');
    colorContext.fillStyle = '#ffffff';
    if (typeof pdf.bgColor === 'string') colorContext.fillStyle = pdf.bgColor;
    colorContext.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = colorContext.getImageData(0, 0, 1, 1).data;
    const percent = typeof pdf.width === 'string' && /^(\d+(?:\.\d+)?)%$/.exec(pdf.width.trim());
    return {
        text,
        color: byId('disclaimerColor').value,
        background: rgb(red / 255, green / 255, blue / 255),
        bottom: byId('disclaimerPosition').value === 'bottom',
        size: Math.min(48, Math.max(4, parseInt(pdf.fontSize) || 7)),
        opacity: (typeof pdf.opacity === 'number' ? Math.min(1, Math.max(0, pdf.opacity)) : 0.9) * (alpha / 255),
        padding: lengthInPoints(pdf.padding) ?? 4,
        widthPoints: lengthInPoints(pdf.width),
        widthFraction: percent && Number(percent[1]) > 0 ? Math.min(1, Number(percent[1]) / 100) : 1
    };
}

function cleanText(text) {
    return text.replaceAll('🚫', '⊘').replace(/[\u0000\uFE0F]/g, '');
}

async function loadFont() {
    fontBytes ||= fetch(assetUrl('DejaVuSans.ttf')).then(response => {
        if (!response.ok) throw new Error('PDF-Schrift konnte nicht geladen werden');
        return response.arrayBuffer();
    }).catch(error => {
        fontBytes = undefined;
        throw error;
    });
    return fontBytes;
}

async function fontFor(document, cache, face, text) {
    let font = cache.get(face);
    if (!font) {
        font = await document.embedFont(fonts[face][1]);
        cache.set(face, font);
    }
    const supported = font => {
        const codepoints = new Set(font.getCharacterSet());
        return Array.from(text).every(char => char === '\n' || codepoints.has(char.codePointAt(0)));
    };
    if (supported(font)) return font;

    let unicode = cache.get('unicode');
    if (!unicode) {
        document.registerFontkit(window.fontkit);
        unicode = await document.embedFont(await loadFont(), { subset: true });
        cache.set('unicode', unicode);
    }
    if (!supported(unicode)) throw new Error('Einige Zeichen sind in der PDF-Schrift nicht verfügbar.');
    return unicode;
}

function drawnTextWidth(font, text, size) {
    if (!isStandardFont(font.name)) return font.widthOfTextAtSize(text, size);
    // Standard-font Tj output uses glyph advances without pair kerning.
    let width = 0;
    for (const glyph of text) width += font.widthOfTextAtSize(glyph, size);
    return width;
}

function point(viewport, x, y) {
    const [pdfX, pdfY] = viewport.convertToPdfPoint(x, y);
    return { x: pdfX, y: pdfY };
}

async function drawEdit(document, page, cache, edit) {
    const color = pdfColor(edit.color);
    if (edit.type === 'text') {
        const font = await fontFor(document, cache, edit.face, edit.text);
        page.drawText(edit.text, {
            ...edit.position,
            size: edit.size,
            lineHeight: edit.size * 1.2,
            font,
            color,
            rotate: degrees(edit.angle)
        });
        return;
    }

    const { start, end } = edit;
    if (edit.type === 'underline') {
        page.drawLine({ start, end, color, thickness: 1.5 / edit.unit });
        return;
    }
    if (edit.type === 'shape' && edit.shape === 'arrow') {
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        const length = Math.min(10 / edit.unit, Math.hypot(end.x - start.x, end.y - start.y) / 3);
        const line = (from, to) => page.drawLine({ start: from, end: to, color, thickness: 2 / edit.unit });
        line(start, end);
        for (const direction of [angle - Math.PI / 6, angle + Math.PI / 6]) {
            line({ x: end.x - length * Math.cos(direction), y: end.y - length * Math.sin(direction) }, end);
        }
        return;
    }

    const x = Math.min(start.x, end.x);
    const y = Math.min(start.y, end.y);
    const width = Math.abs(start.x - end.x);
    const height = Math.abs(start.y - end.y);
    if (edit.type === 'highlight') {
        page.drawRectangle({ x, y, width, height, color, opacity: edit.opacity });
    } else if (edit.shape === 'circle') {
        page.drawEllipse({ x: x + width / 2, y: y + height / 2, xScale: width / 2, yScale: height / 2, borderColor: color, borderWidth: 2 / edit.unit });
    } else {
        page.drawRectangle({ x, y, width, height, borderColor: color, borderWidth: 2 / edit.unit });
    }
}

async function drawDisclaimer(document, pages, source, rotations, cache, settings) {
    const text = cleanText(settings.text);
    const font = await fontFor(document, cache, 'helvetica', text);
    const color = pdfColor(settings.color);
    for (const [index, page] of pages.entries()) {
        const original = await source.getPage(index + 1);
        const angle = (original.rotate + (rotations.get(index) || 0)) % 360;
        const unit = original.userUnit;
        const viewport = original.getViewport({ scale: 1, rotation: angle });
        const width = viewport.width / unit;
        const height = viewport.height / unit;
        const inset = Math.min(4 / unit, width / 12, height / 12);
        const available = width - 2 * inset;
        const bannerWidth = Math.min(available, settings.widthPoints > 0
            ? settings.widthPoints / unit
            : available * settings.widthFraction);
        const padding = Math.min(settings.padding / unit, bannerWidth / 4, height / 12);
        const textWidth = drawnTextWidth(font, text, 1);
        const size = Math.min(settings.size / unit, height / 5, (bannerWidth - 2 * padding) / Math.max(1, textWidth));
        const textHeight = font.heightAtSize(size, { descender: false });
        const bannerHeight = textHeight + padding * 2;
        const bottom = settings.bottom ? viewport.height - inset * unit : (inset + bannerHeight) * unit;
        const rotate = degrees(angle);
        page.drawRectangle({
            ...point(viewport, (width - bannerWidth) * unit / 2, bottom),
            width: bannerWidth,
            height: bannerHeight,
            color: settings.background,
            borderColor: color,
            borderWidth: 0.8 / unit,
            opacity: settings.opacity,
            rotate
        });
        page.drawText(text, {
            ...point(viewport, (width - textWidth * size) * unit / 2, bottom - padding * unit),
            size, color, font, rotate
        });
    }
}

function getOutput(state) {
    if (state.output) return state.output;
    const edits = state.edits.slice();
    const rotations = new Map(state.rotations);
    const disclaimer = disclaimerSettings();

    const output = (async () => {
        if (!edits.length && !rotations.size && !disclaimer.text) return state.bytes;
        const document = await PDFDocument.load(state.bytes, { updateMetadata: false });
        const pages = document.getPages();
        const cache = new Map();
        // A PDF can share one indirect array of content streams across pages.
        // pdf-lib appends drawing operators to that array, so detach it first.
        const drawnPages = disclaimer.text ? pages : new Set(edits.map(edit => pages[edit.page]));
        for (const page of drawnPages) {
            const contents = page.node.Contents();
            if (contents instanceof PDFArray) page.node.set(PDFName.Contents, contents.clone());
        }
        for (const [index, rotation] of rotations) {
            const original = await state.source.getPage(index + 1);
            pages[index].setRotation(degrees((original.rotate + rotation) % 360));
        }
        for (const edit of edits) await drawEdit(document, pages[edit.page], cache, edit);
        if (disclaimer.text) await drawDisclaimer(document, pages, state.source, rotations, cache, disclaimer);
        return document.save({ updateFieldAppearances: false });
    })();
    state.output = output;
    void output.catch(() => {
        if (state.output === output) state.output = undefined;
    });
    return output;
}

function updateDocument() {
    if (!session) return;
    session.output = undefined;
    updateControls();
    void renderPDFPreview();
}

async function renderPDFPreview() {
    const state = session;
    if (!state) return;
    const request = ++renderVersion;
    const pageIndex = currentPage;
    renderTask?.cancel();
    view = undefined;
    clearPlacement();
    delete canvas.dataset.page;
    canvas.setAttribute('aria-busy', 'true');
    updateControls();

    try {
        const bytes = await getOutput(state);
        if (request !== renderVersion) return;

        let renderedPDF = state.source;
        if (bytes !== state.bytes) {
            if (bytes !== previewBytes) {
                dispose(previewTask);
                previewTask = openPDF(bytes);
                previewBytes = bytes;
            }
            renderedPDF = await previewTask.promise;
        } else if (previewTask) {
            dispose(previewTask);
            previewTask = previewBytes = undefined;
        }
        const page = await renderedPDF.getPage(pageIndex + 1);
        if (request !== renderVersion) return;

        const base = page.getViewport({ scale: 1 });
        const padding = getComputedStyle(preview);
        const available = Math.max(40, preview.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight) - 2);
        const scale = zoom === 'fit-width' ? Math.min(3, available / base.width) : Number(zoom);
        const viewport = page.getViewport({ scale });
        const surface = document.createElement('canvas');
        const pixelRatio = Math.min(
            window.devicePixelRatio,
            8192 / Math.max(viewport.width, viewport.height),
            Math.sqrt(12000000 / (viewport.width * viewport.height))
        );
        surface.width = Math.max(1, Math.round(viewport.width * pixelRatio));
        surface.height = Math.max(1, Math.round(viewport.height * pixelRatio));
        renderTask = page.render({
            canvas: surface,
            viewport,
            transform: [surface.width / viewport.width, 0, 0, surface.height / viewport.height, 0, 0]
        });
        await renderTask.promise;
        if (request !== renderVersion) return;

        // Copy completed pixels once, so rapid navigation never draws a stale page.
        canvas.width = surface.width;
        canvas.height = surface.height;
        canvas.style.width = viewport.width + 'px';
        canvas.style.height = viewport.height + 'px';
        canvas.getContext('2d').drawImage(surface, 0, 0);
        canvas.dataset.page = String(pageIndex + 1);
        previewError.hidden = true;
        view = { viewport, page: pageIndex, scale, unit: page.userUnit };
    } catch (error) {
        if (request !== renderVersion) return;
        if (previewTask) {
            dispose(previewTask);
            previewTask = previewBytes = undefined;
        }
        previewError.textContent = 'Vorschau konnte nicht aktualisiert werden: ' + error.message;
        previewError.hidden = false;
        toast(previewError.textContent, 'error');
        log(error.message);
    } finally {
        if (request === renderVersion) {
            renderTask = undefined;
            canvas.removeAttribute('aria-busy');
            updateControls();
        }
    }
}

function selectTool(tool, announce = false) {
    if (announce && !session) {
        toast('Bitte zuerst eine PDF laden', 'warning');
        return;
    }
    clearPlacement();
    currentTool = tool;
    for (const button of toolButtons) {
        const active = button.dataset.tool === tool;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
    }
    byId('cardTextOptions').style.display = tool === 'text' ? 'block' : 'none';
    byId('cardAnnotationOptions').style.display = ['highlight', 'underline', 'shape'].includes(tool) ? 'block' : 'none';
    byId('shapeTypeGroup').style.display = tool === 'shape' ? 'block' : 'none';
    const annotation = config.editor.annotations[tool];
    if (annotation) byId('annotationColor').value = colorValue(annotation.defaultColor, '#000000');
    paper.className = 'preview-paper tool-' + tool;
    canvas.tabIndex = tool === 'select' ? -1 : 0;
    canvas.setAttribute('aria-describedby', tool === 'text' ? 'textPlacementHelp' : 'annotationPlacementHelp');
    if (announce) log('Werkzeug: ' + tools[tool]);
}

function navigate(delta) {
    if (!session) return;
    const next = currentPage + delta;
    if (next < 0 || next >= session.source.numPages) return;
    currentPage = next;
    updateControls();
    void renderPDFPreview();
}

function rotatePage() {
    if (!session) return;
    const next = ((session.rotations.get(currentPage) || 0) + 90) % 360;
    if (next) session.rotations.set(currentPage, next);
    else session.rotations.delete(currentPage);
    updateDocument();
}

function clearPlacement(event) {
    if (event && (!event.isPrimary || (drag && drag.pointer !== event.pointerId))) return;
    if (drag && canvas.hasPointerCapture(drag.pointer)) canvas.releasePointerCapture(drag.pointer);
    drag = undefined;
    textPoint = undefined;
    placementStart = undefined;
    keyboardPoint = undefined;
    guide.hidden = true;
    byId('placementStatus').textContent = '';
}

function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    const fraction = value => Math.max(0, Math.min(1, value));
    return {
        x: fraction((event.clientX - rect.left) / rect.width) * view.viewport.width,
        y: fraction((event.clientY - rect.top) / rect.height) * view.viewport.height
    };
}

function showGuide(start, end) {
    const percent = ratio => ratio * 100 + '%';
    guide.classList.toggle('point', !end);
    guide.hidden = false;
    guide.style.left = percent(Math.min(start.x, end?.x ?? start.x) / view.viewport.width);
    guide.style.top = percent(Math.min(start.y, end?.y ?? start.y) / view.viewport.height);
    guide.style.width = end ? percent(Math.abs(end.x - start.x) / view.viewport.width) : '';
    guide.style.height = end ? percent(Math.abs(end.y - start.y) / view.viewport.height) : '';
}

canvas.addEventListener('pointerdown', event => {
    if (!view || !event.isPrimary || event.button !== 0 || currentTool === 'select') return;
    const position = pointerPosition(event);
    if (currentTool === 'text') {
        textPoint = position;
        showGuide(position);
        return;
    }
    drag = { position: placementStart || position, pointer: event.pointerId };
    canvas.setPointerCapture(event.pointerId);
    showGuide(drag.position, position);
});

canvas.addEventListener('pointermove', event => {
    if (drag?.pointer === event.pointerId && view) showGuide(drag.position, pointerPosition(event));
});

canvas.addEventListener('pointerup', event => {
    if (!view || drag?.pointer !== event.pointerId) return;
    const start = drag.position;
    const end = pointerPosition(event);
    clearPlacement();
    if (!placeAnnotation(start, end)) {
        placementStart = start;
        showGuide(start);
    }
});
canvas.addEventListener('pointercancel', clearPlacement);

function placeAnnotation(start, end) {
    const { viewport, page, scale, unit } = view;
    const shape = byId('shapeType').value;
    const linear = currentTool === 'underline' || currentTool === 'shape' && shape === 'arrow';
    const dx = Math.abs(start.x - end.x);
    const dy = Math.abs(start.y - end.y);
    const tooShort = currentTool === 'underline' ? dx < 2 * scale : Math.hypot(dx, dy) < 2 * scale;
    if (linear ? tooShort : Math.min(dx, dy) < 2 * scale) return false;

    if (currentTool === 'underline') start.y = end.y = Math.max(start.y, end.y);
    const opacity = config.editor.annotations.highlight.opacity;
    session.edits.push({
        type: currentTool, shape, page, unit,
        color: byId('annotationColor').value,
        opacity: typeof opacity === 'number' ? Math.max(0, Math.min(1, opacity)) : 0.4,
        start: point(viewport, start.x, start.y),
        end: point(viewport, end.x, end.y)
    });
    updateDocument();
    return true;
}

canvas.addEventListener('keydown', event => {
    if (!view || currentTool === 'select') return;
    const { width, height } = view.viewport;
    const position = keyboardPoint || { x: width / 2, y: height / 2 };
    const step = (event.shiftKey ? 10 : 1) * view.scale;
    switch (event.key) {
        case 'ArrowLeft': position.x = Math.max(0, position.x - step); break;
        case 'ArrowRight': position.x = Math.min(width, position.x + step); break;
        case 'ArrowUp': position.y = Math.max(0, position.y - step); break;
        case 'ArrowDown': position.y = Math.min(height, position.y + step); break;
        case 'Escape':
            clearPlacement();
            event.preventDefault();
            return;
        case 'Enter':
        case ' ':
            if (currentTool === 'text') {
                textPoint = { ...position };
                byId('textInput').focus();
            } else if (!placementStart) {
                placementStart = { ...position };
            } else if (placeAnnotation(placementStart, { ...position })) {
                event.preventDefault();
                return;
            }
            break;
        default: return;
    }
    event.preventDefault();
    keyboardPoint = position;
    showGuide(placementStart || position, placementStart ? position : undefined);
    byId('placementStatus').textContent = Math.round(position.x / width * 100) + ' % von links, ' +
        Math.round(position.y / height * 100) + ' % von oben' + (placementStart ? ', Endpunkt wählen' : '');
});

function fitAnnotationText(text, font, size, width, above, below) {
    const measure = line => drawnTextWidth(font, line, size);
    const noSpace = () => new Error('Zu wenig Platz für den Text. Bitte eine andere Position oder kleinere Schrift wählen.');
    const lines = [];
    for (const paragraph of text.split('\n')) {
        if (!paragraph) {
            lines.push('');
            continue;
        }
        for (const line of breakTextIntoLines(paragraph, [' '], width, measure)) {
            if (measure(line) <= width) {
                lines.push(line);
                continue;
            }
            // pdf-lib leaves unbroken URLs and identifiers on one overflowing line.
            let chunk = '';
            for (const { segment } of new Intl.Segmenter().segment(line)) {
                if (measure(segment) > width) throw noSpace();
                if (chunk && measure(chunk + segment) > width) {
                    lines.push(chunk);
                    chunk = '';
                }
                chunk += segment;
            }
            lines.push(chunk);
        }
    }
    const ascent = font.heightAtSize(size, { descender: false });
    const descent = font.heightAtSize(size) - ascent;
    if (ascent > above || (lines.length - 1) * size * 1.2 + descent > below) throw noSpace();
    return lines.join('\n');
}

async function applyText() {
    const input = byId('textInput');
    const draft = input.value;
    const text = draft.replace(/\r\n?/g, '\n').replaceAll('\t', '    ');
    if (!text.trim()) {
        toast('Bitte Text eingeben', 'warning');
        return;
    }
    if (!view) return;
    const state = session;
    const { viewport, page, scale, unit } = view;
    const position = textPoint || { x: viewport.width / 4, y: viewport.height / 2 };
    const face = byId('textFont').value;
    const size = parseInt(byId('textSize').value) / unit;
    const color = byId('textColor').value;

    if (state.applyingText) return;
    state.applyingText = true;
    updateControls();
    try {
        const candidate = await PDFDocument.create();
        const font = await fontFor(candidate, new Map(), face, text);
        const units = scale * unit;
        const wrapped = fitAnnotationText(text, font, size,
            (viewport.width - position.x) / units, position.y / units, (viewport.height - position.y) / units);
        if (state !== session) return;
        state.edits.push({
            type: 'text', page, text: wrapped, color, face, size,
            angle: viewport.rotation,
            position: point(viewport, position.x, position.y)
        });
        if (input.value === draft) input.value = '';
        updateDocument();
        toast('Text hinzugefügt');
    } catch (error) {
        if (state === session) toast(error.message, 'error');
    } finally {
        state.applyingText = false;
        updateControls();
    }
}

function updateDisclaimerLabel() {
    byId('disclaimerLabel').textContent = 'Disclaimer-Overlay aktivieren (' + byId('disclaimerText').value + ')';
}

async function exportPDF() {
    const state = session;
    if (!state || state.exporting || state.applyingText) return;
    state.exporting = true;
    updateControls();
    try {
        const bytes = await getOutput(state);
        if (state !== session) return;
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'editiert_' + state.name.replace(/(?:\.pdf)+$/i, '').replace(/[<>:"/\\|?*]/g, '_').slice(0, 100) + '.pdf';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        toast('PDF erfolgreich heruntergeladen');
    } catch (error) {
        if (state === session) toast('PDF-Export fehlgeschlagen: ' + error.message, 'error');
        log(error.message);
    } finally {
        state.exporting = false;
        updateControls();
    }
}

function resetEditor() {
    uploadVersion++;
    dispose(uploadTask);
    uploadTask = undefined;
    clearPreview();
    dispose(session?.task);
    session = undefined;
    currentPage = 0;
    selectTool('select');
    applyConfig({ resetZoom: true });
    fileInput.value = '';
    byId('textInput').value = '';
    uploadZone.classList.remove('has-file');
    uploadZone.querySelector('.upload-text').textContent = 'PDF hierher ziehen oder klicken';
    byId('fileInfo').style.display = 'none';
    toast('Editor zurückgesetzt');
}

uploadZone.addEventListener('click', () => fileInput.click());
uploadZone.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    fileInput.click();
});
uploadZone.addEventListener('dragover', event => {
    event.preventDefault();
    uploadZone.classList.add('dragover');
});
uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
uploadZone.addEventListener('drop', event => {
    event.preventDefault();
    uploadZone.classList.remove('dragover');
    if (event.dataTransfer.files[0]) void loadFile(event.dataTransfer.files[0]);
});
fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (file) void loadFile(file);
});

for (const [label, handler] of [
    ['Vorherige Seite', () => navigate(-1)],
    ['Nächste Seite', () => navigate(1)],
    ['Seite drehen', rotatePage],
    ['Text auf PDF anwenden', applyText],
    ['Konfiguration bearbeiten', toggleConfig],
    ['Konfiguration speichern', saveConfig],
    ['Config neu laden', reloadConfig]
]) document.querySelector('[aria-label="' + label + '"]').addEventListener('click', handler);
for (const button of toolButtons) button.addEventListener('click', () => selectTool(button.dataset.tool, true));
for (const id of ['disclaimerCheckbox', 'disclaimerPosition', 'disclaimerColor', 'disclaimerText']) {
    byId(id).addEventListener('change', () => {
        updateDisclaimerLabel();
        updateDocument();
    });
}
byId('disclaimerText').addEventListener('input', updateDisclaimerLabel);
byId('zoomSelect').addEventListener('change', event => {
    zoom = event.target.value;
    void renderPDFPreview();
});
byId('debugToggle').addEventListener('click', () => {
    debug = !debug;
    setDebug();
});
byId('exportBtn').addEventListener('click', exportPDF);
byId('refreshBtn').addEventListener('click', renderPDFPreview);
byId('resetBtn').addEventListener('click', resetEditor);
byId('undoBtn').addEventListener('click', () => {
    session.edits.pop();
    updateDocument();
});
window.addEventListener('resize', () => {
    if (zoom === 'fit-width') void renderPDFPreview();
});

loadConfig();
applyConfig({ resetZoom: true });
selectTool('select');
setDebug();
