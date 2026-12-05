// Draws every app icon from one design: a vermilion square seal reading
// 调酒手册 (right column first) in the bundled Noto Serif SC, on paper #efe5cf.
//   build/icon.png                         desktop, electron-builder makes the .ico
//   android mipmap-*/ic_launcher*.png       launcher icons (legacy + adaptive foreground)
//   android drawable-*/splash_icon.png      Android 12+ splash icon
//   android drawable*/splash.png            paper splash with the seal centred
// Run with `node scripts/make-icons.mjs` after changing the design.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const PAPER = '#efe5cf';
const RED = '#c63d28';
const root = fileURLToPath(new URL('..', import.meta.url));
const res = join(root, 'android/app/src/main/res');
const fontCss = pathToFileURL(join(root, 'node_modules/@fontsource-variable/noto-serif-sc/index.css')).href;

// The seal is designed at 448px; every length scales with its size.
function sealHtml({ width, height, size, background, circle }) {
  const k = size / 448;
  const px = (n) => `${(n * k).toFixed(3)}px`;
  const plate = circle
    ? `<div style="position:absolute;inset:0;border-radius:50%;background:${PAPER}"></div>`
    : '';
  return `<!doctype html>
<link rel="stylesheet" href="${fontCss}">
<style>
  html, body { margin: 0; width: ${width}px; height: ${height}px; background: ${background}; overflow: hidden; }
  .seal {
    position: absolute; left: ${(width - size) / 2}px; top: ${(height - size) / 2}px;
    width: ${size}px; height: ${size}px; box-sizing: border-box;
    border-radius: ${px(30)}; background: ${RED}; padding: ${px(40)};
    display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr;
    filter: url(#stamp);
  }
  .seal::before {
    content: ""; position: absolute; inset: ${px(18)};
    border: ${px(7)} solid ${PAPER}; border-radius: ${px(14)};
  }
  .seal span { display: grid; place-items: center; color: ${PAPER}; font: 900 ${px(172)}/1 "Noto Serif SC Variable", serif; }
</style>
<svg width="0" height="0" style="position:absolute">
  <filter id="stamp" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency="${(0.05 / k).toFixed(4)}" numOctaves="2" seed="21" result="n" />
    <feDisplacementMap in="SourceGraphic" in2="n" scale="${(5 * k).toFixed(3)}" xChannelSelector="R" yChannelSelector="G" />
  </filter>
</svg>
${plate}<div class="seal"><span>手</span><span>调</span><span>册</span><span>酒</span></div>`;
}

const jobs = [];
const add = (file, opts) => jobs.push({ file, background: 'transparent', ...opts });

// Desktop: 448 seal on a transparent 512 square.
add(join(root, 'build/icon.png'), { width: 512, height: 512, size: 448 });

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [name, d] of Object.entries(densities)) {
  const dir = join(res, `mipmap-${name}`);
  const icon = 48 * d;
  // Legacy square icon (Android 7 and older): the seal nearly fills it.
  add(join(dir, 'ic_launcher.png'), { width: icon, height: icon, size: Math.round(icon * 0.88) });
  // Legacy round icon: the seal on a paper disc.
  add(join(dir, 'ic_launcher_round.png'), { width: icon, height: icon, size: Math.round(icon * 0.6), circle: true });
  // Adaptive foreground, 108dp: the seal stays inside the 66dp safe circle
  // (48dp with its rounded corners); the paper background is a colour.
  add(join(dir, 'ic_launcher_foreground.png'), { width: 108 * d, height: 108 * d, size: 48 * d });
  // Android 12+ splash icon, 288dp, masked to a 192dp circle: a 132dp seal fits.
  add(join(res, `drawable-${name}`, 'splash_icon.png'), { width: 288 * d, height: 288 * d, size: 132 * d });
}

// Full-screen splash images: paper with the same 132dp seal.
const splashes = {
  'drawable': [480, 320, 1],
  'drawable-land-mdpi': [480, 320, 1], 'drawable-land-hdpi': [800, 480, 1.5], 'drawable-land-xhdpi': [1280, 720, 2],
  'drawable-land-xxhdpi': [1600, 960, 3], 'drawable-land-xxxhdpi': [1920, 1280, 4],
  'drawable-port-mdpi': [320, 480, 1], 'drawable-port-hdpi': [480, 800, 1.5], 'drawable-port-xhdpi': [720, 1280, 2],
  'drawable-port-xxhdpi': [960, 1600, 3], 'drawable-port-xxxhdpi': [1280, 1920, 4],
};
for (const [dir, [width, height, d]] of Object.entries(splashes)) {
  add(join(res, dir, 'splash.png'), { width, height, size: 132 * d, background: PAPER });
}

const browser = await chromium.launch();
// A file page, so it may load the local font files (about:blank may not).
const tmp = mkdtempSync(join(tmpdir(), 'mixology-icons-'));
try {
  for (const job of jobs) {
    const page = await browser.newPage({ viewport: { width: job.width, height: job.height } });
    const html = join(tmp, 'icon.html');
    writeFileSync(html, sealHtml(job));
    await page.goto(pathToFileURL(html).href);
    const loaded = await page.evaluate(async () => (await document.fonts.load('900 40px "Noto Serif SC Variable"', '调酒手册')).length);
    if (!loaded) throw new Error('Noto Serif SC did not load');
    mkdirSync(dirname(job.file), { recursive: true });
    await page.screenshot({ path: job.file, omitBackground: job.background === 'transparent' });
    await page.close();
    console.log(`wrote ${job.file.slice(root.length).replace(/\\/g, '/')} (${job.width}x${job.height})`);
  }
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
