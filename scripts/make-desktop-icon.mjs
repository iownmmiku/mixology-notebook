// Draws the desktop icon (build/icon.png, 512×512): a vermilion square seal
// reading 调酒手册, right column first, with the bundled Noto Serif SC.
// Run once with `node scripts/make-desktop-icon.mjs`; electron-builder turns
// the PNG into the Windows .ico.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const fontCss = new URL('../node_modules/@fontsource-variable/noto-serif-sc/index.css', import.meta.url).href;
const out = fileURLToPath(new URL('../build/icon.png', import.meta.url));

const html = `<!doctype html>
<link rel="stylesheet" href="${fontCss}">
<style>
  html, body { margin: 0; background: transparent; }
  .seal {
    position: absolute; left: 32px; top: 32px; width: 448px; height: 448px;
    box-sizing: border-box; border-radius: 30px; background: #c63d28;
    padding: 40px; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr;
    filter: url(#stamp);
  }
  .seal::before {
    content: ""; position: absolute; inset: 18px; border: 7px solid #efe5cf; border-radius: 14px;
  }
  .seal span {
    display: grid; place-items: center; color: #efe5cf;
    font: 900 172px/1 "Noto Serif SC Variable", serif;
  }
</style>
<svg width="0" height="0" style="position:absolute">
  <filter id="stamp" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="2" seed="21" result="n" />
    <feDisplacementMap in="SourceGraphic" in2="n" scale="5" xChannelSelector="R" yChannelSelector="G" />
  </filter>
</svg>
<div class="seal"><span>手</span><span>调</span><span>册</span><span>酒</span></div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
// A file page, so it may load the local font files (about:blank may not).
const dir = mkdtempSync(join(tmpdir(), 'mixology-icon-'));
writeFileSync(join(dir, 'icon.html'), html);
await page.goto(pathToFileURL(join(dir, 'icon.html')).href);
const loaded = await page.evaluate(async () => (await document.fonts.load('900 172px "Noto Serif SC Variable"', '调酒手册')).length);
if (!loaded) throw new Error('Noto Serif SC did not load');
mkdirSync(fileURLToPath(new URL('../build/', import.meta.url)), { recursive: true });
await page.screenshot({ path: out, omitBackground: true });
await browser.close();
rmSync(dir, { recursive: true, force: true });
console.log('wrote build/icon.png');
