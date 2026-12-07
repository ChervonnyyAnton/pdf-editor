import { getDocument, OPS, PDFWorker } from './assets/pdf.min.mjs';
import validateConfig from './assets/validate-config.mjs';
import bidiFactory from './assets/bidi.min.mjs';

const assetUrl = file => new URL('./assets/' + file, import.meta.url).href;
let workerModule;
let pdfWorker;

async function prepareWorker() {
    // PDF.js permanently falls back to a failed import if its first worker
    // request fails. Hand it a complete, local module and allow fetch retries.
    workerModule ||= fetch(assetUrl('pdf.worker.min.mjs')).then(async response => {
        if (!response.ok) throw new Error('Could not load the PDF preview');
        // A data: URL module worker also starts from file://, where browsers refuse blob: workers
        // and PDF.js would fall back to parsing on the main thread.
        const port = new Worker('data:text/javascript,' + encodeURIComponent(await response.text()), { type: 'module' });
        // Documents share this worker; passing it to getDocument keeps a closed document from ending it.
        return new PDFWorker({ port });
    }).catch(error => {
        workerModule = undefined;
        throw error;
    });
    pdfWorker = await workerModule;
}

const { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFString, StandardFonts, breakTextIntoLines, degrees, isStandardFont, rgb } = window.PDFLib;
const { PDFHexString, PDFOperator, beginText, concatTransformationMatrix, endMarkedContent, endText,
    popGraphicsState, pushGraphicsState, setFillingRgbColor, setFontAndSize, setTextMatrix, showText } = window.PDFLib;
const bidi = bidiFactory();
const bidiText = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Nko}\p{Bidi_Control}]/u;
const bidiControls = /\p{Bidi_Control}/gu;
const bidiScripts = /\p{Script_Extensions=Arabic}[\p{Script_Extensions=Arabic}\p{Join_Control}]*|\p{Script_Extensions=Hebrew}+|\p{Script_Extensions=Nko}[\p{Script_Extensions=Nko}\p{Join_Control}]*|[^\p{Script_Extensions=Arabic}\p{Script_Extensions=Hebrew}\p{Script_Extensions=Nko}]+/gu;
const unicodeFonts = new WeakMap();
const byId = id => document.getElementById(id);
const canvas = byId('pdfCanvas');
const paper = byId('previewPaper');
const guide = byId('canvasGuide');
const previewError = byId('previewError');
const preview = byId('main-preview');
const sidebar = byId('sidebar');
const sidebarResizer = byId('sidebarResizer');
const appLayout = sidebar.parentElement;
const SIDEBAR_MIN = 300;
const SIDEBAR_MAX = 720;
const SIDEBAR_DEFAULT = 460;
const fileInput = byId('fileInput');
const uploadZone = byId('uploadZone');
const toolButtons = Array.from(document.querySelectorAll('[data-tool]'));
const applyButton = document.querySelector('[aria-label="Apply text to PDF"]');
const configButton = document.querySelector('[aria-label="Edit configuration"]');
const defaultConfig = JSON.parse(byId('defaultConfig').textContent);
const fonts = {
    helvetica: ['Helvetica', StandardFonts.Helvetica],
    times: ['Times Roman', StandardFonts.TimesRoman],
    courier: ['Courier', StandardFonts.Courier]
};
const tools = {
    select: 'Select', text: 'Text', highlight: 'Highlight',
    underline: 'Underline', shape: 'Shape'
};
const shapeLabels = { rect: 'Rectangle', circle: 'Ellipse', arrow: 'Arrow' };

let config = structuredClone(defaultConfig);
let session;
let currentPage = 0;
let currentTool = 'select';
let zoom = '1';
let uploadVersion = 0;
let uploadTask;
let loadingFile = false;
let renderVersion = 0;
let renderTask;
let previewTask;
let previewBytes;
let view;
let drag;
let textPoint;
let placementStart;
let keyboardPoint;
let selection;
let debug = new URLSearchParams(location.search).get('debug') === 'true';
let fontBytes;

function toast(message, type = 'success') {
    const element = document.createElement('div');
    element.className = 'toast ' + type;
    element.textContent = message;
    const container = byId('toast-container');
    container.append(element);
    // Keep the newest few so a burst of edits does not cover the page on small screens.
    [...container.children].slice(0, -3).forEach(old => old.remove());
    requestAnimationFrame(() => element.classList.add('show'));
    // Errors and warnings stay long enough to read; success messages are brief.
    setTimeout(() => element.remove(), type === 'success' ? 3300 : 8000);
}

function log(message) {
    if (!debug) return;
    const panel = byId('debugPanel');
    panel.textContent = (panel.textContent + '\n' + new Date().toLocaleTimeString('en') + ' ' + message).slice(-16000);
    panel.scrollTop = panel.scrollHeight;
}

function setDebug() {
    byId('debugToggle').classList.toggle('active', debug);
    byId('debugToggle').setAttribute('aria-pressed', String(debug));
    byId('debugPanel').classList.toggle('visible', debug);
    if (debug) log('Debug mode enabled');
}

