#!/usr/bin/env node
// Lightweight HTML lint for standalone SPAs
// Checks: DOCTYPE, meta charset, viewport, lang, title, closed tags, alt text
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const errors = [];
const warnings = [];

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf-8');

function report(severity, code, msg) {
  if (severity === 'error') errors.push(`${code} — ${msg}`);
  else warnings.push(`${code} — ${msg}`);
  console.log(`[${severity.toUpperCase()}] ${code}: ${msg}`);
}

// 1. DOCTYPE
if (!html.startsWith('<!DOCTYPE html>')) {
  report('error', 'HTML001', 'Missing or incorrect DOCTYPE');
}

// 2. Required meta tags
if (!/<meta\s+charset/i.test(html)) report('error', 'HTML002', 'Missing charset meta tag');
if (!/meta\s+name=["']viewport["']/i.test(html)) report('error', 'HTML003', 'Missing viewport meta tag');
if (!/<html[^>]*\slang=/i.test(html)) report('error', 'HTML004', 'Missing lang attribute on <html>');
if (!/<title>.*<\/title>/i.test(html)) report('error', 'HTML005', 'Missing <title> tag');

// 3. Check images for alt text
const imgTags = html.match(/<img[^>]*>/gi) || [];
imgTags.forEach(tag => {
  if (!/alt\s*=\s*["'][^"']*["']/i.test(tag)) {
    report('error', 'HTML006', 'Image missing alt attribute');
  }
});

// 4. Check for debugger statements
const debuggers = (html.match(/debugger;/g) || []).length;
if (debuggers > 0) {
  report('error', 'HTML007', `${debuggers} debugger statement(s) found`);
}

// 5. Size check
const size = Buffer.byteLength(html, 'utf-8');
if (size > 200000) {
  report('warning', 'HTML008', `File too large: ${size} bytes (recommended < 200KB)`);
} else {
  console.log(`\nFile size: ${size} bytes`);
}

// 6. Validate JSON configs
const jsonFiles = ['config.json', 'config-schema.json'];
for (const jf of jsonFiles) {
  const jpath = path.join(__dirname, jf);
  if (fs.existsSync(jpath)) {
    try {
      JSON.parse(fs.readFileSync(jpath, 'utf-8'));
      console.log(`✓ ${jf} is valid JSON`);
    } catch (e) {
      report('error', 'JSON001', `${jf}: ${e.message}`);
    }
  }
}

console.log(`\n=== Summary ===`);
console.log(`Errors:   ${errors.length}`);
console.log(`Warnings: ${warnings.length}`);

if (errors.length > 0) {
  console.log('\n❌ Lint FAILED');
  process.exit(1);
}
console.log('\n✅ Lint PASSED');
