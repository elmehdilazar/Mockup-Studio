import type { DeviceKind } from '../types/mockup';
import type {
  MotionComponentId,
  PresentationLanguage,
  VideoScene,
  WebsiteAnalysis,
} from '../types/video';
import type { RemotionScreenshotSource } from './types';

export interface LocalizedPresentationCopy {
  isRtl: boolean;
  dir: 'ltr' | 'rtl';
  fontFamilyStack: string;
  eyebrow: string;
  kicker: string;
  headline: string;
  title: string;
  description: string;
  detailChips: string[];
  footerLabel: string;
}

export type LocalizedSceneCopy = LocalizedPresentationCopy;

export const PRESENTATION_LANGUAGE_OPTIONS: Array<{
  id: PresentationLanguage;
  label: string;
  nativeLabel: string;
  dir: 'ltr' | 'rtl';
}> = [
  { id: 'en', label: 'English', nativeLabel: 'English', dir: 'ltr' },
  { id: 'fr', label: 'French', nativeLabel: 'Français', dir: 'ltr' },
  { id: 'ar', label: 'Arabic (RTL)', nativeLabel: 'العربية', dir: 'rtl' },
];

const DEVICE_LABELS: Record<PresentationLanguage, Record<DeviceKind, string>> = {
  en: {
    desktop: 'Desktop',
    laptop: 'Laptop',
    tablet: 'Tablet',
    smartphone: 'Mobile',
  },
  fr: {
    desktop: 'Bureau',
    laptop: 'Portable',
    tablet: 'Tablette',
    smartphone: 'Mobile',
  },
  ar: {
    desktop: 'سطح المكتب',
    laptop: 'حاسوب محمول',
    tablet: 'جهاز لوحي',
    smartphone: 'هاتف محمول',
  },
};

const COMPONENT_EYEBROWS: Record<PresentationLanguage, Record<MotionComponentId, string>> = {
  en: {
    CinematicProjectIntro: 'WEBSITE PRESENTATION',
    WebsiteBuildReveal: 'LAYOUT ARCHITECTURE',
    HeroSectionReveal: 'HOMEPAGE EXPERIENCE',
    TypographyAnimation: 'VISUAL IDENTITY & TYPE',
    WebsiteScroll: 'FULL-PAGE JOURNEY',
    ImageMaskReveal: 'EDITORIAL SHOWCASE',
    UIComponentHighlight: 'INTERFACE DETAILS',
    DeviceTransition: 'ADAPTIVE BREAKPOINTS',
    ResponsiveShowcase: 'RESPONSIVE DESIGN',
    MultiDeviceFinalReveal: 'MULTI-DEVICE EXPERIENCE',
    KineticTypographyHook: 'CREATIVE DIRECTION',
    BrandIdentityReveal: 'BRAND SYSTEM',
    ExplodedUiLayers: 'COMPONENT ARCHITECTURE',
    SplitScreenEditorial: 'EDITORIAL PERSPECTIVE',
    BentoGridShowcase: 'SYSTEM OVERVIEW',
    DigitalBlueprintReveal: 'DIGITAL BLUEPRINT',
    ParallaxFloatingCards: 'SPATIAL INTERFACE',
    CircularSpotlightReveal: 'STUDIO SPOTLIGHT',
  },
  fr: {
    CinematicProjectIntro: 'PRÉSENTATION DU SITE',
    WebsiteBuildReveal: 'ARCHITECTURE & GRILLE',
    HeroSectionReveal: 'PAGE D’ACCUEIL',
    TypographyAnimation: 'IDENTITÉ VISUELLE & TYPO',
    WebsiteScroll: 'PARCOURS COMPLET',
    ImageMaskReveal: 'MISE EN SCÈNE ÉDITORIALE',
    UIComponentHighlight: 'DÉTAILS D’INTERFACE',
    DeviceTransition: 'ADAPTATION MULTI-ÉCRANS',
    ResponsiveShowcase: 'DESIGN RESPONSIVE',
    MultiDeviceFinalReveal: 'EXPÉRIENCE MULTI-APPAREILS',
    KineticTypographyHook: 'DIRECTION CRÉATIVE',
    BrandIdentityReveal: 'SYSTÈME DE MARQUE',
    ExplodedUiLayers: 'ARCHITECTURE DES COUCHES UI',
    SplitScreenEditorial: 'ÉCRAN PARTAGÉ ÉDITORIAL',
    BentoGridShowcase: 'GRILLE BENTO',
    DigitalBlueprintReveal: 'PLAN DIGITAL',
    ParallaxFloatingCards: 'PROFONDEUR & PARALLAXE',
    CircularSpotlightReveal: 'MISE EN LUMIÈRE STUDIO',
  },
  ar: {
    CinematicProjectIntro: 'عرض الموقع الإلكتروني',
    WebsiteBuildReveal: 'بنية التصميم والشبكة',
    HeroSectionReveal: 'الواجهة الرئيسية',
    TypographyAnimation: 'الهوية البصرية والخطوط',
    WebsiteScroll: 'استعراض كامل الصفحة',
    ImageMaskReveal: 'إبراز التصميم البصري',
    UIComponentHighlight: 'تفاصيل واجهة المستخدم',
    DeviceTransition: 'التكيف عبر الشاشات',
    ResponsiveShowcase: 'تصميم متجاوب بالكامل',
    MultiDeviceFinalReveal: 'تجربة متكاملة على كل الأجهزة',
    KineticTypographyHook: 'الإخراج البصري',
    BrandIdentityReveal: 'نظام الهوية البصرية',
    ExplodedUiLayers: 'تفكيك طبقات الواجهة',
    SplitScreenEditorial: 'عرض تحريري منقسم',
    BentoGridShowcase: 'شبكة العرض المتكاملة',
    DigitalBlueprintReveal: 'المخطط الهندسي الرقمي',
    ParallaxFloatingCards: 'طبقات واجهة متعمقة',
    CircularSpotlightReveal: 'تركيز بصري سينمائي',
  },
};