function parseConfig(raw, validateSave = false) {
    const parsed = JSON.parse(raw);
    if (!parsed?.app || !parsed.editor || typeof parsed.disclaimer?.text !== 'string') {
        throw new Error('Required keys are missing: app, editor, disclaimer.text');
    }
    const defaults = structuredClone(defaultConfig);
    const supplied = parsed.editor;
    const text = { ...defaults.editor.text, ...supplied.text };
    if (!Array.isArray(text.fonts) || !text.fonts.length || !text.fonts.every(font => Object.hasOwn(fonts, font)) ||
        !Array.isArray(text.sizes) || !text.sizes.length || !text.sizes.every(size => /^\d{1,2}(pt)?$/.test(size) && parseInt(size) > 0)) {
        throw new Error('Invalid fonts or font sizes');
    }
    const annotations = Object.fromEntries(Object.entries(defaults.editor.annotations).map(([name, settings]) =>
        [name, { ...settings, ...supplied.annotations?.[name] }]));
    const shapeTypes = annotations.shape.types;
    if (!Array.isArray(shapeTypes) || !shapeTypes.length || !shapeTypes.every(type => ['rect', 'circle', 'arrow'].includes(type))) {
        throw new Error('Invalid shapes');
    }
    if (validateSave && !validateConfig(parsed)) {
        throw new Error('Invalid setting at ' + validateConfig.errors[0].instanceLocation);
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
        log('Ignoring saved configuration: ' + error.message);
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

    addOptions(byId('shapeType'), config.editor.annotations.shape.types.map(type => [type, shapeLabels[type]]));
    updateFillOptions();
    for (const button of toolButtons) {
        const tool = button.dataset.tool;
        const settings = tool === 'text' ? text : config.editor.annotations[tool];
        button.hidden = settings?.enabled === false;
    }
    if (toolButtons.find(button => button.dataset.tool === currentTool)?.hidden) selectTool('select');
    byId('zoomSelect').disabled = config.editor.page.zoom === false;

    if (resetZoom || byId('zoomSelect').disabled) {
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
    const open = byId('configEditor').classList.toggle('visible');
    configButton.setAttribute('aria-expanded', String(open));
    if (!open) return;
    reloadConfig();
    const textarea = byId('configTextarea');
    textarea.scrollIntoView({ block: 'nearest' });
    textarea.focus();
}

function reloadConfig() {
    byId('configTextarea').value = JSON.stringify(config, null, 2);
    showConfigError('');
}

function showConfigError(message) {
    const error = byId('configError');
    error.textContent = message;
    error.hidden = !message;
    byId('configTextarea').setAttribute('aria-invalid', String(Boolean(message)));
}

function saveConfig() {
    try {
        const raw = byId('configTextarea').value;
        const nextConfig = parseConfig(raw, true);
        localStorage.setItem('pdfEditorConfig', raw);
        config = nextConfig;
    } catch (error) {
        showConfigError('Could not save configuration: ' + error.message);
        byId('configTextarea').focus();
        return;
    }
    showConfigError('');
    applyConfig();
    updateDocument();
    toast('Configuration saved');
}

// PDF.js reads CMaps, standard fonts and WebAssembly through this page's fetch, so
// the single-file build can answer those requests from its embedded copies.
class AssetData {
    constructor(urls) {
        this.urls = urls;
    }

    async fetch({ kind, filename }) {
        const response = await fetch(this.urls[kind] + filename);
        if (!response.ok) throw new Error('Could not load PDF preview data: ' + filename);
        return new Uint8Array(await response.arrayBuffer());
    }
}

function openPDF(bytes) {
    return getDocument({
        data: bytes.slice(),
        worker: pdfWorker,
        isEvalSupported: false,
        BinaryDataFactory: AssetData,
        useWorkerFetch: false,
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
    byId('resetBtn').disabled = !loaded && !loadingFile;
    byId('undoBtn').disabled = !loaded || session.edits.length === 0;
    byId('cardPageNav').style.display = loaded ? 'block' : 'none';
    byId('noFileMessage').style.display = loaded ? 'none' : 'block';
    paper.style.display = loaded && previewError.hidden ? 'inline-block' : 'none';
    if (!loaded) return;

    const navigation = config.editor.page.navigation !== false;
    byId('pageInfo').textContent = 'Page ' + (currentPage + 1) + ' / ' + session.source.numPages;
    const previous = document.querySelector('[aria-label="Previous page"]');
    const next = document.querySelector('[aria-label="Next page"]');
    previous.disabled = !navigation || currentPage === 0;
    next.disabled = !navigation || currentPage === session.source.numPages - 1;
    // A page button that disables itself would drop keyboard focus to the page body.
    if (document.activeElement === previous && previous.disabled) next.focus();
    if (document.activeElement === next && next.disabled) previous.focus();
    document.querySelector('[aria-label="Rotate page"]').disabled = config.editor.page.rotation === false || session.applyingText;
}

function fileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1024 ** 2).toFixed(1) + ' MB';
}

const signatureValue = PDFName.of('V');
const byteRange = PDFName.of('ByteRange');
const signaturePermissions = ['DocMDP', 'UR', 'UR3'].map(name => PDFName.of(name));

function documentSignatures(document) {
    // /V is inheritable. Locate its actual owner, including a nonterminal form
    // field, without requiring every unrelated field in an imported PDF to parse.
    const fields = document.context.enumerateIndirectObjects().flatMap(([, object]) => {
        const value = object instanceof PDFDict ? object.lookup(signatureValue) : undefined;
        return value instanceof PDFDict && value.has(byteRange) ? [object] : [];
    });
    const permissions = document.catalog.lookup(PDFName.of('Perms'));
    const keys = permissions instanceof PDFDict ? signaturePermissions.filter(key => permissions.has(key)) : [];
    return { fields, permissions, keys };
}

function clearSignatures(document) {
    const { fields, permissions, keys } = documentSignatures(document);
    for (const field of fields) {
        document.context.delete(field.get(signatureValue));
        field.delete(signatureValue);
    }
    const widgets = new Set(fields);
    for (const widget of widgets) {
        widget.delete(PDFName.of('AP'));
        const kids = widget.lookup(PDFName.of('Kids'));
        if (kids instanceof PDFArray) for (const [index] of kids.asArray().entries()) {
            const child = kids.lookup(index);
            if (child instanceof PDFDict) widgets.add(child);
        }
    }
    for (const key of keys) {
        document.context.delete(permissions.get(key));
        permissions.delete(key);
    }
}

async function loadFile(file) {
    const request = ++uploadVersion;
    dispose(uploadTask);
    uploadTask = undefined;
    loadingFile = false;
    updateControls();
    const status = uploadZone.querySelector('.upload-text');
    status.textContent = session ? 'PDF opened: ' + session.name : 'Drag a PDF here or click to choose a file';
    if (!file.name.toLowerCase().endsWith('.pdf')) {
        toast('Only PDF files are allowed', 'error');
        return;
    }
    if (file.size > 50 * 1024 ** 2 || file.size === 0) {
        toast(file.size ? 'File is too large (up to 50 MiB)' : 'Could not open the PDF because the file is empty', 'error');
        return;
    }

    status.textContent = 'Opening PDF…';
    loadingFile = true;
    updateControls();
    let task;
    try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (request !== uploadVersion) return;
        const document = await PDFDocument.load(bytes, { updateMetadata: false });
        if (!document.getPageCount()) throw new Error('The PDF has no pages');
        const { fields, keys } = documentSignatures(document);
        if (request !== uploadVersion) return;

        await prepareWorker();
        if (request !== uploadVersion) return;
        task = uploadTask = openPDF(bytes);
        const source = await task.promise;
        // pdf-lib edits and PDF.js previews the file; a damaged page tree can make them disagree.
        if (source.numPages !== document.getPageCount()) throw new Error('The PDF page tree is damaged');
        await source.getPage(1);
        if (request !== uploadVersion) return;
        uploadTask = undefined;
        loadingFile = false;
        clearPreview();
        dispose(session?.task);
        session = { bytes, name: file.name, source, task, signed: Boolean(fields.length + keys.length), edits: [], rotations: new Map() };
        currentPage = 0;
        byId('textInput').value = '';
        selectTool('select');
        status.textContent = 'PDF opened: ' + file.name;
        uploadZone.classList.add('has-file');
        byId('fileName').textContent = file.name;
        byId('fileSize').textContent = ' (' + fileSize(file.size) + ')';
        byId('fileInfo').style.display = 'block';
        updateControls();
        toast('PDF opened: ' + file.name);
        log('PDF opened: page count ' + source.numPages);
        void renderPDFPreview();
    } catch (error) {
        if (request !== uploadVersion) return;
        dispose(task);
        uploadTask = undefined;
        loadingFile = false;
        updateControls();
        status.textContent = session ? 'PDF opened: ' + session.name : 'Drag a PDF here or click to choose a file';
        const hint = /encrypt|password/i.test(error.message) ? ': Password-protected PDFs are unsupported' : '';
        toast('Could not open the PDF' + hint, 'error');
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
        if (!response.ok) throw new Error('Could not load the PDF font');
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
    const supported = (font, content) => {
        const codepoints = new Set(font.getCharacterSet());
        return Array.from(content).every(char => char === '\n' || codepoints.has(char.codePointAt(0)));
    };
    if (supported(font, text)) return font;

    let unicode = cache.get('unicode');
    if (!unicode) {
        const bytes = await loadFont();
        const source = window.fontkit.create(bytes);
        const adapted = Object.create(source);
        let glyphRun;
        // Use pdf-lib's normal subset encoder for runs we shaped with an explicit direction.
        adapted.layout = (text, features) => glyphRun || source.layout(text, features);
        document.registerFontkit({ create: () => adapted });
        unicode = await document.embedFont(bytes, { subset: true });
        unicodeFonts.set(unicode, {
            source,
            encode(run) {
                glyphRun = run;
                try {
                    return unicode.encodeText('').asString();
                } finally {
                    glyphRun = undefined;
                }
            }
        });
        cache.set('unicode', unicode);
    }
    if (!supported(unicode, text.replace(bidiControls, ''))) throw new Error('The PDF font does not contain some of the characters.');
    return unicode;
}

function drawnTextWidth(font, text, size) {
    if (!isStandardFont(font.name)) return font.widthOfTextAtSize(text, size);
    // Standard-font Tj output uses glyph advances without pair kerning.
    let width = 0;
    for (const glyph of text) width += font.widthOfTextAtSize(glyph, size);
    return width;
}

function shapeBidiLine(font, paragraph, embedding, start, length) {
    const end = start + length - 1;
    const visual = Array.from({ length }, (_, index) => start + index);
    for (const [first, last] of bidi.getReorderSegments(paragraph, embedding, start, end)) {
        let left = first - start;
        let right = last - start;
        while (left < right) {
            [visual[left], visual[right]] = [visual[right], visual[left]];
            left++;
            right--;
        }
    }
    const mirrored = bidi.getMirroredCharactersMap(paragraph, embedding.levels, start, end);
    const glyphs = [];
    const positions = [];
    for (let cursor = 0; cursor < visual.length;) {
        const first = visual[cursor++];
        const rtl = embedding.levels[first] % 2;
        const step = 1 - 2 * rtl;
        let last = first;
        while (visual[cursor] === last + step && embedding.levels[visual[cursor]] % 2 === rtl) {
            last = visual[cursor++];
        }
        const offset = Math.min(first, last);
        const text = paragraph.slice(offset, Math.max(first, last) + 1)
            .replace(/\p{Bidi_Mirrored}/gu, (char, index) => mirrored.get(offset + index) ?? char)
            .replace(bidiControls, '');
        // A direction run can contain multiple scripts, each with its own OpenType rules.
        const parts = Array.from(text.matchAll(bidiScripts), ([part]) => part);
        if (rtl) parts.reverse();
        for (const part of parts) {
            const run = font.layout(part, undefined, undefined, undefined, rtl ? 'rtl' : 'ltr');
            for (const glyph of run.glyphs) glyphs.push(glyph);
            for (const position of run.positions) positions.push(position);
        }
    }
    return { glyphs, positions };
}

function bidiLineWidth(font, paragraph, embedding, start, length, size) {
    const { source } = unicodeFonts.get(font);
    const run = shapeBidiLine(source, paragraph, embedding, start, length);
    return run.positions.reduce((width, position) => width + position.xAdvance, 0) * size / source.unitsPerEm;
}

function fontAscent(font, size) {
    const source = unicodeFonts.get(font)?.source;
    // pdf-lib 1.17.1 subtracts the custom font's raw descent from a scaled height.
    return source ? source.ascent * size / source.unitsPerEm : font.heightAtSize(size, { descender: false });
}

function drawBidiText(document, page, font, edit, color) {
    const { source, encode } = unicodeFonts.get(font);
    const fontKey = page.node.newFontDictionary(font.name, font.ref);
    const angle = edit.angle * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const em = edit.size / source.unitsPerEm;
    const { x: originX, y: originY } = edit.position;
    for (const [index, line] of edit.lines.entries()) {
        const y = -index * edit.size * 1.2;
        if (!line.embedding) {
            page.drawText(line.text, {
                x: originX - sin * y, y: originY + cos * y,
                size: edit.size, font, color, rotate: degrees(edit.angle)
            });
            continue;
        }
        const run = shapeBidiLine(source, line.paragraph, line.embedding, line.start, line.text.length);
        const encoded = encode(run);
        // Keep the logical Unicode text available to PDF readers alongside its visual glyphs.
        const properties = document.context.obj({ ActualText: PDFHexString.fromText(line.text) });
        const operators = [pushGraphicsState(),
            concatTransformationMatrix(cos, sin, -sin, cos, originX, originY),
            PDFOperator.of('BDC', [PDFName.of('Span'), properties]), beginText(),
            setFillingRgbColor(color.red, color.green, color.blue), setFontAndSize(fontKey, edit.size)];
        let x = 0;
        for (const [i, position] of run.positions.entries()) {
            operators.push(setTextMatrix(1, 0, 0, 1, (x + position.xOffset) * em, y + position.yOffset * em),
                showText(PDFHexString.of(encoded.slice(i * 4, i * 4 + 4))));
            x += position.xAdvance;
        }
        page.pushOperators(...operators, endText(), endMarkedContent(), popGraphicsState());
    }
}

function point(viewport, x, y) {
    // Preview pixels depend on the window size. Rounding to a millionth of a point removes their floating-point
    // noise, so the same page fractions give the same PDF bytes in every window, the CLI and MCP.
    const exact = value => Math.round(value * 1e6) / 1e6 || 0;
    const [pdfX, pdfY] = viewport.convertToPdfPoint(x, y);
    return { x: exact(pdfX), y: exact(pdfY) };
}

function viewportPoint(viewport, pdfPoint) {
    const [x, y] = viewport.convertToViewportPoint(pdfPoint.x, pdfPoint.y);
    return { x, y };
}

function arrowHead(start, end, maximumLength) {
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    const length = Math.min(maximumLength, Math.hypot(end.x - start.x, end.y - start.y) / 3);
    return [angle - Math.PI / 6, angle + Math.PI / 6].map(direction => ({
        x: end.x - length * Math.cos(direction), y: end.y - length * Math.sin(direction)
    }));
}

async function drawEdit(document, page, cache, edit) {
    const color = pdfColor(edit.color);
    if (edit.type === 'text') {
        const font = await fontFor(document, cache, edit.face, edit.text);
        if (edit.lines.some(line => line.embedding)) {
            drawBidiText(document, page, font, edit, color);
            return;
        }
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
        const line = (from, to) => page.drawLine({ start: from, end: to, color, thickness: 2 / edit.unit });
        line(start, end);
        for (const tail of arrowHead(start, end, 10 / edit.unit)) line(tail, end);
        return;
    }

    const x = Math.min(start.x, end.x);
    const y = Math.min(start.y, end.y);
    const width = Math.abs(start.x - end.x);
    const height = Math.abs(start.y - end.y);
    if (edit.type === 'highlight') {
        page.drawRectangle({ x, y, width, height, color, opacity: edit.opacity });
        return;
    }
    const outline = { borderColor: color, borderWidth: 2 / edit.unit, color: edit.fill && pdfColor(edit.fill) };
    if (edit.shape === 'circle') {
        page.drawEllipse({ x: x + width / 2, y: y + height / 2, xScale: width / 2, yScale: height / 2, ...outline });
    } else {
        page.drawRectangle({ x, y, width, height, ...outline });
    }
}

const creatorBannerKey = PDFName.of('PDFCreatorBanner');

async function creatorBannerRectangle(page, original, legacyCreator) {
    const marked = page.node.lookup(creatorBannerKey);
    const coordinates = marked instanceof PDFArray ? marked.asArray().map(Number) : [];
    if (coordinates.length === 4 && coordinates.every(Number.isFinite)) return coordinates;
    if (!legacyCreator) return;

    // Older Creator files used a stroked rectangle 5 mm from each side and
    // 2 mm from the occupied vertical edge, with no page dictionary entry.
    const { x, y, width, height } = page.getMediaBox();
    const side = 5 * pointsPerUnit.mm;
    const edge = 2 * pointsPerUnit.mm;
    const near = (actual, expected) => Math.abs(actual - expected) < 0.05;
    const { fnArray, argsArray } = await original.getOperatorList();
    for (const [index, operation] of fnArray.entries()) {
        if (operation !== OPS.constructPath) continue;
        const [paint, paths, bounds] = argsArray[index];
        if (paint !== OPS.stroke || paths?.[0]?.length !== 13 || !bounds) continue;
        const [left, bottom, right, top] = bounds;
        if (near(left, x + side) && near(right, x + width - side) && top - bottom <= height / 3 &&
            (near(top, y + height - edge) || near(bottom, y + edge))) return bounds;
    }
}

function bannerLayout(viewport, unit, font, settings, textWidth, sourceBanner) {
    const width = viewport.width / unit;
    const height = viewport.height / unit;
    const inset = Math.min(4 / unit, width / 12, height / 12);
    const full = { left: inset, right: width - inset, top: inset, bottom: height - inset };
    function fit(slot, atBottom) {
        const available = slot.right - slot.left;
        const capacity = slot.bottom - slot.top;
        const bannerWidth = Math.min(available, settings.widthPoints > 0
            ? settings.widthPoints / unit
            : available * settings.widthFraction);
        const padding = Math.min(settings.padding / unit, bannerWidth / 4, height / 12, capacity / 4);
        const size = Math.min(settings.size / unit, height / 5,
            (bannerWidth - 2 * padding) / Math.max(1, textWidth),
            (capacity - 2 * padding) / font.heightAtSize(1));
        const ascent = fontAscent(font, size);
        const textOffset = Math.max(padding, font.heightAtSize(size) - ascent);
        const bannerHeight = ascent + padding + textOffset;
        const bottom = atBottom ? slot.bottom : slot.top + bannerHeight;
        const center = (slot.left + slot.right) / 2;
        return { left: center - bannerWidth / 2, center, bottom, bannerWidth, bannerHeight, textOffset, size };
    }
    const preferred = fit(full, settings.bottom);
    if (!sourceBanner) return preferred;
    const [x1, y1] = viewport.convertToViewportPoint(sourceBanner[0], sourceBanner[1]);
    const [x2, y2] = viewport.convertToViewportPoint(sourceBanner[2], sourceBanner[3]);
    const occupied = { left: Math.min(x1, x2) / unit, right: Math.max(x1, x2) / unit,
        top: Math.min(y1, y2) / unit, bottom: Math.max(y1, y2) / unit };
    const gap = 1 / unit;
    const overlaps = layout => layout.left < occupied.right + gap && layout.left + layout.bannerWidth > occupied.left - gap &&
        layout.bottom - layout.bannerHeight < occupied.bottom + gap && layout.bottom > occupied.top - gap;
    if (!overlaps(preferred)) return preferred;
    const opposite = fit(full, !settings.bottom);
    if (!overlaps(opposite)) return opposite;

    const free = [
        { ...full, right: occupied.left - gap },
        { ...full, left: occupied.right + gap },
        { ...full, bottom: occupied.top - gap },
        { ...full, top: occupied.bottom + gap }
    ].filter(slot => slot.left < slot.right && slot.top < slot.bottom)
        .map(slot => fit(slot, settings.bottom)).sort((a, b) => b.size - a.size);
    if (!free.length) throw new Error('There is no room for another disclaimer on this page');
    return free[0];
}

async function drawDisclaimer(document, pages, source, rotations, cache, settings) {
    const text = cleanText(settings.text);
    const font = await fontFor(document, cache, 'helvetica', text);
    const color = pdfColor(settings.color);
    const embedding = bidiText.test(text) && bidi.getEmbeddingLevels(text);
    const textWidth = embedding ? bidiLineWidth(font, text, embedding, 0, text.length, 1) : drawnTextWidth(font, text, 1);
    const info = document.context.lookup(document.context.trailerInfo.Info);
    const producer = info instanceof PDFDict ? info.lookup(PDFName.of('Producer')) : undefined;
    const legacyCreator = producer?.decodeText?.().startsWith('jsPDF ') === true;
    for (const [index, page] of pages.entries()) {
        const original = await source.getPage(index + 1);
        const angle = (original.rotate + (rotations.get(index) || 0)) % 360;
        const unit = original.userUnit;
        const viewport = original.getViewport({ scale: 1, rotation: angle });
        const sourceBanner = await creatorBannerRectangle(page, original, legacyCreator);
        const { left, center, bottom, bannerWidth, bannerHeight, textOffset, size } =
            bannerLayout(viewport, unit, font, settings, textWidth, sourceBanner);
        const rotate = degrees(angle);
        page.drawRectangle({
            ...point(viewport, left * unit, bottom * unit),
            width: bannerWidth,
            height: bannerHeight,
            color: settings.background,
            borderColor: color,
            borderWidth: 0.8 / unit,
            opacity: settings.opacity,
            rotate
        });
        const position = point(viewport, (center - textWidth * size / 2) * unit, (bottom - textOffset) * unit);
        if (embedding) {
            drawBidiText(document, page, font, {
                lines: [{ text, paragraph: text, embedding, start: 0 }], position, size, angle
            }, color);
        } else {
            page.drawText(text, { ...position, size, color, font, rotate });
        }
    }
}

// SHA-256 in plain JavaScript: crypto.subtle exists only on https and localhost.
function sha256(bytes) {
    const primes = [];
    for (let n = 2; primes.length < 64; n++) {
        if (primes.every(prime => n % prime)) primes.push(n);
    }
    // Round constants: the fractional parts of the cube and square roots of the first primes.
    const k = primes.map(prime => Math.pow(prime, 1 / 3) * 2 ** 32 | 0);
    let h = primes.slice(0, 8).map(prime => Math.pow(prime, 1 / 2) * 2 ** 32 | 0);
    const padded = new Uint8Array((bytes.length + 72) >> 6 << 6);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(padded.length - 4, bytes.length * 8);
    const rotate = (value, bits) => value >>> bits | value << (32 - bits);
    const w = [];
    for (let offset = 0; offset < padded.length; offset += 64) {
        for (let i = 0; i < 64; i++) {
            w[i] = i < 16 ? view.getUint32(offset + i * 4) : (rotate(w[i - 15], 7) ^ rotate(w[i - 15], 18) ^ w[i - 15] >>> 3) +
                w[i - 16] + (rotate(w[i - 2], 17) ^ rotate(w[i - 2], 19) ^ w[i - 2] >>> 10) + w[i - 7] | 0;
        }
        let [a, b, c, d, e, f, g, last] = h;
        for (let i = 0; i < 64; i++) {
            const t1 = last + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + (e & f ^ ~e & g) + k[i] + w[i] | 0;
            const t2 = (rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + (a & b ^ a & c ^ b & c) | 0;
            [last, g, f, e, d, c, b, a] = [g, f, e, d + t1 | 0, c, b, a, t1 + t2 | 0];
        }
        h = [a, b, c, d, e, f, g, last].map((value, i) => value + h[i] | 0);
    }
    return h.map(value => (value >>> 0).toString(16).padStart(8, '0')).join('');
}

// ── Test signature ───────────────────────────────────────────────
// A visible block in the layout of the Austrian PDF-AS signature block (A-Trust PDF Sign, ID Austria,
// formerly Handy-Signatur) and a PAdES ETSI.CAdES.detached signature. It is a FAKE for test data:
// the key below is published, so anyone can make this signature and no one can rely on it.
const testSigner = {
    certificate: 'MIIDpzCCAo+gAwIBAgIUVEVTVAAAAAAAAAAAAAAAAAAAAAEwDQYJKoZIhvcNAQELBQAwbDELMAkGA1UEBhMCQVQxMTAvBgNVBAoMKFBERiBDcmVhdG9yIHVuZCBQREYgRWRpdG9yIOKAkyBUZXN0ZGF0ZW4xKjAoBgNVBAMMIU1VU1RFUiBUZXN0c2lnbmF0dXIg4oCTIFVOR8OcTFRJRzAgFw0wMDAxMDEwMDAwMDBaGA8yMDk5MTIzMTIzNTk1OVowbDELMAkGA1UEBhMCQVQxMTAvBgNVBAoMKFBERiBDcmVhdG9yIHVuZCBQREYgRWRpdG9yIOKAkyBUZXN0ZGF0ZW4xKjAoBgNVBAMMIU1VU1RFUiBUZXN0c2lnbmF0dXIg4oCTIFVOR8OcTFRJRzCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBANzLhKaVnlbgaX0pYFpYS/fruKaHwvFvNGRn5JvTNVS1JGldmquuF3cvHBnjKwbZl+V9CmHCuNhS4WCSavOGsp5KtcX9Aol3JDWYcDtAD2EYrx5TyWiTbDacmkWZahIngfQSf0Eyc1EHEnv2ORZ7H1SPTRtH6PiOy8GuMBO3u4zMbrsPSleGWvrdrNRW4JYtrwFv+bI7RmMtGIM+c9OqAxlj//RvutOdhEJVLbtyndU+9IyLPXlSWZLZwYK5KrX1BafjihnF8axA/0Be6N0z/4je7fqgZcfx45I2R0sUcFSOVvMzRJlwuHy/CVeDkdgMdTGNt4FlCvZrl/nGCnneYt8CAwEAAaM/MD0wDgYDVR0PAQH/BAQDAgbAMAwGA1UdEwEB/wQCMAAwHQYDVR0OBBYEFO2gcKgLe8vs1vYHR7Fxj0FzUHFvMA0GCSqGSIb3DQEBCwUAA4IBAQC9vDtQqKR96in2OVtbr/5Nb6f7PQeyrA5S6qaZSohVPvkpNwfj5FOpxy4rKEawbstdZ0F7pLdsKy8xHPZlpj1oP+flV0q8+IZe9J+n4ZhagP1EF/ThsqKHNZMFZidutf3MyVTxwrtKrUOa7q6JTY+F22wOgoSqNXTZN0Fxb4kcqqP3nGooKOU1mTLzOpbNJtVi45URcH+J7Qa63RSX/yNm+peIhQWAYqkmQY9hD3veaJ0yRAkdgj3YCja3ZZTcwspFLDNj+vpv/T5V7fxF5Mkvr7HgTHRheaz+9yeC5fUjvA8D9WrpqJS3Eta4ym2Sxup6/W8H3HUZUNqm446d10eg',
    issuerAndSerial: '308184306c310b30090603550406130241543131302f060355040a0c285044462043726561746f7220756e642050444620456469746f7220e280932054657374646174656e312a302806035504030c214d555354455220546573747369676e6174757220e2809320554e47c39c4c54494702145445535400000000000000000000000000000001',
    modulus: 0xdccb84a6959e56e0697d29605a584bf7ebb8a687c2f16f346467e49bd33554b524695d9aabae17772f1c19e32b06d997e57d0a61c2b8d852e160926af386b29e4ab5c5fd028977243598703b400f6118af1e53c968936c369c9a45996a122781f4127f4132735107127bf639167b1f548f4d1b47e8f88ecbc1ae3013b7bb8ccc6ebb0f4a57865afaddacd456e0962daf016ff9b23b46632d18833e73d3aa031963fff46fbad39d8442552dbb729dd53ef48c8b3d79525992d9c182b92ab5f505a7e38a19c5f1ac40ff405ee8dd33ff88deedfaa065c7f1e39236474b1470548e56f333449970b87cbf09578391d80c75318db781650af66b97f9c60a79de62dfn,
    privateExponent: 0x05fa1dd10e5434a37a079379212682fd30ddf7981c67d54e7bf892a323ddfc608ca7e73c220004abe8b69b4cf34658b24c3c6f59c8388da07248c1b417b6e29132085324ccd3aa8509fe3b2829eabe33b9bf19b1f021d35faf3f356abd4400296878c6f244eab4a08ecea7e16f3517a9c300698cc373558d07d164d3dd0cb2bc6d96f02968970e95a247098b45b071e6b690a21780c3a4ca197378269a3b8a9bfe2e1f4662e949b2ef66ed79b1684d82323c64ccb315a863b9e594a2213b0718f6b83cb10d65abe6c536769196825e76f5322932d68a09ef1bdca30a9c47cdb53669d18ba0670032a1ff2af54ceba56ca15ec43b49e2d00e3c74675101046149n,
    issuer: 'CN=MUSTER Testsignatur – UNGÜLTIG, O=PDF Creator und PDF Editor – Testdaten, C=AT',
    serial: '5445535400000000000000000000000000000001'
};
const testSignatureRows = [
    ['Prüfinformation', 'UNGÜLTIG: mit einem öffentlich bekannten Testschlüssel erstellt, nur für Testdaten und Tests. ' +
        'INVALID: made with a publicly known test key, for test data and testing only.'],
    ['Hinweis', 'Keine echte und keine qualifizierte elektronische Signatur, ohne Rechtswirkung. ' +
        'Not a real or qualified electronic signature; it has no legal effect.']
];
// The close-to-real style keeps the neutral PDF-AS layout and wording, without any banner, logo or trust claim.
// The test certificate and the notice still say that the signature is a test without legal effect.
const realisticSignatureRows = [
    ['Methode', 'ETSI.CAdES.detached, RSA-SHA256'],
    ['Prüfinformation', 'Informationen zur Prüfung der elektronischen Signatur finden Sie unter: https://www.signaturpruefung.gv.at'],
    ['Hinweis', 'Testsignatur ohne Rechtswirkung.']
];
const signaturePlaceholder = 8192;
const unsetRange = PDFName.of('**********');

function testSignatureSettings(signer, signedAt, style) {
    signer = signer.replace(/\s+/g, ' ').trim();
    if (!signer || signer.length > 100) throw new Error('Enter a signer name of 1 to 100 characters.');
    const time = signedAt.trim() || new Date().toISOString().slice(0, 19) + 'Z';
    const date = new Date(time);
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(time) || isNaN(date) || date.toISOString().slice(0, 19) + 'Z' !== time) {
        throw new Error('Enter the signing time in UTC, for example 2026-12-07T10:15:00Z.');
    }
    return { signer, signedAt: time, date, style };
}

function drawTestSignature(document, page, signature, labelFont, valueFont) {
    const size = 8, leading = 10, pad = 4, black = rgb(0, 0, 0), white = rgb(1, 1, 1);
    const realistic = signature.style === 'realistic';
    const red = realistic ? rgb(0.3, 0.3, 0.3) : rgb(0.75, 0.05, 0.05);
    const angle = (page.getRotation().angle % 360 + 360) % 360;
    const box = page.getCropBox();
    const [visibleWidth, visibleHeight] = angle % 180 ? [box.height, box.width] : [box.width, box.height];
    // Draw in visible coordinates: this matrix maps them onto the rotated page.
    const matrix = {
        0: [1, 0, 0, 1, box.x, box.y],
        90: [0, 1, -1, 0, box.x + box.width, box.y],
        180: [-1, 0, 0, -1, box.x + box.width, box.y + box.height],
        270: [0, -1, 1, 0, box.x, box.y + box.height]
    }[angle];
    const width = Math.min(visibleWidth - 48, 480);
    const markWidth = width / 7;
    const labelWidth = (width - markWidth) / 5;
    const wrap = (text, font, cell, textSize = size) => breakTextIntoLines(text, [' ', '-', '/', ','], cell - 2 * pad,
        part => font.widthOfTextAtSize(part, textSize)).flatMap(line => {
        const parts = [''];
        for (const char of line) {
            if (parts.at(-1) && font.widthOfTextAtSize(parts.at(-1) + char, textSize) > cell - 2 * pad) parts.push('');
            parts[parts.length - 1] += char;
        }
        return parts;
    });
    const heading = realistic ? [] : wrap('MUSTER – UNGÜLTIGE TESTSIGNATUR · SAMPLE – INVALID TEST SIGNATURE', labelFont, width, 9);
    const rows = [
        ['Unterzeichner', signature.signer],
        ['Datum/Zeit-UTC', signature.signedAt],
        ['Aussteller-Zertifikat', testSigner.issuer],
        ['Serien-Nr.', testSigner.serial],
        ...realistic ? realisticSignatureRows : testSignatureRows
    ].map(([label, value]) => {
        const labels = wrap(label, labelFont, labelWidth);
        const values = wrap(value, valueFont, width - markWidth - labelWidth);
        return { labels, values, height: Math.max(labels.length, values.length) * leading + 2 * pad };
    });
    const headingHeight = heading.length && heading.length * 11 + 2 * pad;
    const height = headingHeight + rows.reduce((sum, row) => sum + row.height, 0);
    const top = 24 + height;
    const left = (visibleWidth - width) / 2;
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...matrix));
    page.drawRectangle({ x: left, y: top - height, width, height, color: white, borderColor: black, borderWidth: 0.5 });
    if (headingHeight) page.drawRectangle({ x: left, y: top - headingHeight, width, height: headingHeight, color: red });
    for (const [index, line] of heading.entries()) {
        page.drawText(line, { x: left + pad, y: top - pad - 8 - index * 11, size: 9, font: labelFont, color: white });
    }
    // Our own mark in place of the official signature logo.
    const markTop = top - headingHeight;
    const markHeight = height - headingHeight;
    page.drawRectangle({ x: left + pad, y: markTop - markHeight + pad, width: markWidth - 2 * pad, height: markHeight - 2 * pad,
        borderColor: red, borderWidth: 1.5 });
    const marks = realistic ? [['SIGNATUR', 7, -2.5]] : [['TEST', 14, 8], ['MUSTER', 7, -6], ['UNGÜLTIG', 7, -16]];
    for (const [text, textSize, offset] of marks) {
        const textWidth = labelFont.widthOfTextAtSize(text, textSize);
        page.drawText(text, { x: left + (markWidth - textWidth) / 2, y: markTop - markHeight / 2 + offset,
            size: textSize, font: labelFont, color: red });
    }
    let rowTop = markTop;
    for (const { labels, values, height: rowHeight } of rows) {
        page.drawRectangle({ x: left + markWidth, y: rowTop - rowHeight, width: width - markWidth, height: rowHeight,
            borderColor: black, borderWidth: 0.25 });
        for (const [column, lines, font, x] of [[0, labels, labelFont, left + markWidth], [1, values, valueFont, left + markWidth + labelWidth]]) {
            for (const [index, line] of lines.entries()) {
                page.drawText(line, { x: x + pad, y: rowTop - pad - 7 - index * leading, size, font, color: column ? black : red });
            }
        }
        rowTop -= rowHeight;
    }
    page.pushOperators(popGraphicsState());

    const [a, b, c, d, e, f] = matrix;
    const corners = [[left, top - height], [left + width, top]].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
    const { context } = document;
    const value = context.register(context.obj({
        Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'ETSI.CAdES.detached',
        ByteRange: [0, unsetRange, unsetRange, unsetRange],
        Contents: PDFHexString.of('0'.repeat(signaturePlaceholder)),
        M: PDFString.fromDate(signature.date),
        Name: PDFHexString.fromText(signature.signer),
        Reason: PDFHexString.fromText(realistic ? 'Testsignatur ohne Rechtswirkung. Test signature without legal effect.'
            : 'UNGÜLTIGE TESTSIGNATUR, nur für Testdaten und Tests. INVALID TEST SIGNATURE, for test data and testing only.')
    }));
    const form = document.catalog.getOrCreateAcroForm();
    const field = context.register(context.obj({
        Type: 'Annot', Subtype: 'Widget', FT: 'Sig', F: 132, P: page.ref, V: value,
        T: PDFString.of('Testsignatur ' + (form.normalizedEntries().Fields.size() + 1)),
        Rect: [Math.min(corners[0][0], corners[1][0]), Math.min(corners[0][1], corners[1][1]),
            Math.max(corners[0][0], corners[1][0]), Math.max(corners[0][1], corners[1][1])],
        AP: { N: context.register(context.formXObject([], { BBox: [0, 0, 0, 0] })) }
    }));
    form.addField(field);
    form.dict.set(PDFName.of('SigFlags'), PDFNumber.of(3));
    page.node.addAnnot(field);
}

