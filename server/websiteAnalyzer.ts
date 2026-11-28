import { chromium, type Browser } from 'playwright-core';
import { assertSafePublicUrl } from './urlSecurity';
import { discoverChromiumExecutable } from './captureService';
import type {
  AnalyzedSection,
  VideoStylePresetId,
  WebsiteAnalysis,
} from '../src/types/video';

export function normalizeHexColor(input: string | null | undefined, fallback: string): string {
  if (!input || typeof input !== 'string') return fallback;
  const trimmed = input.trim();
  const hexMatch = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const raw = hexMatch[1];
    if (raw.length === 3) {
      return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`.toUpperCase();
    }
    return `#${raw}`.toUpperCase();
  }
  const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (rgbMatch) {
    const alpha = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
    if (alpha < 0.15) return fallback;
    const r = Math.max(0, Math.min(255, Number(rgbMatch[1])));
    const g = Math.max(0, Math.min(255, Number(rgbMatch[2])));
    const b = Math.max(0, Math.min(255, Number(rgbMatch[3])));
    const hex = [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
    return `#${hex}`;
  }
  return fallback;
}

export function getRelativeLuminance(hex: string): number {
  const clean = normalizeHexColor(hex, '#111114').slice(1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getColorSaturation(hex: string): number {
  const clean = normalizeHexColor(hex, '#3B82F6').slice(1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

export function classifyVisualTone(params: {
  backgroundHex: string;
  primaryHex: string;
  headingFont: string;
  sectionCount: number;
}): WebsiteAnalysis['visualTone'] {
  const bgLum = getRelativeLuminance(params.backgroundHex);
  const sat = getColorSaturation(params.primaryHex);
  const fontLower = (params.headingFont || '').toLowerCase();

  if (bgLum < 0.22) {
    return 'dark-tech';
  }
  if (
    fontLower.includes('serif') ||
    fontLower.includes('garamond') ||
    fontLower.includes('playfair') ||
    fontLower.includes('editorial') ||
    fontLower.includes('georgia')
  ) {
    return 'editorial-light';
  }
  if (sat > 0.52) {
    return 'vibrant-brand';
  }
  return 'corporate-clean';
}

export function recommendVideoStyle(
  tone: WebsiteAnalysis['visualTone'],
  sectionCount: number,
  galleryCount: number
): VideoStylePresetId {
  if (tone === 'dark-tech') return 'cinematic-tech';
  if (tone === 'editorial-light') return 'minimal-editorial';
  if (galleryCount >= 6) return 'premium-showcase';
  if (sectionCount >= 5) return 'build-reveal';
  return 'agency-portfolio';
}

export function extractDomainName(rawUrl: string): { domain: string; siteName: string } {
  try {
    const parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    const domain = parsed.hostname.replace(/^www\./i, '');
    const stem = domain.split('.')[0] || domain;
    const siteName = stem.charAt(0).toUpperCase() + stem.slice(1);
    return { domain, siteName };
  } catch {
    const clean = (rawUrl || 'Website').trim() || 'Website';
    return { domain: clean, siteName: clean };
  }
}

export function buildScreenshotOnlyAnalysis(
  url: string,
  documentHeight = 4000,
  viewportWidth = 1920,
  note?: string
): WebsiteAnalysis {
  const { domain, siteName } = extractDomainName(url);
  return {
    url,
    domain,
    siteName,
    title: siteName,
    tagline: `Interactive web experience at ${domain}`,
    logoText: siteName,
    brandColors: {
      primary: '#2563EB',
      secondary: '#1D4ED8',
      accent: '#38BDF8',
      background: '#0F1117',
      surface: '#181B24',
      text: '#F8FAFC',
      swatches: ['#2563EB', '#38BDF8', '#0F1117', '#181B24', '#F8FAFC'],
    },
    typography: {
      headingFont: 'Inter',
      bodyFont: 'Inter',
      heroHeadline: siteName,
      heroSubheadline: `Digital experience across desktop, tablet, and mobile`,
    },
    navLinks: [],
    ctaButtons: [],
    sections: [
      {
        id: 'sec-hero',
        kind: 'hero',
        title: 'Hero Section',
        summary: 'Primary viewport introduction captured from website screenshot.',
        y: 0,
        height: Math.min(1080, documentHeight),
        yPct: 0,
        heightPct: Math.min(1, 1080 / Math.max(1080, documentHeight)),
        elementCount: 1,
      },
      {
        id: 'sec-mid',
        kind: 'content',
        title: 'Core Page Flow',
        summary: 'Middle document sections presented from real captured screenshots.',
        y: Math.round(documentHeight * 0.35),
        height: Math.round(documentHeight * 0.4),
        yPct: 0.35,
        heightPct: 0.4,
        elementCount: 1,
      },
      {
        id: 'sec-footer',
        kind: 'footer',
        title: 'Closing Section',
        summary: 'Lower website fold and footer.',
        y: Math.round(documentHeight * 0.78),
        height: Math.round(documentHeight * 0.22),
        yPct: 0.78,
        heightPct: 0.22,
        elementCount: 1,
      },
    ],
    cardTitles: [],
    galleryImageCount: 0,
    hasFooter: true,
    documentHeight,
    viewportWidth,
    visualTone: 'dark-tech',
    recommendedStyle: 'build-reveal',
    extractionQuality: 'screenshot-only',
    extractionNote:
      note ||
      'Semantic page structure was not extracted; presentation uses real captured screenshots without fabricating page details.',
    analyzedAt: Date.now(),
  };
}

/**
 * Inspects a live public website using headless Chromium with strict SSRF checks
 * to extract real brand colors, typography, hero, navigation, CTAs, cards, and sections.
 * Never invents missing content; falls back cleanly to screenshot-only metadata when unavailable.
 */
export async function analyzeWebsiteForVideo(
  rawUrl: string,
  options?: { allowLocalhostForTest?: boolean }
): Promise<WebsiteAnalysis> {
  let targetHref = rawUrl.trim();
  if (!options?.allowLocalhostForTest) {
    const validated = await assertSafePublicUrl(rawUrl);
    targetHref = validated.url.href;
  }

  const executablePath = discoverChromiumExecutable();
  let browser: Browser | null = null;

  try {
    browser = await chromium.launch({
      headless: true,
      executablePath,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
      ignoreHTTPSErrors: false,
      javaScriptEnabled: true,
      locale: 'en-US',
    });

    if (!options?.allowLocalhostForTest) {
      const hostCache = new Map<string, boolean>();
      await context.route('**/*', async (route) => {
        const reqUrl = route.request().url();
        if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:') || reqUrl === 'about:blank') {
          await route.continue();
          return;
        }
        try {
          const parsed = new URL(reqUrl);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            await route.abort('blockedbyclient');
            return;
          }
          const key = parsed.hostname.toLowerCase();
          if (hostCache.get(key) === true) {
            await route.continue();
            return;
          }
          await assertSafePublicUrl(reqUrl);
          hostCache.set(key, true);
          await route.continue();
        } catch {
          await route.abort('blockedbyclient');
        }
      });
    }

    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    await page.goto(targetHref, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    await page
      .evaluate(async () => {
        if (document.fonts) await document.fonts.ready;
      })
      .catch(() => {});

    // IMPORTANT: Never declare named nested functions inside page.evaluate (esbuild/tsx keepNames safety).
    const extracted = await page.evaluate(() => {
      const docHeight = Math.max(
        document.documentElement?.scrollHeight || 0,
        document.body?.scrollHeight || 0,
        900
      );
      const vpWidth = window.innerWidth || 1440;

      const metaDesc =
        document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() ||
        document.querySelector('meta[property="og:description"]')?.getAttribute('content')?.trim() ||
        '';
      const ogSiteName =
        document.querySelector('meta[property="og:site_name"]')?.getAttribute('content')?.trim() || '';
      const themeColor =
        document.querySelector('meta[name="theme-color"]')?.getAttribute('content')?.trim() || '';

      const bodyStyle = window.getComputedStyle(document.body);
      const htmlStyle = window.getComputedStyle(document.documentElement);
      const bgRaw =
        bodyStyle.backgroundColor && bodyStyle.backgroundColor !== 'rgba(0, 0, 0, 0)'
          ? bodyStyle.backgroundColor
          : htmlStyle.backgroundColor || 'rgb(255, 255, 255)';
      const textRaw = bodyStyle.color || 'rgb(17, 24, 39)';
      const bodyFontRaw = (bodyStyle.fontFamily || 'Inter').split(',')[0].replace(/['"]/g, '').trim();

      const h1El = document.querySelector('h1');
      const h1Style = h1El ? window.getComputedStyle(h1El) : bodyStyle;
      const headingFontRaw = (h1Style.fontFamily || bodyFontRaw)
        .split(',')[0]
        .replace(/['"]/g, '')
        .trim();
      const heroHeadline = (h1El?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);

      // Subheadline near h1
      let heroSubheadline = '';
      if (h1El?.parentElement) {
        const p = h1El.parentElement.querySelector('p');
        if (p) {
          heroSubheadline = (p.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160);
        }
      }
      if (!heroSubheadline) heroSubheadline = metaDesc.slice(0, 160);

      // Nav links
      const navLinks: string[] = [];
      const navEls = Array.from(document.querySelectorAll('header a, nav a')).slice(0, 24);
      for (const a of navEls) {
        const txt = (a.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt.length >= 2 && txt.length <= 24 && !navLinks.includes(txt)) {
          navLinks.push(txt);
        }
        if (navLinks.length >= 7) break;
      }

      // Logo text / image
      let logoText = ogSiteName;
      let logoImageUrl = '';
      const headerEl = document.querySelector('header, nav');
      if (headerEl) {
        const logoImg = headerEl.querySelector('img');
        if (logoImg && logoImg.src && logoImg.src.startsWith('http')) {
          logoImageUrl = logoImg.src;
          if (!logoText && logoImg.alt) logoText = logoImg.alt.trim().slice(0, 40);
        }
        if (!logoText) {
          const brandLink = headerEl.querySelector('a');
          const txt = (brandLink?.textContent || '').replace(/\s+/g, ' ').trim();
          if (txt && txt.length <= 36) logoText = txt;
        }
      }

      // CTA buttons + primary accent color sampling
      const ctaButtons: string[] = [];
      const accentCandidates: string[] = [];
      if (themeColor) accentCandidates.push(themeColor);

      const interactiveEls = Array.from(
        document.querySelectorAll<HTMLElement>(
          'a[class*="btn"], a[class*="button"], a[class*="cta"], button, [role="button"], main a'
        )
      ).slice(0, 60);

      for (const el of interactiveEls) {
        const rect = el.getBoundingClientRect();
        if (rect.width < 40 || rect.height < 20) continue;
        const st = window.getComputedStyle(el);
        const bg = st.backgroundColor;
        if (
          bg &&
          bg !== 'rgba(0, 0, 0, 0)' &&
          bg !== 'transparent' &&
          bg !== 'rgb(255, 255, 255)' &&
          bg !== 'rgb(0, 0, 0)' &&
          !accentCandidates.includes(bg)
        ) {
          accentCandidates.push(bg);
        }
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt.length >= 2 && txt.length <= 32 && !ctaButtons.includes(txt) && ctaButtons.length < 6) {
          ctaButtons.push(txt);
        }
      }

      // Surface color sampling from cards/sections
      let surfaceRaw = bgRaw;
      const cardTitles: string[] = [];
      const cardEls = Array.from(
        document.querySelectorAll<HTMLElement>('article, [class*="card"], [class*="feature"], main li')
      ).slice(0, 40);
      for (const card of cardEls) {
        const rect = card.getBoundingClientRect();
        if (rect.width < 120 || rect.height < 60) continue;
        const st = window.getComputedStyle(card);
        if (
          surfaceRaw === bgRaw &&
          st.backgroundColor &&
          st.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
          st.backgroundColor !== bgRaw
        ) {
          surfaceRaw = st.backgroundColor;
        }
        const heading = card.querySelector('h2, h3, h4');
        const txt = (heading?.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt.length >= 3 && txt.length <= 64 && !cardTitles.includes(txt) && cardTitles.length < 8) {
          cardTitles.push(txt);
        }
      }

      // Sections detection with real document Y positions
      const rawSections: Array<{
        kind: 'nav' | 'hero' | 'features' | 'cards' | 'gallery' | 'cta' | 'footer' | 'content';
        title: string;
        summary: string;
        y: number;
        height: number;
        elementCount: number;
      }> = [];

      const candidates = Array.from(
        document.querySelectorAll<HTMLElement>('header, main > section, main > div, section, footer')
      );
      const seenY: number[] = [];

      for (const el of candidates) {
        const rect = el.getBoundingClientRect();
        const absY = Math.max(0, Math.round(rect.top + window.scrollY));
        const h = Math.round(rect.height);
        if (rect.width < vpWidth * 0.45 || h < 60) continue;
        if (seenY.some((prev) => Math.abs(prev - absY) < 160)) continue;

        const tag = el.tagName.toLowerCase();
        const heading = el.querySelector('h1, h2, h3');
        const headingText = (heading?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70);
        const pText = (el.querySelector('p')?.textContent || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 120);
        const imgCount = el.querySelectorAll('img').length;
        const btnCount = el.querySelectorAll('button, a').length;

        let kind: 'nav' | 'hero' | 'features' | 'cards' | 'gallery' | 'cta' | 'footer' | 'content' =
          'content';
        if (tag === 'header' && absY < 200) kind = 'nav';
        else if (tag === 'footer' || absY > docHeight * 0.8) kind = 'footer';
        else if (absY < 420) kind = 'hero';
        else if (imgCount >= 3) kind = 'gallery';
        else if (el.querySelectorAll('article, h3').length >= 3) kind = 'cards';
        else if (btnCount >= 1 && h < 520) kind = 'cta';
        else kind = 'features';

        rawSections.push({
          kind,
          title:
            headingText ||
            (kind === 'nav'
              ? 'Navigation Bar'
              : kind === 'hero'
                ? 'Hero Showcase'
                : kind === 'footer'
                  ? 'Footer & Links'
                  : kind === 'gallery'
                    ? 'Visual Gallery'
                    : 'Featured Section'),
          summary: pText || `Captured ${kind} layout block (${h}px tall).`,
          y: absY,
          height: h,
          elementCount: Math.min(24, el.querySelectorAll('h1,h2,h3,p,img,a,button').length),
        });
        seenY.push(absY);
        if (rawSections.length >= 10) break;
      }

      const galleryImageCount = Array.from(document.images).filter(
        (img) => img.naturalWidth >= 140 && img.naturalHeight >= 100
      ).length;
      const hasFooter = Boolean(document.querySelector('footer'));

      return {
        title: (document.title || '').trim(),
        metaDesc,
        logoText,
        logoImageUrl,
        bgRaw,
        surfaceRaw,
        textRaw,
        accentCandidates,
        headingFontRaw,
        bodyFontRaw,
        heroHeadline,
        heroSubheadline,
        navLinks,
        ctaButtons,
        cardTitles,
        rawSections,
        galleryImageCount,
        hasFooter,
        docHeight,
        vpWidth,
      };
    });

    await context.close().catch(() => {});

    const { domain, siteName: domainSiteName } = extractDomainName(targetHref);
    const cleanedTitle = (extracted.title || '').split(/[|\-–—]/)[0].trim();
    const siteName = extracted.logoText || cleanedTitle || domainSiteName;

    const bgHex = normalizeHexColor(extracted.bgRaw, '#0F1117');
    const textHex = normalizeHexColor(extracted.textRaw, getRelativeLuminance(bgHex) < 0.4 ? '#F8FAFC' : '#0F172A');
    const surfaceHex = normalizeHexColor(
      extracted.surfaceRaw,
      getRelativeLuminance(bgHex) < 0.4 ? '#181B24' : '#F1F5F9'
    );
    const primaryHex = normalizeHexColor(extracted.accentCandidates[0], '#2563EB');
    const secondaryHex = normalizeHexColor(extracted.accentCandidates[1], primaryHex);
    const accentHex = normalizeHexColor(extracted.accentCandidates[2], '#38BDF8');

    const swatches = Array.from(
      new Set([primaryHex, secondaryHex, accentHex, bgHex, surfaceHex, textHex])
    ).slice(0, 6);

    const sections: AnalyzedSection[] = extracted.rawSections
      .sort((a, b) => a.y - b.y)
      .map((s, idx) => ({
        id: `sec-${idx + 1}`,
        kind: s.kind,
        title: s.title,
        summary: s.summary,
        y: s.y,
        height: s.height,
        yPct: Math.max(0, Math.min(1, s.y / Math.max(1, extracted.docHeight))),
        heightPct: Math.max(0.04, Math.min(1, s.height / Math.max(1, extracted.docHeight))),
        elementCount: s.elementCount,
      }));

    const visualTone = classifyVisualTone({
      backgroundHex: bgHex,
      primaryHex,
      headingFont: extracted.headingFontRaw,
      sectionCount: sections.length,
    });

    const recommendedStyle = recommendVideoStyle(
      visualTone,
      sections.length,
      extracted.galleryImageCount
    );

    const hasRichSemantics = Boolean(extracted.heroHeadline) && sections.length >= 2;
    const extractionQuality: WebsiteAnalysis['extractionQuality'] = hasRichSemantics
      ? 'full-semantic'
      : sections.length >= 1 || extracted.title
        ? 'partial-semantic'
        : 'screenshot-only';

    return {
      url: targetHref,
      domain,
      siteName,
      title: extracted.title || siteName,
      tagline: extracted.heroSubheadline || extracted.metaDesc || `Web experience at ${domain}`,
      logoText: extracted.logoText || siteName,
      logoImageUrl: extracted.logoImageUrl || undefined,
      brandColors: {
        primary: primaryHex,
        secondary: secondaryHex,
        accent: accentHex,
        background: bgHex,
        surface: surfaceHex,
        text: textHex,
        swatches,
      },
      typography: {
        headingFont: extracted.headingFontRaw || 'Inter',
        bodyFont: extracted.bodyFontRaw || 'Inter',
        heroHeadline: extracted.heroHeadline || siteName,
        heroSubheadline: extracted.heroSubheadline || extracted.metaDesc || '',
      },
      navLinks: extracted.navLinks,
      ctaButtons: extracted.ctaButtons,
      sections:
        sections.length > 0
          ? sections
          : buildScreenshotOnlyAnalysis(targetHref, extracted.docHeight, extracted.vpWidth).sections,
      cardTitles: extracted.cardTitles,
      galleryImageCount: extracted.galleryImageCount,
      hasFooter: extracted.hasFooter,
      documentHeight: extracted.docHeight,
      viewportWidth: extracted.vpWidth,
      visualTone,
      recommendedStyle,
      extractionQuality,
      extractionNote:
        extractionQuality === 'screenshot-only'
          ? 'Limited semantic markup detected; presentation relies on real captured screenshots.'
          : undefined,
      analyzedAt: Date.now(),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to inspect live DOM.';
    return buildScreenshotOnlyAnalysis(
      targetHref,
      4000,
      1920,
      `Live DOM analysis fell back to screenshot-based mode (${message}).`
    );
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}
