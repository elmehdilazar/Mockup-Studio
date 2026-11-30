import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import {
  captureSingleViewport,
  discoverChromiumExecutable,
  guardScrolledTileStickyElements,
  neutralizeStickyAndFixedForCapture,
  restoreStickyAndFixedAfterCapture,
} from './captureService';
import { decodePngToRgba } from './pngTools';

const TORTURE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Multi-Sticky Header Capture Test</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html { scroll-behavior: smooth; font-family: system-ui, -apple-system, sans-serif; }
    body { color: #0f172a; background: transparent; padding-top: 72px; }

    /* Full-viewport fixed background layer (must stay visible across all tiles) */
    .fixed-bg {
      position: fixed;
      inset: 0;
      z-index: -1;
      background: #f8fafc;
      pointer-events: none;
    }

    /* 1. Sticky top announcement bar (height 36px, #4f46e5) */
    .announcement-bar {
      position: sticky;
      top: 0;
      z-index: 120;
      height: 36px;
      margin-top: -72px;
      background: #4f46e5;
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.02em;
    }

    /* 2. Primary fixed navigation bar below announcement bar (top 36px, height 72px, #0f172a + #f97316 bottom stripe) */
    header.main-fixed-header {
      position: fixed;
      top: 36px;
      left: 0;
      right: 0;
      height: 72px;
      z-index: 110;
      background: #0f172a;
      color: #ffffff;
      border-bottom: 6px solid #f97316;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 28px;
      transition: all 0.25s ease;
    }
    header.main-fixed-header .brand {
      font-size: 20px;
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    header.main-fixed-header nav {
      display: flex;
      gap: 20px;
      font-size: 14px;
      font-weight: 500;
    }

    /* 3. JS scroll-triggered hidden sticky clone (hidden at y=0, becomes visible fixed magenta #db2777 at scrollY > 300) */
    header.sticky-clone {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      height: 60px;
      z-index: 150;
      background: #db2777;
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      transform: translateY(-100%);
      opacity: 0;
      pointer-events: none;
    }
    header.sticky-clone.visible {
      transform: translateY(0);
      opacity: 1;
      pointer-events: auto;
    }

    .page-shell {
      max-width: 1160px;
      margin: 0 auto;
      padding: 92px 24px 0;
    }

    /* 4. In-flow promo ribbon that JS switches to position:fixed WITHOUT a spacer at scrollY > 300 (#eab308) */
    .scroll-activated-ribbon {
      position: relative;
      height: 44px;
      background: #eab308;
      color: #0f172a;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      margin-bottom: 24px;
    }
    .scroll-activated-ribbon.is-fixed {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      border-radius: 0;
      z-index: 105;
      margin-bottom: 0;
    }

    .hero {
      height: 760px;
      background: #e2e8f0;
      border: 2px solid #cbd5e1;
      border-radius: 16px;
      padding: 40px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      margin-bottom: 32px;
    }
    .hero h1 { font-size: 42px; line-height: 1.1; }
    .hero p { font-size: 18px; color: #334155; max-width: 640px; }

    /* 5. Mid-page sticky secondary tab navigation (#0d9488) */
    nav.midpage-sticky-subnav {
      position: sticky;
      top: 108px;
      z-index: 60;
      height: 56px;
      background: #0d9488;
      color: #ffffff;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: space-around;
      font-weight: 700;
      margin-bottom: 32px;
    }

    .content-section {
      height: 440px;
      background: #ffffff;
      border: 2px solid #cbd5e1;
      border-radius: 14px;
      padding: 32px;
      margin-bottom: 28px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .content-section h2 { font-size: 28px; color: #0f172a; }
    .section-tag {
      display: inline-block;
      padding: 6px 12px;
      background: #e0e7ff;
      color: #3730a3;
      border-radius: 6px;
      font-weight: 700;
      font-size: 13px;
      align-self: flex-start;
    }

    /* 6. Two-column grid with a sticky sidebar */
    .split-grid {
      display: grid;
      grid-template-columns: 280px 1fr;
      gap: 24px;
      margin-bottom: 32px;
      align-items: start;
    }
    .sticky-sidebar {
      position: sticky;
      top: 120px;
      background: #1e293b;
      color: #ffffff;
      padding: 24px;
      border-radius: 12px;
      height: 220px;
    }
    .split-cards { display: flex; flex-direction: column; gap: 20px; }
    .split-card {
      height: 260px;
      background: #ffffff;
      border: 2px solid #cbd5e1;
      border-radius: 12px;
      padding: 24px;
    }

    /* 7. Bottom-right fixed chat launcher (#ef4444) */
    .chat-launcher {
      position: fixed;
      bottom: 24px;
      right: 24px;
      width: 52px;
      height: 52px;
      border-radius: 9999px;
      background: #ef4444;
      color: #ffffff;
      border: none;
      font-weight: 800;
      z-index: 130;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    /* 8. Responsive mobile bottom fixed tab bar (#7c3aed) */
    .mobile-bottom-nav {
      display: none;
    }

    /* 9. Footer with distinct #38bdf8 signature stripe */
    footer.site-footer {
      margin-top: 32px;
      background: #1e293b;
      color: #e2e8f0;
      border-top: 10px solid #38bdf8;
      padding: 56px 28px;
      text-align: center;
      font-size: 18px;
      font-weight: 700;
    }

    @media (max-width: 768px) {
      header.main-fixed-header nav { display: none; }
      .hero { height: 620px; padding: 24px; }
      .hero h1 { font-size: 28px; }
      .split-grid { grid-template-columns: 1fr; }
      .mobile-bottom-nav {
        display: flex;
        position: fixed;
        bottom: 0;
        left: 0;
        right: 0;
        height: 56px;
        background: #7c3aed;
        color: #ffffff;
        align-items: center;
        justify-content: space-around;
        font-weight: 700;
        z-index: 140;
      }
      footer.site-footer { padding-bottom: 96px; }
    }
  </style>
</head>
<body>
  <div class="fixed-bg"></div>
  <div class="announcement-bar" id="announcement">STICKY ANNOUNCEMENT BAR — SHOULD APPEAR ONCE AT TOP</div>
  <header class="main-fixed-header" id="main-header">
    <div class="brand">ACME STUDIO</div>
    <nav><span>Overview</span><span>Features</span><span>Pricing</span><span>Docs</span></nav>
  </header>
  <header class="sticky-clone" id="sticky-clone">SCROLL-TRIGGERED CLONE HEADER (MUST NEVER APPEAR)</header>
  <sticky-shadow-badge id="shadow-host"></sticky-shadow-badge>

  <main class="page-shell">
    <div class="scroll-activated-ribbon" id="promo-ribbon">IN-FLOW PROMO RIBBON (TURNS FIXED ON SCROLL)</div>
    <section class="hero">
      <div>
        <h1>Responsive Full-Page Capture Verification</h1>
        <p>Hero section below stacked sticky + fixed headers. All layout spacing, colors, and sections must remain intact with zero duplicated navigation bars.</p>
      </div>
      <div class="section-tag">HERO END</div>
    </section>

    <nav class="midpage-sticky-subnav" id="midpage-subnav">
      <span>Section Nav A</span><span>Section Nav B</span><span>Section Nav C</span>
    </nav>

    <section class="content-section"><h2>Section 01 — Architecture</h2><span class="section-tag">SECTION 01</span></section>
    <section class="content-section"><h2>Section 02 — Design System</h2><span class="section-tag">SECTION 02</span></section>

    <div class="split-grid">
      <aside class="sticky-sidebar" id="sticky-sidebar">Sticky Sidebar Summary (Natural Flow Only)</aside>
      <div class="split-cards">
        <div class="split-card"><h3>Grid Card A</h3><p>Card A body content inside two-column layout.</p></div>
        <div class="split-card"><h3>Grid Card B</h3><p>Card B body content inside two-column layout.</p></div>
        <div class="split-card"><h3>Grid Card C</h3><p>Card C body content inside two-column layout.</p></div>
      </div>
    </div>

    <section class="content-section"><h2>Section 03 — Integrations</h2><span class="section-tag">SECTION 03</span></section>
    <section class="content-section"><h2>Section 04 — Performance</h2><span class="section-tag">SECTION 04</span></section>
    <section class="content-section"><h2>Section 05 — Security</h2><span class="section-tag">SECTION 05</span></section>
    <section class="content-section"><h2>Section 06 — Testimonials</h2><span class="section-tag">SECTION 06</span></section>
  </main>

  <button class="chat-launcher" id="chat-btn" type="button">Chat</button>
  <nav class="mobile-bottom-nav" id="mobile-nav"><span>Home</span><span>Explore</span><span>Menu</span></nav>
  <footer class="site-footer" id="site-footer">COMPLETE DOCUMENT FOOTER — END OF PAGE</footer>

  <script>
    // Open Shadow DOM with a fixed badge near the top
    class StickyShadowBadge extends HTMLElement {
      constructor() {
        super();
        const shadow = this.attachShadow({ mode: 'open' });
        shadow.innerHTML =
          '<style>.shadow-badge { position: fixed; top: 44px; right: 18px; z-index: 160; background: #22c55e; color: #052e16; font-weight: 800; font-size: 12px; padding: 6px 10px; border-radius: 6px; }</style>' +
          '<div class="shadow-badge" id="shadow-fixed-pill">LIVE</div>';
      }
    }
    customElements.define('sticky-shadow-badge', StickyShadowBadge);

    // Scroll listener activating BOTH a hidden fixed clone AND an in-flow->fixed ribbon
    window.addEventListener('scroll', () => {
      const y = window.scrollY;
      const clone = document.getElementById('sticky-clone');
      const ribbon = document.getElementById('promo-ribbon');
      if (y > 300) {
        clone.classList.add('visible');
        ribbon.classList.add('is-fixed');
      } else {
        clone.classList.remove('visible');
        ribbon.classList.remove('is-fixed');
      }
    });
  </script>
</body>
</html>`;

const SHORT_SINGLE_PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Short Single-Image Sticky Test</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, sans-serif; padding-top: 72px; background: #f8fafc; }
    header.fixed-top {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      height: 72px;
      background: #0f172a;
      border-bottom: 6px solid #f97316;
      color: #fff;
      display: flex;
      align-items: center;
      padding: 0 24px;
      font-weight: 800;
      z-index: 100;
    }
    .sec { height: 700px; margin: 24px; background: #fff; border: 2px solid #cbd5e1; border-radius: 12px; padding: 24px; }
    nav.sticky-mid { position: sticky; top: 72px; height: 48px; margin: 0 24px; background: #0d9488; color: #fff; display: flex; align-items: center; padding: 0 20px; font-weight: 700; }
    footer { background: #1e293b; border-top: 10px solid #38bdf8; color: #fff; padding: 40px; text-align: center; }
  </style>
</head>
<body>
  <header class="fixed-top">SINGLE-IMAGE FIXED HEADER</header>
  <div class="sec">Top Section</div>
  <nav class="sticky-mid">Mid Sticky Bar</nav>
  <div class="sec">Middle Section</div>
  <div class="sec">Bottom Section</div>
  <footer>SHORT PAGE FOOTER</footer>
</body>
</html>`;

interface ColorBand {
  startY: number;
  endY: number;
  height: number;
}

/**
 * Scans a stitched sequence of PNG buffers (representing a full page top-to-bottom)
 * and returns contiguous vertical Y-bands (in global CSS pixels) where at least `minWidthRatio`
 * of pixels on a scanline match `targetRgb` within `tolerance`.
 */
function findHorizontalColorBands(
  segmentDataUrls: string[],
  targetRgb: [number, number, number],
  dpr: number,
  minWidthRatio = 0.5,
  tolerance = 14
): ColorBand[] {
  const [tr, tg, tb] = targetRgb;
  const matchingCssRows: number[] = [];
  let globalPhysY = 0;

  for (const dataUrl of segmentDataUrls) {
    const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    const decoded = decodePngToRgba(Buffer.from(b64, 'base64'));
    const { width, height, rgba } = decoded;
    const sampleStep = Math.max(1, Math.floor(width / 160));

    for (let y = 0; y < height; y++) {
      let sampled = 0;
      let matched = 0;
      const rowOffset = y * width * 4;
      for (let x = 0; x < width; x += sampleStep) {
        const idx = rowOffset + x * 4;
        sampled += 1;
        if (
          Math.abs(rgba[idx] - tr) <= tolerance &&
          Math.abs(rgba[idx + 1] - tg) <= tolerance &&
          Math.abs(rgba[idx + 2] - tb) <= tolerance
        ) {
          matched += 1;
        }
      }
      if (sampled > 0 && matched / sampled >= minWidthRatio) {
        matchingCssRows.push((globalPhysY + y) / dpr);
      }
    }
    globalPhysY += height;
  }

  if (matchingCssRows.length === 0) return [];
  const bands: ColorBand[] = [];
  let start = matchingCssRows[0];
  let prev = matchingCssRows[0];
  for (let i = 1; i < matchingCssRows.length; i++) {
    const cur = matchingCssRows[i];
    if (cur - prev > 12) {
      bands.push({ startY: Math.round(start), endY: Math.round(prev), height: Math.round(prev - start + 1) });
      start = cur;
    }
    prev = cur;
  }
  bands.push({ startY: Math.round(start), endY: Math.round(prev), height: Math.round(prev - start + 1) });
  return bands;
}

test('End-to-end full-page screenshot engine eliminates repeated sticky/fixed headers across desktop, tablet, mobile, and restores styles', async () => {
  const executablePath = discoverChromiumExecutable();
  assert.ok(executablePath, 'Headless Chromium must be available in test environment');

  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (req.url === '/short') {
      res.end(SHORT_SINGLE_PAGE_HTML);
      return;
    }
    res.end(TORTURE_HTML);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const outDir = path.resolve(process.cwd(), '.playwright-cli');
  fs.mkdirSync(outDir, { recursive: true });

  let browser: Browser | null = null;
  try {
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });

    // -----------------------------------------------------------------------
    // 1. DESKTOP (1440x900) — Multi-segment Auto-Split Full Page
    // -----------------------------------------------------------------------
    const desktopRes = await captureSingleViewport(
      browser,
      `${baseUrl}/`,
      'laptop',
      { width: 1440, height: 900 },
      100,
      'fullPageAutoSplit',
      24000,
      3200,
      undefined,
      { allowLocalhostForTest: true, deviceScaleFactor: 1 }
    );
    assert.ok(desktopRes.segments.length >= 2, `Expected multi-segment desktop capture, got ${desktopRes.segments.length}`);
    for (const seg of desktopRes.segments) {
      fs.writeFileSync(
        path.join(outDir, `sticky-verify-desktop-part${seg.partNumber}.png`),
        Buffer.from(seg.dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64')
      );
    }

    const desktopUrls = desktopRes.segments.map((s) => s.dataUrl);
    // Sticky announcement bar (#4f46e5) -> ONCE at top
    const desktopAnnouncement = findHorizontalColorBands(desktopUrls, [79, 70, 229], 1, 0.7);
    assert.equal(desktopAnnouncement.length, 1, `Desktop announcement bar must appear exactly once, found: ${JSON.stringify(desktopAnnouncement)}`);
    assert.ok(desktopAnnouncement[0].startY <= 5, `Desktop announcement bar should be at top, got ${desktopAnnouncement[0].startY}`);

    // Fixed navbar orange stripe (#f97316) -> ONCE at top (~y=102..108), ZERO below
    const desktopFixedHeader = findHorizontalColorBands(desktopUrls, [249, 115, 22], 1, 0.7);
    assert.equal(desktopFixedHeader.length, 1, `Desktop fixed header must appear exactly once, found: ${JSON.stringify(desktopFixedHeader)}`);
    assert.ok(desktopFixedHeader[0].startY >= 90 && desktopFixedHeader[0].endY <= 120, `Desktop fixed header should stay at y~102..108, got ${JSON.stringify(desktopFixedHeader[0])}`);

    // JS scroll-activated hidden clone (#db2777) -> ZERO times anywhere!
    const desktopClone = findHorizontalColorBands(desktopUrls, [219, 39, 119], 1, 0.5);
    assert.equal(desktopClone.length, 0, `Desktop scroll-activated sticky clone must never appear, found: ${JSON.stringify(desktopClone)}`);

    // JS scroll-activated in-flow promo ribbon (#eab308) -> ONCE near top (~y=120..210), ZERO repeats!
    const desktopRibbon = findHorizontalColorBands(desktopUrls, [234, 179, 8], 1, 0.5);
    assert.equal(desktopRibbon.length, 1, `Desktop scroll-activated in-flow ribbon must appear exactly once, found: ${JSON.stringify(desktopRibbon)}`);
    assert.ok(desktopRibbon[0].startY >= 100 && desktopRibbon[0].endY <= 230, `Desktop ribbon should remain at natural top position, got ${JSON.stringify(desktopRibbon[0])}`);

    // Mid-page sticky subnav (#0d9488) -> ONCE in mid-page (NOT erased and NOT repeated!)
    const desktopSubnav = findHorizontalColorBands(desktopUrls, [13, 148, 136], 1, 0.5);
    assert.equal(desktopSubnav.length, 1, `Desktop mid-page sticky subnav must appear exactly once, found: ${JSON.stringify(desktopSubnav)}`);
    assert.ok(desktopSubnav[0].startY >= 700 && desktopSubnav[0].startY <= 1300, `Desktop mid-page subnav should stay at natural mid-page Y, got ${JSON.stringify(desktopSubnav[0])}`);

    // Footer (#38bdf8 top stripe) -> ONCE at bottom of final segment!
    const desktopFooter = findHorizontalColorBands(desktopUrls, [56, 189, 248], 1, 0.7);
    assert.equal(desktopFooter.length, 1, `Desktop footer must appear at end of full page, found: ${JSON.stringify(desktopFooter)}`);
    assert.ok(desktopFooter[0].startY >= desktopRes.height - 250, `Desktop footer should be at bottom of document, got ${JSON.stringify(desktopFooter[0])} vs height ${desktopRes.height}`);

    // -----------------------------------------------------------------------
    // 2. DESKTOP SHORT PAGE — Single-image (`fullPage: true`) fast path
    // -----------------------------------------------------------------------
    const shortRes = await captureSingleViewport(
      browser,
      `${baseUrl}/short`,
      'laptop',
      { width: 1440, height: 900 },
      100,
      'fullPageSingle',
      24000,
      4000,
      undefined,
      { allowLocalhostForTest: true, deviceScaleFactor: 1 }
    );
    assert.equal(shortRes.segments.length, 1);
    const shortFixed = findHorizontalColorBands([shortRes.dataUrl], [249, 115, 22], 1, 0.7);
    assert.equal(shortFixed.length, 1, `Short single-page fixed header must appear once, found: ${JSON.stringify(shortFixed)}`);
    assert.ok(shortFixed[0].startY >= 58 && shortFixed[0].endY <= 80);
    const shortMidSticky = findHorizontalColorBands([shortRes.dataUrl], [13, 148, 136], 1, 0.5);
    assert.equal(shortMidSticky.length, 1, `Short single-page mid sticky bar must appear once, found: ${JSON.stringify(shortMidSticky)}`);

    // -----------------------------------------------------------------------
    // 3. TABLET (768x1024) — Multi-segment Auto-Split Full Page
    // -----------------------------------------------------------------------
    const tabletRes = await captureSingleViewport(
      browser,
      `${baseUrl}/`,
      'tablet',
      { width: 768, height: 1024 },
      100,
      'fullPageAutoSplit',
      24000,
      3600,
      undefined,
      { allowLocalhostForTest: true, deviceScaleFactor: 1 }
    );
    assert.ok(tabletRes.segments.length >= 2, `Expected multi-segment tablet capture, got ${tabletRes.segments.length}`);
    for (const seg of tabletRes.segments) {
      fs.writeFileSync(
        path.join(outDir, `sticky-verify-tablet-part${seg.partNumber}.png`),
        Buffer.from(seg.dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64')
      );
    }
    const tabletUrls = tabletRes.segments.map((s) => s.dataUrl);
    assert.equal(findHorizontalColorBands(tabletUrls, [249, 115, 22], 1, 0.7).length, 1, 'Tablet fixed header must appear exactly once');
    assert.equal(findHorizontalColorBands(tabletUrls, [219, 39, 119], 1, 0.5).length, 0, 'Tablet sticky clone must never appear');
    assert.equal(findHorizontalColorBands(tabletUrls, [13, 148, 136], 1, 0.5).length, 1, 'Tablet mid-page sticky subnav must appear once');
    // Mobile/tablet bottom fixed bar (#7c3aed) must NEVER repeat across tiles (at most once)
    const tabletBottomBar = findHorizontalColorBands(tabletUrls, [124, 58, 237], 1, 0.7);
    assert.ok(tabletBottomBar.length <= 1, `Tablet bottom fixed bar must not repeat across tiles, found: ${JSON.stringify(tabletBottomBar)}`);

    // -----------------------------------------------------------------------
    // 4. MOBILE / SMARTPHONE (390x844, DPR=2) — Multi-segment Full Page
    // -----------------------------------------------------------------------
    const mobileRes = await captureSingleViewport(
      browser,
      `${baseUrl}/`,
      'smartphone',
      { width: 390, height: 844 },
      100,
      'fullPageAutoSplit',
      24000,
      3600,
      undefined,
      { allowLocalhostForTest: true, deviceScaleFactor: 2 }
    );
    assert.ok(mobileRes.segments.length >= 3, `Expected multi-segment mobile capture, got ${mobileRes.segments.length}`);
    for (const seg of mobileRes.segments) {
      fs.writeFileSync(
        path.join(outDir, `sticky-verify-mobile-part${seg.partNumber}.png`),
        Buffer.from(seg.dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64')
      );
    }
    const mobileUrls = mobileRes.segments.map((s) => s.dataUrl);
    assert.equal(findHorizontalColorBands(mobileUrls, [79, 70, 229], 2, 0.7).length, 1, 'Mobile sticky announcement bar must appear once');
    assert.equal(findHorizontalColorBands(mobileUrls, [249, 115, 22], 2, 0.7).length, 1, 'Mobile fixed header must appear once');
    assert.equal(findHorizontalColorBands(mobileUrls, [219, 39, 119], 2, 0.5).length, 0, 'Mobile sticky clone must never appear');
    assert.equal(findHorizontalColorBands(mobileUrls, [13, 148, 136], 2, 0.5).length, 1, 'Mobile mid-page sticky subnav must appear once');
    const mobileBottomBar = findHorizontalColorBands(mobileUrls, [124, 58, 237], 2, 0.7);
    assert.equal(mobileBottomBar.length, 1, `Mobile bottom fixed bar must appear exactly once at document bottom, found: ${JSON.stringify(mobileBottomBar)}`);
    assert.ok(
      mobileBottomBar[0].startY >= Math.round(mobileRes.height / 2) - 120,
      `Mobile bottom bar should be anchored at bottom of document, got ${JSON.stringify(mobileBottomBar[0])} vs cssHeight ${Math.round(mobileRes.height / 2)}`
    );
    assert.equal(findHorizontalColorBands(mobileUrls, [56, 189, 248], 2, 0.7).length, 1, 'Mobile footer must appear at end of full page');

    // -----------------------------------------------------------------------
    // 5. DOM STYLE RESTORATION VERIFICATION (Zero permanent website mutation)
    // -----------------------------------------------------------------------
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });

    const beforeState = await page.evaluate(() => {
      const ids = ['announcement', 'main-header', 'sticky-clone', 'promo-ribbon', 'midpage-subnav', 'sticky-sidebar', 'chat-btn'];
      return ids.map((id) => {
        const el = document.getElementById(id)!;
        const cs = window.getComputedStyle(el);
        return {
          id,
          position: cs.position,
          visibility: cs.visibility,
          inlineCss: el.style.cssText,
        };
      });
    });

    const stats = await neutralizeStickyAndFixedForCapture(page, { width: 1440, height: 900 });
    assert.ok(stats.stickyNeutralized >= 3, `Expected >= 3 sticky elements neutralized, got ${stats.stickyNeutralized}`);
    assert.ok(stats.fixedAnchored >= 1, `Expected >= 1 fixed header anchored, got ${stats.fixedAnchored}`);

    // Simulate scrolling through tiles and activating JS scroll handlers
    await guardScrolledTileStickyElements(page, { width: 1440, height: 900 }, 0);
    await guardScrolledTileStickyElements(page, { width: 1440, height: 900 }, 900);
    await guardScrolledTileStickyElements(page, { width: 1440, height: 900 }, 1800);

    await restoreStickyAndFixedAfterCapture(page);

    const afterState = await page.evaluate(() => {
      const ids = ['announcement', 'main-header', 'sticky-clone', 'promo-ribbon', 'midpage-subnav', 'sticky-sidebar', 'chat-btn'];
      return {
        elements: ids.map((id) => {
          const el = document.getElementById(id)!;
          const cs = window.getComputedStyle(el);
          return {
            id,
            position: cs.position,
            visibility: cs.visibility,
            inlineCss: el.style.cssText,
          };
        }),
        hasHelperStyle: Boolean(document.getElementById('__mockup-capture-helper-style__')),
        hasWindowState: Boolean((window as unknown as { __mockupCaptureStickyState?: unknown }).__mockupCaptureStickyState),
        scrollY: Math.round(window.scrollY),
      };
    });

    assert.equal(afterState.hasHelperStyle, false, 'Temporary capture style tag must be removed');
    assert.equal(afterState.hasWindowState, false, 'Temporary window capture state must be deleted');
    assert.equal(afterState.scrollY, 0, 'Page must be restored to scrollY = 0');
    assert.deepEqual(afterState.elements, beforeState, 'All modified inline & computed styles must match exact pre-capture state');

    await ctx.close();
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    server.close();
  }
});