function signTestSignature(bytes) {
    const text = new TextDecoder('latin1').decode(bytes);
    const range = '/ByteRange [ 0 /********** /********** /********** ]';
    const rangeAt = text.lastIndexOf(range);
    const start = text.indexOf('<' + '0'.repeat(signaturePlaceholder) + '>', rangeAt);
    const end = start + signaturePlaceholder + 2;
    const ascii = (value, at) => bytes.set(Array.from(value, char => char.charCodeAt(0)), at);
    ascii(`/ByteRange [ 0 ${start} ${end} ${bytes.length - end}`.padEnd(range.length - 1) + ']', rangeAt);
    const signed = new Uint8Array(bytes.length - end + start);
    signed.set(bytes.subarray(0, start));
    signed.set(bytes.subarray(end), start);

    const hex = data => Array.from(data, byte => byte.toString(16).padStart(2, '0')).join('');
    const unhex = value => Uint8Array.from(value.match(/../g), pair => parseInt(pair, 16));
    // DER: a tag, its length, then the concatenated contents (hex strings).
    const der = (tag, ...parts) => {
        const body = parts.join('');
        const length = body.length / 2;
        const size = length < 128 ? '' : length < 256 ? '81' : '82';
        return tag + size + length.toString(16).padStart(size ? Number(size[1]) * 2 : 2, '0') + body;
    };
    const certificate = Uint8Array.from(atob(testSigner.certificate), char => char.charCodeAt(0));
    const sha256Algorithm = der('30', '0609608648016503040201');
    const idData = '06092a864886f70d010701';
    const attributes = [
        der('30', '06092a864886f70d010903', der('31', idData)),
        der('30', '06092a864886f70d010904', der('31', der('04', sha256(signed)))),
        der('30', '060b2a864886f70d010910022f', der('31', der('30', der('30', der('30', der('04', sha256(certificate)))))))
    ].sort();
    // RSASSA-PKCS1-v1_5 with SHA-256 over the DER SET of signed attributes.
    const digestInfo = '3031300d060960864801650304020105000420' + sha256(unhex(der('31', ...attributes)));
    const message = BigInt('0x0001' + 'ff'.repeat(256 - 3 - digestInfo.length / 2) + '00' + digestInfo);
    let result = 1n;
    for (let base = message, exponent = testSigner.privateExponent; exponent; exponent >>= 1n) {
        if (exponent & 1n) result = result * base % testSigner.modulus;
        base = base * base % testSigner.modulus;
    }
    const signerInfo = der('30', '020101', testSigner.issuerAndSerial, sha256Algorithm, der('a0', ...attributes),
        '300d06092a864886f70d01010b0500', der('04', result.toString(16).padStart(512, '0')));
    const signedData = der('30', '020101', der('31', sha256Algorithm), der('30', idData), der('a0', hex(certificate)), der('31', signerInfo));
    ascii(der('30', '06092a864886f70d010702', der('a0', signedData)).padEnd(signaturePlaceholder, '0'), start + 1);
    return bytes;
}

