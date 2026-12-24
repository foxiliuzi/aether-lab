import { chromium } from 'playwright';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../qa/', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });

const chromePaths = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const executablePath = chromePaths.find((p) => fs.existsSync(p));

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: [
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--no-sandbox',
    '--disable-dev-shm-usage',
  ],
});

const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  acceptDownloads: true,
});
const page = await context.newPage();

const errors = [];
const warnings = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push('CONSOLE ERROR: ' + msg.text());
  if (msg.type() === 'warning' && /shader|webgl|three/i.test(msg.text())) warnings.push('WARN: ' + msg.text());
});

await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle' });
await page.addStyleTag({ content: '.cursor-dot, .cursor-ring { display: none !important; }' });
await page.waitForSelector('body[data-ready="true"]', { timeout: 30000 });
await page.waitForTimeout(1600);

await page.screenshot({ path: OUT + '01-hero.png' });

// Hero 交互测试
await page.click('#hero-preset');
await page.click('#hero-wireframe');
await page.click('#hero-wireframe');
await page.click('#hero-pulse-btn');
await page.waitForTimeout(400);
await page.screenshot({ path: OUT + '01b-hero-crystal-pulse.png' });
await page.click('#hero-preset'); // back toward harmonic -> then reset to organic via evaluate
await page.click('#hero-preset');

async function jumpTo(sel, name) {
  await page.evaluate((s) => {
    window.__AETHER.lenis.scrollTo(s, { immediate: true, offset: -10 });
  }, sel);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}${name}.png` });
}

// 01 物理
await jumpTo('#physics', '02-physics');
const beforeCount = await page.textContent('#body-count');
await page.click('[data-spawn="circle"]');
await page.click('#phys-explode');
await page.click('#phys-flip');
await page.waitForTimeout(600);
await page.screenshot({ path: OUT + '02b-physics-exploded.png' });
const afterCount = await page.textContent('#body-count');
await page.click('#phys-flip');

// 拖拽画布中的物体测试（不报错即可）
const pBox = await page.locator('#physics-canvas').boundingBox();
await page.mouse.move(pBox.x + pBox.width * 0.5, pBox.y + pBox.height * 0.5);
await page.mouse.down();
await page.mouse.move(pBox.x + pBox.width * 0.7, pBox.y + pBox.height * 0.3, { steps: 8 });
await page.mouse.up();

// 02 粒子
await jumpTo('#particles', '03-particles-curl');
const cBox = await page.locator('#particle-canvas').boundingBox();
await page.mouse.move(cBox.x + cBox.width * 0.55, cBox.y + cBox.height * 0.45);
await page.mouse.down();
await page.mouse.move(cBox.x + cBox.width * 0.62, cBox.y + cBox.height * 0.52, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(600);
await page.screenshot({ path: OUT + '03b-particles-repel.png' });

await page.click('[data-pmode="lattice"]');
await page.waitForTimeout(2600);
await page.screenshot({ path: OUT + '03c-particles-lattice.png' });
await page.click('[data-pmode="galaxy"]');
await page.waitForTimeout(1800);
await page.screenshot({ path: OUT + '03d-particles-galaxy.png' });

// 03 材质工作室
await jumpTo('#studio', '04-studio-chrome');
await page.click('[data-mat="glass"]');
await page.click('[data-geo="icosahedron"]');
await page.waitForTimeout(1400);
await page.locator('.studio-layout').screenshot({ path: OUT + '04b-studio-glass.png' });
await page.click('[data-mat="holo"]');
await page.click('[data-geo="torusKnot"]');
await page.waitForTimeout(1200);
await page.locator('.studio-layout').screenshot({ path: OUT + '04c-studio-holo.png' });
await page.click('[data-mat="aurora"]');
await page.click('[data-geo="octahedron"]');
await page.waitForTimeout(1200);
await page.locator('.studio-layout').screenshot({ path: OUT + '04d-studio-aurora.png' });
await page.click('[data-mat="chrome"]');
await page.click('[data-geo="torusKnot"]');
await page.waitForTimeout(1200);
await page.locator('.studio-layout').screenshot({ path: OUT + '04e-studio-chrome-box.png' });

// 04 生成艺术
await jumpTo('#art', '05-art');
const aBox = await page.locator('#art-canvas').boundingBox();
await page.mouse.move(aBox.x + aBox.width * 0.5, aBox.y + aBox.height * 0.2);
await page.mouse.down();
for (let i = 0; i <= 25; i++) {
  const a = (i / 25) * Math.PI * 1.5;
  await page.mouse.move(
    aBox.x + aBox.width * 0.5 + Math.cos(a) * 120,
    aBox.y + aBox.height * 0.5 + Math.sin(a) * 100
  );
}
await page.mouse.up();
await page.click('#art-bloom');
await page.waitForTimeout(2500);
await page.screenshot({ path: OUT + '05b-art-bloom.png' });
const dlPromise = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
await page.click('#art-save');
const dl = await dlPromise;
console.log('Downloaded PNG:', dl ? await dl.suggestedFilename() : 'FAILED');

// 05 交互陈列室
await jumpTo('#motion', '06-motion');
await page.click('#scramble-btn');
await page.click('#orb-btn');
await page.click('#grid-overlay-switch');
await page.waitForTimeout(400);
await page.screenshot({ path: OUT + '06b-motion-active.png' });

// 主题切换测试
await page.click('.swatch[data-accent="cyan"]');
await page.waitForTimeout(800);
await page.screenshot({ path: OUT + '06c-theme-cyan.png' });
await page.click('.swatch[data-accent="lime"]');

// Footer
await jumpTo('#footer', '07-footer');

// 移动端测试
const mPage = await context.newPage();
await mPage.setViewportSize({ width: 390, height: 844 });
mPage.on('pageerror', (e) => errors.push('MOBILE PAGEERROR: ' + e.message));
await mPage.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle' });
await mPage.addStyleTag({ content: '.cursor-dot, .cursor-ring { display: none !important; }' });
await mPage.waitForSelector('body[data-ready="true"]', { timeout: 30000 });
await mPage.waitForTimeout(1000);
await mPage.screenshot({ path: OUT + '08-mobile-hero.png' });
await mPage.click('#menu-toggle');
await mPage.waitForTimeout(400);
await mPage.screenshot({ path: OUT + '08b-mobile-menu.png' });
await mPage.click('#mobile-menu a[data-scroll="#studio"]');
await mPage.waitForTimeout(2600);
const mobileStudioTop = await mPage.evaluate(() => document.querySelector('#studio').getBoundingClientRect().top);
console.log('Mobile #studio rect top after menu nav:', mobileStudioTop);
await mPage.screenshot({ path: OUT + '08c-mobile-studio.png' });

console.log('Physics body count before/after spawn:', beforeCount, afterCount);
console.log('WARNINGS:', JSON.stringify(warnings.slice(0, 10), null, 2));
console.log('ERRORS:', JSON.stringify(errors, null, 2));

await browser.close();