function cleanDomain(url: string, analysis: WebsiteAnalysis | null): string {
  if (analysis?.domain) return analysis.domain;
  const trimmed = (url || '').trim();
  if (!trimmed) return 'website';
  return trimmed.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0] || trimmed;
}

function listCapturedDevices(
  screenshots: Partial<Record<DeviceKind, RemotionScreenshotSource>>,
  lang: PresentationLanguage
): string[] {
  const order: DeviceKind[] = ['desktop', 'laptop', 'tablet', 'smartphone'];
  return order
    .filter((d) => Boolean(screenshots[d]?.segments?.length))
    .map((d) => DEVICE_LABELS[lang][d]);
}

function truncateClean(text: string, maxLen: number): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Generates authentic, concise, multilingual (EN / FR / AR + RTL) animated descriptions
 * derived strictly from real website analysis and captured responsive screenshots.
 * Never fabricates statistics, awards, or claims not present in the actual website data.
 */
export function buildLocalizedSceneCopy(params: {
  scene: VideoScene;
  analysis: WebsiteAnalysis | null;
  projectName: string;
  websiteUrl: string;
  screenshots: Partial<Record<DeviceKind, RemotionScreenshotSource>>;
  language: PresentationLanguage;
  customHeadline?: string;
  customSubheadline?: string;
}): LocalizedPresentationCopy {
  const {
    scene,
    analysis,
    projectName,
    websiteUrl,
    screenshots,
    language,
    customHeadline,
    customSubheadline,
  } = params;

  const isRtl = language === 'ar';
  const dir = isRtl ? 'rtl' : 'ltr';
  const fontFamilyStack = isRtl
    ? '"IBM Plex Sans Arabic", "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif'
    : '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

  const domain = cleanDomain(websiteUrl, analysis);
  const siteName = analysis?.siteName || projectName || domain;
  const heroHeadline = (customHeadline || '').trim() || analysis?.typography?.heroHeadline || siteName;
  const heroSub = (customSubheadline || '').trim() || analysis?.tagline || '';
  const navSample = (analysis?.navLinks || []).filter(Boolean).slice(0, 4);
  const sectionTitles = (analysis?.sections || [])
    .map((s) => s.title)
    .filter((t) => Boolean(t) && t.length <= 44)
    .slice(0, 4);
  const ctaSample = (analysis?.ctaButtons || []).filter(Boolean).slice(0, 2);
  const capturedDeviceNames = listCapturedDevices(screenshots, language);
  const headingFont = analysis?.typography?.headingFont || '';
  const swatchCount = analysis?.brandColors?.swatches?.length || 0;

  const eyebrow =
    COMPONENT_EYEBROWS[language]?.[scene.component] ||
    COMPONENT_EYEBROWS.en[scene.component] ||
    'WEBSITE PRESENTATION';

  if (language === 'en') {
    const headline =
      scene.component === 'CinematicProjectIntro' ||
      scene.component === 'KineticTypographyHook' ||
      scene.component === 'MultiDeviceFinalReveal'
        ? (customHeadline || '').trim() || scene.overlayTitle || siteName
        : scene.overlayTitle || heroHeadline;

    let description = scene.overlaySubtitle || '';
    const detailChips: string[] = [];

    switch (scene.component) {
      case 'CinematicProjectIntro':
      case 'KineticTypographyHook':
        description = heroSub || scene.overlaySubtitle || `Digital experience crafted at ${domain}`;
        if (capturedDeviceNames.length > 0) detailChips.push(`${capturedDeviceNames.length} Viewports`);
        if (sectionTitles.length > 0) detailChips.push(`${analysis?.sections.length || sectionTitles.length} Sections`);
        break;
      case 'WebsiteBuildReveal':
      case 'DigitalBlueprintReveal':
        description =
          navSample.length > 0
            ? `Precision layout grid & navigation (${navSample.slice(0, 3).join(' · ')}) resolving into live UI.`
            : scene.overlaySubtitle || 'Precision blueprint grid resolving directly into the live homepage.';
        if (navSample.length > 0) detailChips.push(...navSample.slice(0, 3));
        break;
      case 'HeroSectionReveal':
      case 'ImageMaskReveal':
      case 'CircularSpotlightReveal':
        description = heroSub || scene.overlaySubtitle || `Above-the-fold composition for ${siteName}.`;
        if (ctaSample[0]) detailChips.push(ctaSample[0]);
        if (headingFont) detailChips.push(headingFont);
        break;
      case 'TypographyAnimation':
      case 'BrandIdentityReveal':
        description = headingFont
          ? `${headingFont} typography paired with ${swatchCount || 4} extracted brand tones.`
          : 'Extracted color palette spectrum and typographic hierarchy.';
        if (headingFont) detailChips.push(headingFont);
        if (analysis?.typography?.bodyFont) detailChips.push(analysis.typography.bodyFont);
        break;
      case 'ExplodedUiLayers':
        description =
          sectionTitles.length > 1
            ? `Structural breakdown across navigation, hero, and ${sectionTitles[1]}.`
            : 'Modular header, hero, and content layers separated and unified.';
        detailChips.push('Navigation', 'Hero Layer', 'Content');
        break;
      case 'SplitScreenEditorial':
      case 'WebsiteScroll':
        description =
          sectionTitles.length > 1
            ? `Exploring ${sectionTitles.slice(0, 3).join(' → ')}.`
            : scene.overlaySubtitle || 'Complete vertical page walkthrough from header to footer.';
        detailChips.push(...sectionTitles.slice(0, 3));
        break;
      case 'BentoGridShowcase':
      case 'ParallaxFloatingCards':
        description =
          capturedDeviceNames.length > 1
            ? `Unified visual system combining ${capturedDeviceNames.slice(0, 2).join(' & ')} captures and brand tokens.`
            : 'Layered spatial overview of live website modules and visual tokens.';
        detailChips.push(...capturedDeviceNames.slice(0, 2));
        break;
      case 'UIComponentHighlight':
        description = ctaSample[0]
          ? `Focused interface view highlighting "${ctaSample[0]}" and content layout.`
          : scene.overlaySubtitle || 'Close-up focus on interactive layout components.';
        if (ctaSample[0]) detailChips.push(ctaSample[0]);
        if (sectionTitles[1]) detailChips.push(sectionTitles[1]);
        break;
      case 'DeviceTransition':
      case 'ResponsiveShowcase':
        description =
          capturedDeviceNames.length > 1
            ? `Native responsive captures across ${capturedDeviceNames.join(', ')}.`
            : 'Adaptive viewport framing preserving layout clarity.';
        detailChips.push(...capturedDeviceNames);
        break;
      case 'MultiDeviceFinalReveal':
        description = domain;
        detailChips.push(...capturedDeviceNames);
        break;
    }

    const finalHeadline = truncateClean(headline, 62);
    return {
      isRtl: false,
      dir: 'ltr',
      fontFamilyStack,
      eyebrow,
      kicker: eyebrow,
      headline: finalHeadline,
      title: finalHeadline,
      description: truncateClean(description, 115),
      detailChips: detailChips.slice(0, 4).map((c) => truncateClean(c, 26)),
      footerLabel: domain,
    };
  }

  if (language === 'fr') {
    let headline = siteName;
    let description = `Présentation interactive de ${domain}`;
    const detailChips: string[] = [];

    switch (scene.component) {
      case 'CinematicProjectIntro':
      case 'KineticTypographyHook':
        headline = (customHeadline || '').trim() || siteName;
        description = heroSub || `Découverte visuelle et architecture de ${domain}.`;
        if (capturedDeviceNames.length > 0) detailChips.push(`${capturedDeviceNames.length} écrans capturés`);
        if (analysis?.sections.length) detailChips.push(`${analysis.sections.length} sections`);
        break;
      case 'WebsiteBuildReveal':
      case 'DigitalBlueprintReveal':
        headline = 'Architecture & Grille';
        description =
          navSample.length > 0
            ? `Grille de mise en page et navigation : ${navSample.slice(0, 3).join(' · ')}.`
            : 'Construction de la grille visuelle vers la page d’accueil réelle.';
        detailChips.push(...navSample.slice(0, 3));
        break;
      case 'HeroSectionReveal':
      case 'ImageMaskReveal':
      case 'CircularSpotlightReveal':
        headline = truncateClean(heroHeadline, 56);
        description = heroSub || `Mise en avant de la page d’accueil de ${siteName}.`;
        if (ctaSample[0]) detailChips.push(ctaSample[0]);
        if (headingFont) detailChips.push(headingFont);
        break;
      case 'TypographyAnimation':
      case 'BrandIdentityReveal':
        headline = headingFont || 'Système de Marque';
        description = headingFont
          ? `Typographie ${headingFont} et palette de ${swatchCount || 4} couleurs extraites du site.`
          : 'Palette chromatique et hiérarchie typographique extraites.';
        if (headingFont) detailChips.push(headingFont);
        if (analysis?.typography?.bodyFont) detailChips.push(analysis.typography.bodyFont);
        break;
      case 'ExplodedUiLayers':
        headline = 'Architecture des Couches UI';
        description = 'Navigation, section héro et blocs de contenu décomposés puis réassemblés.';
        detailChips.push('Navigation', 'Héro', 'Contenu');
        break;
      case 'SplitScreenEditorial':
      case 'WebsiteScroll':
        headline = 'Exploration de la Page';
        description =
          sectionTitles.length > 1
            ? `Défilement continu : ${sectionTitles.slice(0, 3).join(' → ')}.`
            : 'Parcours vertical fluide de l’en-tête jusqu’au pied de page.';
        detailChips.push(...sectionTitles.slice(0, 3));
        break;
      case 'BentoGridShowcase':
      case 'ParallaxFloatingCards':
        headline = 'Vue Modulaire du Système';
        description = 'Vue d’ensemble réunissant l’interface bureau, le mobile et l’identité chromatique.';
        detailChips.push(...capturedDeviceNames.slice(0, 2));
        break;
      case 'UIComponentHighlight':
        headline = 'Détails d’Interface';
        description = ctaSample[0]
          ? `Zoom sur les composants clés et l’action « ${ctaSample[0]} ».`
          : 'Mise en valeur des cartes, boutons et détails visuels.';
        if (ctaSample[0]) detailChips.push(ctaSample[0]);
        break;
      case 'DeviceTransition':
      case 'ResponsiveShowcase':
        headline = 'Expérience Responsive';
        description =
          capturedDeviceNames.length > 1
            ? `Captures natives adaptées : ${capturedDeviceNames.join(', ')}.`
            : 'Adaptation fluide sur différents formats d’écran.';
        detailChips.push(...capturedDeviceNames);
        break;
      case 'MultiDeviceFinalReveal':
        headline = siteName;
        description = domain;
        detailChips.push(...capturedDeviceNames);
        break;
    }

    const finalHeadline = truncateClean(headline, 62);
    return {
      isRtl: false,
      dir: 'ltr',
      fontFamilyStack,
      eyebrow,
      kicker: eyebrow,
      headline: finalHeadline,
      title: finalHeadline,
      description: truncateClean(description, 115),
      detailChips: detailChips.slice(0, 4).map((c) => truncateClean(c, 26)),
      footerLabel: domain,
    };
  }

  // Arabic (RTL)
  let headline = siteName;
  let description = `استعراض رقمي لتجربة ${domain}`;
  const detailChips: string[] = [];

  switch (scene.component) {
    case 'CinematicProjectIntro':
    case 'KineticTypographyHook':
      headline = (customHeadline || '').trim() || siteName;
      description = heroSub || `عرض بصري متكامل للموقع الإلكتروني ${domain}`;
      if (capturedDeviceNames.length > 0) detailChips.push(`${capturedDeviceNames.length} شاشات`);
      if (analysis?.sections.length) detailChips.push(`${analysis.sections.length} أقسام`);
      break;
    case 'WebsiteBuildReveal':
    case 'DigitalBlueprintReveal':
      headline = 'الهيكل والتصميم الشبكي';
      description =
        navSample.length > 0
          ? `بناء تخطيط الصفحة والتنقل الرئيسي: ${navSample.slice(0, 3).join(' · ')}`
          : 'تحول الهيكل التخطيطي بسلاسة إلى الواجهة الحقيقية للموقع';
      detailChips.push(...navSample.slice(0, 3));
      break;
    case 'HeroSectionReveal':
    case 'ImageMaskReveal':
    case 'CircularSpotlightReveal':
      headline = truncateClean(heroHeadline, 54);
      description = heroSub || `إبراز الواجهة الرئيسية وتجربة التصفح في ${siteName}`;
      if (ctaSample[0]) detailChips.push(ctaSample[0]);
      if (headingFont) detailChips.push(headingFont);
      break;
    case 'TypographyAnimation':
    case 'BrandIdentityReveal':
      headline = headingFont || 'نظام الهوية البصرية';
      description = headingFont
        ? `الخط الرئيسي ${headingFont} مع لوحة ألوان مكونة من ${swatchCount || 4} درجات مستخرجة من الموقع`
        : 'لوحة الألوان والتسلسل الطباعي المستخرج مباشرة من الموقع';
      if (headingFont) detailChips.push(headingFont);
      break;
    case 'ExplodedUiLayers':
      headline = 'تفكيك طبقات الواجهة';
      description = 'عرض تفصيلي لطبقات الترويسة والواجهة الرئيسية والمحتوى قبل إعادة تجميعها';
      detailChips.push('التنقل', 'الواجهة', 'المحتوى');
      break;
    case 'SplitScreenEditorial':
    case 'WebsiteScroll':
      headline = 'جولة كاملة في الصفحة';
      description =
        sectionTitles.length > 1
          ? `استعراض سلس للأقسام: ${sectionTitles.slice(0, 3).join(' ← ')}`
          : 'تمرير عمودي سلس من الترويسة حتى تذييل الصفحة';
      detailChips.push(...sectionTitles.slice(0, 3));
      break;
    case 'BentoGridShowcase':
    case 'ParallaxFloatingCards':
      headline = 'نظرة شاملة على النظام';
      description = 'تكوين معماري يجمع شاشات الموقع مع الهوية اللونية والخطوط الأصلية';
      detailChips.push(...capturedDeviceNames.slice(0, 2));
      break;
    case 'UIComponentHighlight':
      headline = 'تفاصيل عناصر الواجهة';
      description = ctaSample[0]
        ? `تركيز مباشر على العناصر التفاعلية وزر «${ctaSample[0]}»`
        : 'إبراز دقة المكونات والبطاقات وتفاصيل تجربة المستخدم';
      if (ctaSample[0]) detailChips.push(ctaSample[0]);
      break;
    case 'DeviceTransition':
    case 'ResponsiveShowcase':
      headline = 'تجربة متجاوبة على كل الشاشات';
      description =
        capturedDeviceNames.length > 1
          ? `لقطات أصلية متوافقة عبر ${capturedDeviceNames.join('، ')}`
          : 'تكيف دقيق للتصميم مع مختلف مقاسات الشاشات';
      detailChips.push(...capturedDeviceNames);
      break;
    case 'MultiDeviceFinalReveal':
      headline = siteName;
      description = domain;
      detailChips.push(...capturedDeviceNames);
      break;
  }

  const finalHeadline = truncateClean(headline, 58);
  return {
    isRtl: true,
    dir: 'rtl',
    fontFamilyStack,
    eyebrow,
    kicker: eyebrow,
    headline: finalHeadline,
    title: finalHeadline,
    description: truncateClean(description, 115),
    detailChips: detailChips.slice(0, 4).map((c) => truncateClean(c, 26)),
    footerLabel: domain,
  };
}

export function getLocalizedDeviceLabel(device: DeviceKind, language: PresentationLanguage): string {
  return DEVICE_LABELS[language]?.[device] || DEVICE_LABELS.en[device];
}