function getOutput(state) {
    if (state.output) return state.output;
    const edits = state.edits.slice();
    const rotations = new Map(state.rotations);
    const disclaimer = disclaimerSettings();
    const signature = byId('signatureCheckbox').checked && [byId('signatureSigner').value, byId('signatureTime').value, byId('signatureStyle').value];

    const output = (async () => {
        if (!edits.length && !rotations.size && !disclaimer.text && !signature) return state.bytes;
        const signing = signature && testSignatureSettings(...signature);
        const document = await PDFDocument.load(state.bytes, { updateMetadata: false });
        const pages = document.getPages();
        const cache = new Map();
        // A PDF can share one indirect array of content streams across pages.
        // pdf-lib appends drawing operators to that array, so detach it first.
        const drawnPages = disclaimer.text ? pages : new Set([...edits.map(edit => pages[edit.page]), ...signature ? [pages.at(-1)] : []]);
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
        if (state.signed) clearSignatures(document);
        if (!signing) return document.save({ updateFieldAppearances: false });
        const values = [signing.signer, signing.signedAt, testSigner.issuer, testSigner.serial, ...testSignatureRows.map(row => row[1])];
        drawTestSignature(document, pages.at(-1), signing, await document.embedFont(StandardFonts.HelveticaBold),
            await fontFor(document, cache, 'helvetica', values.join(' ')));
        // The signature is patched into the saved bytes, so its objects must not be compressed.
        return signTestSignature(await document.save({ updateFieldAppearances: false, useObjectStreams: false }));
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

// Paint annotations against two contrasting backdrops. A transparent or blending
// highlight can preserve underlying ink even when its isolated alpha is 255.
async function annotationPaint(page, viewport) {
    const annotations = await page.getAnnotations();
    if (!annotations.length) return;
    const scale = Math.min(1, 1024 / Math.max(viewport.width, viewport.height));
    async function paint(background) {
        const layer = document.createElement('canvas');
        layer.width = Math.max(1, Math.ceil(viewport.width * scale));
        layer.height = Math.max(1, Math.ceil(viewport.height * scale));
        const context = layer.getContext('2d', { willReadFrequently: true });
        let started = false;
        await page.render({
            canvas: layer, viewport, background,
            transform: [layer.width / viewport.width, 0, 0, layer.height / viewport.height, 0, 0],
            // PDF.js emits all annotation operators after the page content.
            operationsFilter(index, operators) {
                if (operators.fnArray[index] === OPS.beginAnnotation) started = true;
                return started;
            }
        }).promise;
        return context;
    }
    return Promise.all([paint('#000000'), paint('#ffffff')]);
}

function coveredByAnnotation(placement, x1, y1, x2, y2) {
    const { paint, viewport } = placement;
    if (!paint) return false;
    const { width, height } = paint[0].canvas;
    const left = Math.max(0, Math.min(width - 1, Math.floor(x1 * width / viewport.width)));
    const top = Math.max(0, Math.min(height - 1, Math.floor(y1 * height / viewport.height)));
    const right = Math.min(width, Math.ceil(x2 * width / viewport.width));
    const bottom = Math.min(height, Math.ceil(y2 * height / viewport.height));
    const [dark, light] = paint.map(context => context.getImageData(left, top,
        Math.max(1, right - left), Math.max(1, bottom - top)).data);
    return dark.every((value, index) => value === light[index]);
}

const coveredMessage = 'This placement is covered by an existing PDF annotation. Choose another position.';

async function renderPDFPreview({ keepTextAnchor = false } = {}) {
    const state = session;
    if (!state) return;
    const request = ++renderVersion;
    const pageIndex = currentPage;
    renderTask?.cancel();
    view = undefined;
    byId('selectionLayer').hidden = true;
    clearPlacement(undefined, keepTextAnchor);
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
        const [, paint] = await Promise.all([renderTask.promise, annotationPaint(page, viewport)]);
        if (request !== renderVersion) return;

        // Copy completed pixels once, so rapid navigation never draws a stale page.
        canvas.width = surface.width;
        canvas.height = surface.height;
        canvas.style.width = viewport.width + 'px';
        canvas.style.height = viewport.height + 'px';
        canvas.getContext('2d').drawImage(surface, 0, 0);
        canvas.dataset.page = String(pageIndex + 1);
        previewError.hidden = true;
        view = { viewport, page: pageIndex, scale, unit: page.userUnit, paint };
        if (textPoint) {
            keyboardPoint = viewportPoint(viewport, textPoint);
            showGuide(keyboardPoint);
        }
        showSelection();
    } catch (error) {
        if (request !== renderVersion) return;
        if (previewTask) {
            dispose(previewTask);
            previewTask = previewBytes = undefined;
        }
        previewError.textContent = 'Could not refresh the preview: ' + error.message;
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
        toast('Open a PDF first', 'warning');
        return;
    }
    clearPlacement();
    currentTool = tool;
    selection = undefined;
    byId('selectionLayer').hidden = true;
    for (const button of toolButtons) {
        const active = button.dataset.tool === tool;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
    }
    byId('cardTextOptions').style.display = tool === 'text' ? 'block' : 'none';
    byId('cardAnnotationOptions').style.display = ['highlight', 'underline', 'shape'].includes(tool) ? 'block' : 'none';
    byId('shapeTypeGroup').style.display = tool === 'shape' ? '' : 'none';
    updateFillOptions();
    const annotation = config.editor.annotations[tool];
    if (annotation) byId('annotationColor').value = colorValue(annotation.defaultColor, '#000000');
    paper.className = 'preview-paper tool-' + tool;
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-describedby', { select: 'selectHelp', text: 'textPlacementHelp' }[tool] ?? 'annotationPlacementHelp');
    if (announce) log('Tool: ' + tools[tool]);
}

function updateFillOptions() {
    const closed = currentTool === 'shape' && byId('shapeType').value !== 'arrow';
    byId('shapeFillGroup').style.display = closed ? '' : 'none';
    byId('fillColorGroup').style.display = byId('shapeFill').value === 'custom' ? '' : 'none';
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
    toast('Page ' + (currentPage + 1) + ' rotated to ' + next + '°');
}

function clearPlacement(event, keepTextAnchor = false) {
    if (event && (!event.isPrimary || (drag && drag.pointer !== event.pointerId))) return;
    if (drag && canvas.hasPointerCapture(drag.pointer)) canvas.releasePointerCapture(drag.pointer);
    drag = undefined;
    if (!keepTextAnchor) textPoint = undefined;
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
    if (!view || !event.isPrimary || event.button !== 0) return;
    const position = pointerPosition(event);
    if (currentTool === 'select') {
        const target = editAt(position);
        selectEdit(target?.index);
        if (!target) return;
        drag = { position, pointer: event.pointerId, target };
        canvas.setPointerCapture(event.pointerId);
        return;
    }
    if (currentTool === 'text') {
        textPoint = point(view.viewport, position.x, position.y);
        showGuide(position);
        return;
    }
    drag = { position: placementStart || position, pointer: event.pointerId };
    canvas.setPointerCapture(event.pointerId);
    showGuide(drag.position, position);
});

canvas.addEventListener('pointermove', event => {
    if (drag?.pointer !== event.pointerId || !view) return;
    if (drag.target) showSelection(draggedPoints(drag.target, drag.position, pointerPosition(event)));
    else showGuide(drag.position, pointerPosition(event));
});

canvas.addEventListener('pointerup', event => {
    if (!view || drag?.pointer !== event.pointerId) return;
    const start = drag.position;
    const end = pointerPosition(event);
    const { target } = drag;
    clearPlacement();
    if (target) {
        if (start.x !== end.x || start.y !== end.y) dragEdit(target, start, end);
        else selectEdit(target.index);
        return;
    }
    if (!placeAnnotation(start, end)) {
        placementStart = start;
        showGuide(start);
    }
});
canvas.addEventListener('pointercancel', event => {
    clearPlacement(event);
    showSelection();
});

// A graphic needs a visible extent: two scaled points in length, or in both directions for areas.
function tooSmall(type, shape, start, end) {
    const { scale } = view;
    const dx = Math.abs(start.x - end.x);
    const dy = Math.abs(start.y - end.y);
    if (type === 'underline') return dx < 2 * scale;
    if (shape === 'arrow' && type === 'shape') return Math.hypot(dx, dy) < 2 * scale;
    return Math.min(dx, dy) < 2 * scale;
}

// Whether a graphic, with its stroke and arrowhead, would cover an existing PDF annotation.
function graphicCovered(type, shape, start, end) {
    const { scale } = view;
    const bounds = [start, end];
    if (type === 'shape' && shape === 'arrow') bounds.push(...arrowHead(start, end, 10 * scale));
    const halfStroke = (type === 'highlight' ? 0 : type === 'underline' ? 0.75 : 1) * scale;
    const xs = bounds.map(p => p.x);
    const ys = bounds.map(p => p.y);
    return coveredByAnnotation(view, Math.min(...xs) - halfStroke, Math.min(...ys) - halfStroke,
        Math.max(...xs) + halfStroke, Math.max(...ys) + halfStroke);
}

function placeAnnotation(start, end) {
    const { viewport, page, unit } = view;
    const shape = byId('shapeType').value;
    if (tooSmall(currentTool, shape, start, end)) return false;

    if (currentTool === 'underline') start.y = end.y = Math.max(start.y, end.y);
    if (graphicCovered(currentTool, shape, start, end)) {
        clearPlacement();
        toast(coveredMessage, 'error');
        return true;
    }
    const opacity = config.editor.annotations.highlight.opacity;
    const color = byId('annotationColor').value;
    const fillMode = currentTool === 'shape' && shape !== 'arrow' ? byId('shapeFill').value : 'none';
    session.edits.push({
        type: currentTool, shape, page, unit, color,
        fill: { same: color, custom: byId('fillColor').value }[fillMode],
        opacity: typeof opacity === 'number' ? Math.max(0, Math.min(1, opacity)) : 0.4,
        start: point(viewport, start.x, start.y),
        end: point(viewport, end.x, end.y)
    });
    updateDocument();
    toast(editName(session.edits.at(-1)) + ' added');
    return true;
}

function editName({ type, shape }) {
    return type === 'shape' ? shapeLabels[shape] : tools[type];
}

// ── Select: move, resize and reshape additions until the PDF is downloaded ──
const grip = 8;
// Which end supplies a handle's x and y: the two ends, then the other two corners of a box.
const handleOwners = [[0, 0], [1, 1], [0, 1], [1, 0]];

function editPoints(edit) {
    const toView = pdfPoint => viewportPoint(view.viewport, pdfPoint);
    return (edit.type === 'text' ? [edit.position, ...edit.box] : [edit.start, edit.end]).map(toView);
}

function editHandles(edit, [a, b]) {
    // Text only moves. Lines have their two ends; areas have four corners.
    if (edit.type === 'text') return [];
    if (edit.type === 'underline' || edit.shape === 'arrow') return [a, b];
    return handleOwners.map(([x, y]) => ({ x: [a, b][x].x, y: [a, b][y].y }));
}

function editAt(position) {
    for (let index = session.edits.length - 1; index >= 0; index--) {
        const edit = session.edits[index];
        if (edit.page !== view.page) continue;
        const points = editPoints(edit);
        const handle = editHandles(edit, points).findIndex(p => Math.hypot(p.x - position.x, p.y - position.y) <= grip);
        if (handle >= 0) return { index, handle };
        const [a, b] = edit.type === 'text' ? points.slice(1) : points;
        if (edit.type === 'underline' || edit.shape === 'arrow') {
            const length = Math.hypot(b.x - a.x, b.y - a.y);
            const along = Math.max(0, Math.min(1, ((position.x - a.x) * (b.x - a.x) + (position.y - a.y) * (b.y - a.y)) / length ** 2));
            if (Math.hypot(a.x + along * (b.x - a.x) - position.x, a.y + along * (b.y - a.y) - position.y) <= grip) return { index, handle };
        } else if (position.x >= Math.min(a.x, b.x) - grip && position.x <= Math.max(a.x, b.x) + grip &&
            position.y >= Math.min(a.y, b.y) - grip && position.y <= Math.max(a.y, b.y) + grip) {
            return { index, handle };
        }
    }
}

// The viewport points of an addition after dragging it, or one of its handles, from one point to another.
function draggedPoints({ index, handle }, from, to) {
    const edit = session.edits[index];
    const { width, height } = view.viewport;
    const points = editPoints(edit);
    const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
    if (handle < 0) {
        // The whole addition stays on the page.
        const xs = points.map(p => p.x);
        const ys = points.map(p => p.y);
        const dx = clamp(to.x - from.x, -Math.min(...xs), width - Math.max(...xs));
        const dy = clamp(to.y - from.y, -Math.min(...ys), height - Math.max(...ys));
        return points.map(p => ({ x: p.x + dx, y: p.y + dy }));
    }
    const [xOwner, yOwner] = handleOwners[handle];
    points[xOwner].x = clamp(to.x, 0, width);
    // An underline stays horizontal.
    if (edit.type !== 'underline') points[yOwner].y = clamp(to.y, 0, height);
    return points;
}

function dragEdit(target, from, to) {
    const edit = session.edits[target.index];
    const points = draggedPoints(target, from, to);
    if (edit.type !== 'text' && tooSmall(edit.type, edit.shape, ...points)) {
        toast('The ' + editName(edit).toLowerCase() + ' would be too small.', 'error');
        return;
    }
    if (edit.type === 'text' ? coveredByAnnotation(view, points[1].x, points[1].y, points[2].x, points[2].y)
        : graphicCovered(edit.type, edit.shape, ...points)) {
        toast(coveredMessage, 'error');
        return;
    }
    const pdfPoints = points.map(p => point(view.viewport, p.x, p.y));
    // Replace the edit, so an export that is already running keeps its snapshot.
    session.edits[target.index] = edit.type === 'text'
        ? { ...edit, position: pdfPoints[0], box: pdfPoints.slice(1) }
        : { ...edit, start: pdfPoints[0], end: pdfPoints[1] };
    selection = target.index;
    updateDocument();
    toast(editName(edit) + (target.handle < 0 ? ' moved' : ' resized'));
}

function showSelection(points) {
    const layer = byId('selectionLayer');
    const edit = session?.edits[selection];
    if (!view || !edit || edit.page !== view.page) {
        layer.hidden = true;
        return;
    }
    points ??= editPoints(edit);
    const [a, b] = edit.type === 'text' ? points.slice(1) : points;
    const percent = (value, total) => value / total * 100 + '%';
    const { width, height } = view.viewport;
    layer.hidden = false;
    layer.replaceChildren(...[[Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y), 'selection-box'],
        ...editHandles(edit, [a, b]).map(p => [p.x, p.y, 0, 0, 'selection-handle'])].map(([x, y, w, h, name]) => {
        const element = document.createElement('div');
        element.className = name;
        Object.assign(element.style, { left: percent(x, width), top: percent(y, height) });
        // Handles keep their fixed CSS size.
        if (name === 'selection-box') Object.assign(element.style, { width: percent(w, width), height: percent(h, height) });
        return element;
    }));
}

function selectEdit(index) {
    selection = index;
    showSelection();
    if (index !== undefined) byId('placementStatus').textContent = editName(session.edits[index]) + ' selected on page ' + (view.page + 1);
}

canvas.addEventListener('keydown', event => {
    if (!view) return;
    if (currentTool === 'select') {
        selectionKey(event);
        return;
    }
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
            event.preventDefault();
            choosePoint(position);
            return;
        default: return;
    }
    event.preventDefault();
    showPosition(position);
});

// Enter or Space selects the next addition on the page, the arrows move it, Alt with the arrows moves its
// end or second corner, Shift takes larger steps, and Escape clears the selection.
function selectionKey(event) {
    const onPage = session.edits.flatMap((edit, index) => edit.page === view.page ? [index] : []);
    const step = (event.shiftKey ? 10 : 1) * view.scale;
    const offset = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    const edit = session.edits[selection];
    if (event.key === 'Enter' || event.key === ' ') {
        if (onPage.length) selectEdit(onPage[(onPage.indexOf(selection) + 1) % onPage.length]);
        else toast('There are no additions on this page', 'warning');
    } else if (event.key === 'Escape') {
        selectEdit(undefined);
        byId('placementStatus').textContent = 'Selection cleared';
    } else if (offset && edit?.page === view.page) {
        const handle = event.altKey && edit.type !== 'text' ? 1 : -1;
        const from = handle < 0 ? { x: 0, y: 0 } : editHandles(edit, editPoints(edit))[1];
        dragEdit({ index: selection, handle }, from, { x: from.x + offset[0], y: from.y + offset[1] });
    } else {
        return;
    }
    event.preventDefault();
}

// The CLI and MCP drag between exact page fractions with Select through this event, the same path as a pointer.
canvas.addEventListener('dragpoints', ({ detail: { from: [x1, y1], to: [x2, y2] } }) => {
    const { width, height } = view.viewport;
    const from = { x: x1 * width, y: y1 * height };
    const target = editAt(from);
    if (!target) toast('There is no addition at this point. Choose a point on an addition you added.', 'error');
    else dragEdit(target, from, { x: x2 * width, y: y2 * height });
});

// The CLI and MCP choose exact page fractions through this event; the keyboard uses the same path.
canvas.addEventListener('choosepoint', ({ detail: [x, y] }) => choosePoint({ x: x * view.viewport.width, y: y * view.viewport.height }));

function choosePoint(position) {
    if (currentTool === 'text') {
        textPoint = point(view.viewport, position.x, position.y);
        byId('textInput').focus();
    } else if (!placementStart) {
        placementStart = { ...position };
    } else if (placeAnnotation(placementStart, { ...position })) {
        return;
    }
    showPosition(position);
}

function showPosition(position) {
    const { width, height } = view.viewport;
    keyboardPoint = position;
    showGuide(placementStart || position, placementStart ? position : undefined);
    byId('placementStatus').textContent = Math.round(position.x / width * 100) + '% from the left, ' +
        Math.round(position.y / height * 100) + '% from the top' + (placementStart ? ', choose the end point' : '');
}

function fitAnnotationText(text, font, size, width, above, below) {
    const measure = line => drawnTextWidth(font, line, size);
    const noSpace = () => new Error('There is not enough room for the text. Choose another position or a smaller font.');
    const lines = [];
    for (const paragraph of text.split('\n')) {
        if (!paragraph) {
            lines.push({ text: '' });
            continue;
        }
        const embedding = bidiText.test(paragraph) && bidi.getEmbeddingLevels(paragraph);
        let start = 0;
        const append = text => {
            lines.push({ text, paragraph, embedding, start });
            start += text.length;
        };
        const measureAt = (text, offset = start) => {
            if (!embedding) return measure(text);
            return bidiLineWidth(font, paragraph, embedding, offset, text.length, size);
        };
        for (const line of breakTextIntoLines(paragraph, [' '], width, measure)) {
            if (measureAt(line) <= width) {
                append(line);
                continue;
            }
            // pdf-lib leaves unbroken URLs and identifiers on one overflowing line.
            let chunk = '';
            for (const { segment } of new Intl.Segmenter().segment(line)) {
                if (measureAt(segment, start + chunk.length) > width) throw noSpace();
                if (chunk && measureAt(chunk + segment) > width) {
                    append(chunk);
                    chunk = '';
                }
                chunk += segment;
            }
            append(chunk);
        }
    }
    const ascent = fontAscent(font, size);
    const descent = font.heightAtSize(size) - ascent;
    if (ascent > above || (lines.length - 1) * size * 1.2 + descent > below) throw noSpace();
    return lines;
}

async function applyText() {
    const input = byId('textInput');
    const draft = input.value;
    const text = draft.replace(/\r\n?/g, '\n').replaceAll('\t', '    ');
    if (!text.replace(bidiControls, '').trim()) {
        toast('Enter text', 'warning');
        return;
    }
    if (!view) return;
    const state = session;
    const placement = view;
    const { viewport, page, scale, unit } = placement;
    const position = textPoint ? viewportPoint(viewport, textPoint) : { x: viewport.width / 4, y: viewport.height / 2 };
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
        const lines = fitAnnotationText(text, font, size,
            (viewport.width - position.x) / units, position.y / units, (viewport.height - position.y) / units);
        if (state !== session) return;
        if (placement.paint && lines.every((line, index) => {
            if (!line.text.trim()) return true;
            const visual = line.embedding ? bidi.getReorderedString(line.paragraph, line.embedding, line.start,
                line.start + line.text.length - 1).slice(line.start, line.start + line.text.length) : line.text;
            const leading = visual.slice(0, visual.length - visual.trimStart().length);
            const trailing = visual.slice(visual.trimEnd().length);
            const width = line.embedding
                ? bidiLineWidth(font, line.paragraph, line.embedding, line.start, line.text.length, size)
                : drawnTextWidth(font, line.text, size);
            const left = position.x + drawnTextWidth(font, leading, size) * units;
            const right = position.x + (width - drawnTextWidth(font, trailing, size)) * units;
            const top = position.y + (index * 1.2 * size - fontAscent(font, size)) * units;
            return coveredByAnnotation(placement, left, top, right, top + font.heightAtSize(size) * units);
        })) throw new Error(coveredMessage);
        const width = Math.max(...lines.map(line => line.embedding
            ? bidiLineWidth(font, line.paragraph, line.embedding, line.start, line.text.length, size)
            : drawnTextWidth(font, line.text, size)));
        const descent = font.heightAtSize(size) - fontAscent(font, size);
        state.edits.push({
            type: 'text', page, text: lines.map(line => line.text).join('\n'), lines, color, face, size,
            angle: viewport.rotation,
            position: point(viewport, position.x, position.y),
            // The text's extent, for selecting and moving it.
            box: [point(viewport, position.x, position.y - fontAscent(font, size) * units),
                point(viewport, position.x + width * units, position.y + ((lines.length - 1) * size * 1.2 + descent) * units)]
        });
        if (input.value === draft) input.value = '';
        updateDocument();
        toast('Text added');
        // Applying disables the button, which drops keyboard focus to the page body.
        if ([document.body, applyButton].includes(document.activeElement)) input.focus();
    } catch (error) {
        if (state === session) toast(error.message, 'error');
    } finally {
        state.applyingText = false;
        updateControls();
    }
}

function updateDisclaimerLabel() {
    byId('disclaimerLabel').textContent = 'Enable disclaimer (' + byId('disclaimerText').value + ')';
}

async function exportPDF() {
    const state = session;
    if (!state || state.exporting || state.applyingText) return;
    state.exporting = true;
    updateControls();
    try {
        const output = getOutput(state);
        const bytes = await output;
        if (state !== session) return;
        if (state.output !== output) {
            toast('The PDF changed. Start the download again.', 'warning');
            return;
        }
        if (state.signed && bytes !== state.bytes && !window.confirm(
            'Editing invalidates the digital signature. The signature will be removed from the edited copy. Download the unsigned copy?'
        )) return;
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'edited_' + state.name.replace(/(?:\.pdf)+$/i, '').replace(/[<>:"/\\|?*]/g, '_').slice(0, 100) + '.pdf';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        toast('PDF downloaded');
    } catch (error) {
        if (state === session) toast('PDF export failed: ' + error.message, 'error');
        log(error.message);
    } finally {
        state.exporting = false;
        updateControls();
    }
}

function resetEditor() {
    const edits = session?.edits.length;
    if (edits && !window.confirm('Discard ' + edits + (edits === 1 ? ' edit' : ' edits') + ' and close the PDF?')) return;
    uploadVersion++;
    dispose(uploadTask);
    uploadTask = undefined;
    loadingFile = false;
    clearPreview();
    dispose(session?.task);
    session = undefined;
    currentPage = 0;
    selectTool('select');
    applyConfig({ resetZoom: true });
    fileInput.value = '';
    byId('textInput').value = '';
    uploadZone.classList.remove('has-file');
    uploadZone.querySelector('.upload-text').textContent = 'Drag a PDF here or click to choose a file';
    byId('fileInfo').style.display = 'none';
    toast('Editor reset');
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
    ['Previous page', () => navigate(-1)],
    ['Next page', () => navigate(1)],
    ['Rotate page', rotatePage],
    ['Apply text to PDF', applyText],
    ['Edit configuration', toggleConfig],
    ['Save configuration', saveConfig],
    ['Reload configuration', reloadConfig]
]) document.querySelector('[aria-label="' + label + '"]').addEventListener('click', handler);
for (const button of toolButtons) button.addEventListener('click', () => selectTool(button.dataset.tool, true));
for (const id of ['disclaimerCheckbox', 'disclaimerPosition', 'disclaimerColor', 'disclaimerText']) {
    byId(id).addEventListener('change', () => {
        updateDisclaimerLabel();
        updateDocument();
    });
}
byId('disclaimerText').addEventListener('input', updateDisclaimerLabel);
for (const id of ['signatureCheckbox', 'signatureSigner', 'signatureTime', 'signatureStyle']) byId(id).addEventListener('change', updateDocument);
for (const id of ['shapeType', 'shapeFill']) byId(id).addEventListener('change', updateFillOptions);
byId('zoomSelect').addEventListener('change', event => {
    zoom = event.target.value;
    void renderPDFPreview({ keepTextAnchor: true });
});
byId('debugToggle').addEventListener('click', () => {
    debug = !debug;
    setDebug();
});
byId('exportBtn').addEventListener('click', exportPDF);
byId('refreshBtn').addEventListener('click', renderPDFPreview);
byId('resetBtn').addEventListener('click', resetEditor);
byId('undoBtn').addEventListener('click', () => {
    const edit = session.edits.pop();
    selection = undefined;
    updateDocument();
    toast(editName(edit) + ' removed from page ' + (edit.page + 1));
    if (!session.edits.length) canvas.focus();
});
let previewWidth = preview.clientWidth;
function syncPreviewWidth() {
    const width = preview.clientWidth;
    if (zoom === 'fit-width' && width !== previewWidth) void renderPDFPreview({ keepTextAnchor: true });
    previewWidth = width;
}
function setSidebarWidth(width) {
    const max = Math.min(SIDEBAR_MAX, Math.floor(window.innerWidth * 0.65));
    const next = Math.round(Math.max(SIDEBAR_MIN, Math.min(max, width)));
    document.documentElement.style.setProperty('--sidebar-width', next + 'px');
    sidebarResizer.setAttribute('aria-valuenow', String(next));
    sidebarResizer.setAttribute('aria-valuemax', String(max));
    syncPreviewWidth();
}
let resizingSidebar = false;
function stopSidebarResize() {
    resizingSidebar = false;
    appLayout.classList.remove('resizing');
}
sidebarResizer.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    resizingSidebar = true;
    sidebarResizer.setPointerCapture(event.pointerId);
    appLayout.classList.add('resizing');
});
sidebarResizer.addEventListener('pointermove', event => {
    if (!resizingSidebar) return;
    setSidebarWidth(event.clientX - sidebar.getBoundingClientRect().left);
});
sidebarResizer.addEventListener('pointerup', stopSidebarResize);
sidebarResizer.addEventListener('pointercancel', stopSidebarResize);
sidebarResizer.addEventListener('keydown', event => {
    const step = event.shiftKey ? 50 : 20;
    const current = sidebar.getBoundingClientRect().width;
    const widths = { ArrowLeft: current - step, ArrowRight: current + step, Home: SIDEBAR_MIN, End: SIDEBAR_MAX };
    if (!(event.key in widths)) return;
    event.preventDefault();
    setSidebarWidth(widths[event.key]);
});
sidebarResizer.addEventListener('dblclick', () => setSidebarWidth(SIDEBAR_DEFAULT));
window.addEventListener('resize', syncPreviewWidth);

loadConfig();
applyConfig({ resetZoom: true });
selectTool('select');
setDebug();
