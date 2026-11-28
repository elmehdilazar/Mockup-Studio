import type { ScreenshotSegment } from '../types/mockup';
import {
  DEFAULT_MORPH_PRO_CONFIG,
  DEFAULT_VIDEO_EXPORT_CONFIG,
  type AnimationIntensity,
  type CameraMovementId,
  type CreativeDirectionConcept,
  type CreativeGenerationMode,
  type CreativeLevel,
  type EasingCurveId,
  type MotionComponentId,
  type SceneBackgroundStyle,
  type SfxCueId,
  type TemplateCategoryId,
  type TransitionTypeId,
  type VideoProjectState,
  type VideoScene,
  type VideoStylePresetId,
  type WebsiteAnalysis,
} from '../types/video';

export const DEFAULT_GOOGLE_FLOW_URL = 'https://labs.google/fx/tools/flow';

export interface VideoStylePresetMeta {
  id: VideoStylePresetId;
  name: string;
  shortLabel: string;
  tagline: string;
  description: string;
  defaultBackground: SceneBackgroundStyle;
  accentLabel: string;
  cinematicDirection: string;
  lightingStyle: string;
  pacingProfile: string;
  category: Exclude<TemplateCategoryId, 'all' | 'favorites'>;
  recommendedIndustry: string;
  animationStyle: string;
  suggestedDurationSec: number;
  compatibleAspectRatios: Array<'16:9' | '9:16' | '1:1'>;
}

export const VIDEO_STYLE_PRESETS: VideoStylePresetMeta[] = [
  {
    id: 'cinematic-responsive-morph-pro',
    name: 'Cinematic Responsive Morph — Pro',
    shortLabel: 'Morph Pro · 45.1s',
    tagline: '6-scene responsive hardware morph, monotone-cubic scroll & 4-device finale',
    description:
      'Flagship 45.1-second 60fps storyboard: masked character-by-character intro with 3 animated real-screenshot panels, desktop browser construction, Fritsch–Carlson smooth scroll, continuous Desktop → Laptop → Tablet → Mobile morphs with glowing scan-lines & oversized gradient typography, and a 4-device 3D finale with 1.2s fade to black.',
    defaultBackground: 'brand-gradient',
    accentLabel: 'Flagship · 45.1s',
    cinematicDirection:
      'Cinematic dark gradient studio with animated architectural grid, continuous hardware geometry morphing, and ghost-free glowing scan-line reveals.',
    lightingStyle: 'Dynamic brand-colored radial lighting over deep obsidian studio gradient with subtle floating particles',
    pacingProfile: 'easeOutExpo entrances, easeInOutCubic device morphs, Fritsch–Carlson monotone cubic spline scrolling with section pauses',
    category: 'cinematic',
    recommendedIndustry: 'Flagship Launches · Agencies · Responsive Showcases',
    animationStyle: 'Continuous Hardware Morphs & Glowing Scan-Line Transitions',
    suggestedDurationSec: 45.1,
    compatibleAspectRatios: ['16:9', '1:1', '9:16'],
  },
  {
    id: 'minimal-editorial',
    name: 'Swiss Editorial',
    shortLabel: 'Swiss Editorial',
    tagline: 'Swiss-grid whitespace, hairline geometry & restrained typography',
    description:
      'International Typographic Style gallery film with bone-white surfaces, architectural hairline rules, surgical curtain wipes, measured scrolling, and disciplined typographic proportion.',
    defaultBackground: 'swiss-light',
    accentLabel: 'Swiss Minimal',
    cinematicDirection: 'International Typographic Style gallery film with disciplined margins and rectilinear wipes.',
    lightingStyle: 'Bright museum daylight on warm bone-white paper backdrop with delicate soft shadows',
    pacingProfile: 'Unhurried editorial rhythm with crisp linear curtains and static gallery holds',
    category: 'editorial',
    recommendedIndustry: 'Design Studios · Architecture · Publishing',
    animationStyle: 'Swiss Grid & Editorial Curtains',
    suggestedDurationSec: 30,
    compatibleAspectRatios: ['16:9', '1:1', '9:16'],
  },
  {
    id: 'apple-product',
    name: 'Cinematic Product Reveal',
    shortLabel: 'Product Reveal',
    tagline: 'Ultra-clean studio hardware, silky macro pans & sculptural light',
    description:
      'Presents the website as a flagship hardware-and-software product launch with immaculate studio negative space, slow-motion dolly glides, precision macro UI highlights, and iconic multi-device alignment.',
    defaultBackground: 'dark-studio',
    accentLabel: 'Flagship Launch',
    cinematicDirection: 'Keynote-grade minimalist hardware cinematography with buttery slow dollies and crisp bezels.',
    lightingStyle: 'Soft diffused overhead studio softbox with anodized aluminum edge highlights',
    pacingProfile: 'Calm, confident exponential curves with generous breathing room on key visuals',
    category: 'cinematic',
    recommendedIndustry: 'SaaS · Consumer Tech · Hardware',
    animationStyle: 'Keynote Spotlight & Dolly Push-In',
    suggestedDurationSec: 30,
    compatibleAspectRatios: ['16:9', '1:1', '9:16'],
  },
  {
    id: 'build-reveal',
    name: 'Website Construction',
    shortLabel: 'Construction',
    tagline: 'Blueprint wireframe construction into live website reveal',
    description:
      'Constructs the interface from a precision design grid and stylized wireframe containers into the real captured website, followed by homepage reveal, smooth scrolling, responsive showcase, and multi-device finale.',
    defaultBackground: 'obsidian-grid',
    accentLabel: 'Construction · 30s',
    cinematicDirection: 'Architectural motion graphics blending blueprint wireframe construction with razor-sharp UI reveals.',
    lightingStyle: 'Obsidian matte studio with subtle hairline grid illumination and soft rim accents',
    pacingProfile: 'Measured opening, crisp snap-to-grid assembly, fluid vertical glide, confident finale',
    category: 'architecture',
    recommendedIndustry: 'Web Agencies · Developers · SaaS',
    animationStyle: 'Wireframe Assembly & Diagonal Sweep',
    suggestedDurationSec: 30,
    compatibleAspectRatios: ['16:9', '1:1', '9:16'],
  },
  {
    id: 'agency-portfolio',
    name: 'Creative Agency Showreel',
    shortLabel: 'Agency Showreel',
    tagline: 'Kinetic typography hook, split-screen choreography & bold agency cuts',
    description:
      'Opens with a kinetic agency hook, showcases extracted brand colors and typography specimens, reveals the live homepage in split-screen motion, spotlights real UI components, and closes with a multi-device studio hero.',
    defaultBackground: 'dark-studio',
    accentLabel: 'Agency Reel',
    cinematicDirection: 'Awwwards-caliber creative studio showreel with punchy kinetic type and decisive editorial cuts.',
    lightingStyle: 'Rich charcoal gallery lighting with crisp specular reflections and brand-tinted rim glow',
    pacingProfile: 'Energetic agency cadence with beat-matched transitions and deliberate hero holds',
    category: 'creative-agency',
    recommendedIndustry: 'Creative Agencies · Branding · Portfolios',
    animationStyle: 'Kinetic Type & Split-Screen Cuts',
    suggestedDurationSec: 40,
    compatibleAspectRatios: ['16:9', '9:16', '1:1'],
  },
  {
    id: 'behance-case-study',
    name: 'Behance Case Study',
    shortLabel: 'Behance Study',
    tagline: 'Structured design process, grid system, UI breakdown & responsive proof',
    description:
      'Tells a complete portfolio design story: project overview, typography & color token breakdown, wireframe-to-UI reveal, card & component close-ups, full-page flow, and multi-device presentation.',
    defaultBackground: 'obsidian-grid',
    accentLabel: 'Case Study',
    cinematicDirection: 'Curated Behance / Dribbble portfolio presentation balancing structured layout grids with tactile UI cards.',
    lightingStyle: 'Clean studio backdrop with crisp subtle drop shadows and balanced editorial contrast',
    pacingProfile: 'Story-driven chapter beats with clear section titles and unhurried visual inspection',
    category: 'creative-agency',
    recommendedIndustry: 'UI/UX Designers · Product Studios',
    animationStyle: 'Case Study Chapters & Bento Breakdown',
    suggestedDurationSec: 40,
    compatibleAspectRatios: ['16:9', '1:1'],
  },
  {
    id: 'cinematic-tech',
    name: 'Floating UI Experience',
    shortLabel: 'Floating UI',
    tagline: 'Volumetric brand glow, angled floating UI planes & parallax depth',
    description:
      'Dynamic floating interface aesthetic with volumetric brand luminance, multi-depth parallax UI panels, magnified detail cards, hardware morphs, and smooth spatial motion.',
    defaultBackground: 'cinematic-glow',
    accentLabel: 'Floating UI',
    cinematicDirection: 'Sleek floating product interface film with elevated depth planes and smooth 3D perspective motion.',
    lightingStyle: 'Volumetric dark studio with calibrated brand-color atmospheric bloom',
    pacingProfile: 'Dynamic precision motion with snappy spring entries and fluid perspective glides',
    category: 'technology',
    recommendedIndustry: 'AI Startups · SaaS · Fintech',
    animationStyle: 'Layered Parallax & Perspective Drift',
    suggestedDurationSec: 30,
    compatibleAspectRatios: ['16:9', '1:1', '9:16'],
  },
  {
    id: 'cinematic-dark',
    name: 'Architectural Motion Design',
    shortLabel: 'Architectural',
    tagline: 'Precision architectural framing, geometric masks & high-contrast depth',
    description:
      'High-contrast architectural motion design with calibrated wireframe borders, structured grid geometry, aperture masks, measured full-page tracking, and sculptural multi-device finale.',
    defaultBackground: 'obsidian-grid',
    accentLabel: 'Architectural',
    cinematicDirection: 'Monolithic architectural showcase with crisp rectilinear masks and technical grid cues.',
    lightingStyle: 'Low-key obsidian studio illuminated by crisp technical wireframes and interface contrast',
    pacingProfile: 'Measured geometric timing with crisp linear wipes and composed architectural holds',
    category: 'architecture',
    recommendedIndustry: 'Architecture · Real Estate · Industrial',
    animationStyle: 'Rectilinear Masks & Technical Grid',
    suggestedDurationSec: 35,
    compatibleAspectRatios: ['16:9', '1:1'],
  },
  {
    id: 'luxury-brand',
    name: 'Luxury Editorial',
    shortLabel: 'Luxury Editorial',
    tagline: 'Haute editorial restraint, warm studio sheen & bespoke serif framing',
    description:
      'Bespoke flagship presentation crafted for fashion, hospitality, architecture, and luxury commerce—slow museum-grade camera drifts, aperture masks, refined serif typography, and poised hardware staging.',
    defaultBackground: 'dark-studio',
    accentLabel: 'Haute Craft',
    cinematicDirection: 'Haute couture & architectural monograph film with whisper-slow glides and generous negative space.',
    lightingStyle: 'Warm sculptural gallery lighting with champagne-matte reflections and deep velvety shadows',
    pacingProfile: 'Poised, unhurried quint-out easing with graceful dissolves and deliberate stillness',
    category: 'luxury',
    recommendedIndustry: 'Fashion · Hospitality · Luxury',
    animationStyle: 'Slow Iris Reveal & Monograph Drifts',
    suggestedDurationSec: 35,
    compatibleAspectRatios: ['16:9', '9:16', '1:1'],
  },
  {
    id: 'kinetic-typography',
    name: 'Kinetic Typography',
    shortLabel: 'Kinetic Type',
    tagline: 'Bold staggered display words driving sharp match-cuts into live UI',
    description:
      'Expressive typographic momentum where oversized word-by-word masked headlines propel fast diagonal wipes into the live homepage, split-screen features, and responsive proof.',
    defaultBackground: 'dark-studio',
    accentLabel: 'Kinetic Type',
    cinematicDirection: 'High-energy kinetic typography campaign reel with crisp staggered word reveals and snappy match cuts.',
    lightingStyle: 'High-contrast obsidian stage punctuated by crisp accent hairlines',
    pacingProfile: 'Snappy rhythmic cuts with punchy spring typography and crisp holds',
    category: 'creative-agency',
    recommendedIndustry: 'Creative Campaigns · Media · Startups',
    animationStyle: 'Staggered Word Masks & Rapid Cuts',
    suggestedDurationSec: 25,
    compatibleAspectRatios: ['16:9', '9:16', '1:1'],
  },
  {
    id: 'responsive-transform',
    name: 'Responsive Transformation',
    shortLabel: 'Responsive',
    tagline: 'Fluid Desktop → Laptop → Tablet → Mobile device adaptation story',
    description:
      'Highlights cross-device engineering using real captured Desktop, Laptop, Tablet, and Smartphone layouts with synchronized scrolling, smooth hardware transitions, and viewport dimension callouts.',
    defaultBackground: 'brand-gradient',
    accentLabel: 'Multi-Device',
    cinematicDirection: 'Fluid responsive engineering showcase from 1920px desktop down to 390px mobile.',
    lightingStyle: 'Refined brand-toned atmospheric studio backdrop accentuating crisp aluminum device bezels',
    pacingProfile: 'Fluid choreographed handoffs between viewport scales with crisp slide and morph transitions',
    category: 'responsive-design',
    recommendedIndustry: 'E-Commerce · Web Apps · Agencies',
    animationStyle: 'Hardware Handoffs & Multi-Viewport Sync',
    suggestedDurationSec: 30,
    compatibleAspectRatios: ['16:9', '9:16', '1:1'],
  },
  {
    id: 'digital-blueprint',
    name: 'Digital Blueprint',
    shortLabel: 'Digital Blueprint',
    tagline: 'Precision CAD coordinate grid & glowing blueprint scan into real UI',
    description:
      'Technical architectural reveal starting with calibrated blueprint coordinates and glowing scanlines that sweep diagonally across wireframe geometry into the real high-res website.',
    defaultBackground: 'obsidian-grid',
    accentLabel: 'Blueprint CAD',
    cinematicDirection: 'Technical engineering showcase pairing coordinate grids, scanline sweeps, and exploded structure.',
    lightingStyle: 'Deep sapphire-obsidian technical canvas with crisp cyan architectural hairlines',
    pacingProfile: 'Calibrated geometric precision with controlled sweeps and crisp holds',
    category: 'architecture',
    recommendedIndustry: 'Engineering · DevTools · Architecture',
    animationStyle: 'Blueprint Grid Scan & Wireframe Reveal',
    suggestedDurationSec: 30,
    compatibleAspectRatios: ['16:9', '1:1'],
  },
  {
    id: 'corporate-clean',
    name: 'Modern Corporate',
    shortLabel: 'Modern Corporate',
    tagline: 'Executive clarity, authoritative typography & structured walkthrough',
    description:
      'Designed for enterprise SaaS launches, investor pitches, and corporate portfolios—clear value-proposition framing, structured hero and section walkthroughs, crisp feature highlights, and composed multi-device sign-off.',
    defaultBackground: 'brand-gradient',
    accentLabel: 'Executive',
    cinematicDirection: 'Polished executive showcase prioritizing crisp readability, balanced composition, and steady camera motion.',
    lightingStyle: 'Clean studio gradient derived from the website brand palette with even softbox lighting',
    pacingProfile: 'Steady, articulate pacing with clear visual hierarchy and zero visual clutter',
    category: 'corporate',
    recommendedIndustry: 'Enterprise SaaS · Consulting · Finance',
    animationStyle: 'Structured Slides & Clean Dolly Glides',
    suggestedDurationSec: 30,
    compatibleAspectRatios: ['16:9', '1:1'],
  },
  {
    id: 'futuristic-tech',
    name: 'Futuristic Technology',
    shortLabel: 'Futuristic Tech',
    tagline: 'Exploded UI layers, circular iris spotlight & orbital studio motion',
    description:
      'Forward-looking technology showcase uniting kinetic display hooks, exploded 3D interface layers, floating parallax panels, circular aperture reveals, and synchronized multi-device staging.',
    defaultBackground: 'cinematic-glow',
    accentLabel: 'Futuristic',
    cinematicDirection: 'Next-gen product film with high-contrast studio rim light, exploded layers, and fluid orbital motion.',
    lightingStyle: 'Deep indigo-obsidian studio illuminated by calibrated cyan/brand volumetric glow',
    pacingProfile: 'Dynamic tempo with sweeping circular apertures and snappy parallax glides',
    category: 'technology',
    recommendedIndustry: 'AI Platforms · Cybersecurity · Web3',
    animationStyle: 'Exploded UI & Circular Spotlight',
    suggestedDurationSec: 35,
    compatibleAspectRatios: ['16:9', '9:16', '1:1'],
  },
  {
    id: 'minimal-white-studio',
    name: 'Minimal White Studio',
    shortLabel: 'White Studio',
    tagline: 'Pure daylight gallery cyclorama, delicate shadows & serene pacing',
    description:
      'Ultra-clean bright white studio presentation that lets the website’s authentic colors and photography breathe with zero visual distraction, refined contact shadows, and quiet dissolves.',
    defaultBackground: 'swiss-light',
    accentLabel: 'Light Studio',
    cinematicDirection: 'Pure daylight gallery cyclorama with effortless negative space and subtle floating frames.',
    lightingStyle: 'Bright museum white cyclorama with crisp ambient occlusion floor shadows',
    pacingProfile: 'Calm, confident gallery rhythm with smooth dissolves and unhurried scrolling',
    category: 'minimal',
    recommendedIndustry: 'Interior Design · Skincare · Minimal Brands',
    animationStyle: 'Pure Daylight Framing & Soft Dissolves',
    suggestedDurationSec: 30,
    compatibleAspectRatios: ['16:9', '1:1', '9:16'],
  },
  {
    id: 'dark-premium-studio',
    name: 'Dark Premium Studio',
    shortLabel: 'Dark Studio',
    tagline: 'Velvet matte charcoal stage, titanium hardware & iris spotlights',
    description:
      'Flagship dark-mode studio film featuring circular spotlight reveals, titanium-bezel hardware staging, crisp interface magnification, and cinematic multi-device pull-back.',
    defaultBackground: 'dark-studio',
    accentLabel: 'Dark Premium',
    cinematicDirection: 'Velvet charcoal product stage highlighting luminous UI contrast and metallic hardware edges.',
    lightingStyle: 'Sculpted dark studio softbox with calibrated specular glass reflection',
    pacingProfile: 'Measured cinematic momentum with smooth spotlights and confident holds',
    category: 'cinematic',
    recommendedIndustry: 'Flagship Products · Automotive · SaaS',
    animationStyle: 'Circular Spotlight & Studio Hardware',
    suggestedDurationSec: 35,
    compatibleAspectRatios: ['16:9', '9:16', '1:1'],
  },
  {
    id: 'exploded-ui',
    name: 'Exploded UI Components',
    shortLabel: 'Exploded UI',
    tagline: 'Real homepage sliced into floating 3D UI layers that reassemble cleanly',
    description:
      'Deconstructs the captured website into separated navigation, hero, and content architectural layers with precision callout pointers before snapping seamlessly back into the complete webpage.',
    defaultBackground: 'obsidian-grid',
    accentLabel: 'Exploded Layers',
    cinematicDirection: 'Technical UI anatomy film highlighting modular component craft and spatial hierarchy.',
    lightingStyle: 'Dark architectural studio with crisp accent layer rims and subtle depth shadows',
    pacingProfile: 'Crisp spring separation, deliberate layer inspection hold, decisive magnetic snap-back',
    category: 'technology',
    recommendedIndustry: 'Design Systems · SaaS · UI Kits',
    animationStyle: '3D Layer Separation & Callout Pointers',
    suggestedDurationSec: 35,
    compatibleAspectRatios: ['16:9', '1:1'],
  },
  {
    id: 'creative-split-screen',
    name: 'Creative Split Screen',
    shortLabel: 'Split Screen',
    tagline: 'Coordinated asymmetric split panels pairing narrative with live scroll',
    description:
      'Pairs structured editorial commentary, section indexes, and kinetic typography on one side with continuous full-bleed website scrolling and opposing visual choreography on the other.',
    defaultBackground: 'dark-studio',
    accentLabel: 'Split Screen',
    cinematicDirection: 'Editorial split-screen choreography balancing sharp narrative structure with live UI motion.',
    lightingStyle: 'High-contrast matte studio divided by calibrated hairline architectural rules',
    pacingProfile: 'Coordinated dual-column pacing with crisp horizontal slide-pushes and smooth scrolling',
    category: 'editorial',
    recommendedIndustry: 'Editorial Brands · Agencies · E-Commerce',
    animationStyle: 'Asymmetric Split Panels & Opposing Motion',
    suggestedDurationSec: 35,
    compatibleAspectRatios: ['16:9', '9:16', '1:1'],
  },
  {
    id: 'bento-grid-showcase',
    name: 'Bento Grid Showcase',
    shortLabel: 'Bento Grid',
    tagline: 'Modular bento mosaic uniting desktop, mobile, brand colors & type',
    description:
      'Assembles an iconic Apple/Linear-inspired bento grid showcasing real desktop and mobile screenshots alongside extracted brand swatches, typography tokens, and full-page exploration.',
    defaultBackground: 'dark-studio',
    accentLabel: 'Bento Mosaic',
    cinematicDirection: 'Modular bento product film with staggered tile entries and synchronized multi-screen motion.',
    lightingStyle: 'Deep graphite canvas with elevated translucent bento surfaces and crisp 1px borders',
    pacingProfile: 'Tight rhythmic tile springs followed by smooth full-page flow and clean finale',
    category: 'minimal',
    recommendedIndustry: 'Product Launches · Startups · Portfolios',
    animationStyle: 'Staggered Bento Mosaic & Smooth Sync',
    suggestedDurationSec: 30,
    compatibleAspectRatios: ['16:9', '1:1'],
  },
  {
    id: 'brand-to-website',
    name: 'Brand Identity to Website',
    shortLabel: 'Brand to Site',
    tagline: 'Extracted palette & typography monograph evolving into live website',
    description:
      'Begins with an editorial brand monograph—expanding extracted brand color bars and display font specimens—before transforming directly into the live website and multi-device finale.',
    defaultBackground: 'dark-studio',
    accentLabel: 'Brand Story',
    cinematicDirection: 'Brand identity case study tracing visual language from color and font tokens into digital product.',
    lightingStyle: 'Warm dark monograph studio illuminated by authentic extracted brand accents',
    pacingProfile: 'Story-led evolution from calm identity study into dynamic interface showcase',
    category: 'luxury',
    recommendedIndustry: 'Brand Agencies · Rebrands · Studios',
    animationStyle: 'Palette Spectrum & Typography Specimen',
    suggestedDurationSec: 35,
    compatibleAspectRatios: ['16:9', '1:1', '9:16'],
  },
  {
    id: 'complete-creative-portfolio',
    name: 'Complete Creative Portfolio',
    shortLabel: 'Complete Reel',
    tagline: 'Signature 8-beat 40s director reel uniting every flagship motion technique',
    description:
      'Our signature agency showreel arc (40s): kinetic opening hook → brand identity → digital blueprint construction → hero spotlight → split-screen features → exploded UI layers → responsive transformation → multi-device finale.',
    defaultBackground: 'obsidian-grid',
    accentLabel: 'Signature · 40s',
    cinematicDirection: 'Complete 8-beat Awwwards/Behance director cut combining kinetic type, blueprint build, exploded UI, bento & hardware finale.',
    lightingStyle: 'Sculpted obsidian studio with calibrated brand luminance and anodized hardware sheen',
    pacingProfile: '8-beat agency storytelling arc: hook, identity, build, hero, explore, dissect, adapt, close',
    category: 'cinematic',
    recommendedIndustry: 'Flagship Portfolios · Client Pitches · Awards',
    animationStyle: 'Full 8-Beat Agency Motion Arc',
    suggestedDurationSec: 40,
    compatibleAspectRatios: ['16:9', '9:16', '1:1'],
  },
];

export function getStylePresetMeta(styleId: VideoStylePresetId): VideoStylePresetMeta {
  return (
    VIDEO_STYLE_PRESETS.find((p) => p.id === styleId) ||
    VIDEO_STYLE_PRESETS[0]
  );
}

export const MOTION_COMPONENT_CATALOG: Array<{
  id: MotionComponentId;
  label: string;
  description: string;
}> = [
  {
    id: 'CinematicProjectIntro',
    label: 'Cinematic Project Intro',
    description: 'Animated title card with brand color glow, hairline rules, and domain badge.',
  },
  {
    id: 'WebsiteBuildReveal',
    label: 'Website Build Reveal',
    description:
      'Stylized wireframe & layout grid construction that morphs seamlessly into the real captured homepage.',
  },
  {
    id: 'HeroSectionReveal',
    label: 'Hero Section Reveal',
    description: 'Cinematic push-in on the captured above-the-fold hero with animated typographic callouts.',
  },
  {
    id: 'TypographyAnimation',
    label: 'Brand & Typography Specimen',
    description: 'Highlights real extracted brand swatches, primary display font, and headline hierarchy.',
  },
  {
    id: 'WebsiteScroll',
    label: 'Smooth Full-Page Scroll',
    description:
      'Composites multi-segment screenshots (>4000px) smoothly from header through key sections and footer.',
  },
  {
    id: 'ImageMaskReveal',
    label: 'Image Mask Reveal',
    description: 'Geometric editorial aperture mask wiping open key website visuals with subtle parallax.',
  },
  {
    id: 'UIComponentHighlight',
    label: 'UI Component Close-Up',
    description: 'Elevated detail card & floating loupe spotlighting real CTAs, navigation, or feature grids.',
  },
  {
    id: 'DeviceTransition',
    label: 'Device Hardware Transition',
    description: 'Smooth morphological handoff between Desktop, Laptop, Tablet, and Smartphone frames.',
  },
  {
    id: 'ResponsiveShowcase',
    label: 'Responsive Multi-Viewport',
    description: 'Side-by-side responsive progression across real Desktop, Tablet, and Mobile captures.',
  },
  {
    id: 'MultiDeviceFinalReveal',
    label: 'Multi-Device Final Reveal',
    description: 'Studio-lit 4-device hero composition with closing project lockup and URL.',
  },
  {
    id: 'KineticTypographyHook',
    label: 'Kinetic Typography Hook',
    description: 'Bold staggered word-mask display opening paired with a diagonally revealed live website preview.',
  },
  {
    id: 'BrandIdentityReveal',
    label: 'Brand Identity System',
    description: 'Expanding extracted brand color spectrum, typography specimen, and live brand-to-UI reveal.',
  },
  {
    id: 'ExplodedUiLayers',
    label: 'Exploded UI Layers',
    description: 'Real homepage sliced into separated floating 3D UI layers (header, hero, content) that snap back cleanly.',
  },
  {
    id: 'SplitScreenEditorial',
    label: 'Split-Screen Editorial',
    description: 'Coordinated dual-column storytelling pairing section architecture index with live full-bleed scroll.',
  },
  {
    id: 'BentoGridShowcase',
    label: 'Bento Grid Showcase',
    description: 'Modular bento mosaic uniting desktop hero, real mobile capture, brand palette, and typography tokens.',
  },
  {
    id: 'DigitalBlueprintReveal',
    label: 'Digital Blueprint Scan',
    description: 'Animated precision CAD grid & wireframe structure swept diagonally into the live website.',
  },
  {
    id: 'ParallaxFloatingCards',
    label: 'Parallax Floating UI Planes',
    description: 'Multi-depth floating website modules drifting in layered spatial parallax.',
  },
  {
    id: 'CircularSpotlightReveal',
    label: 'Circular Spotlight Iris',
    description: 'Sculpted circular aperture spotlight expanding onto studio-framed website hardware.',
  },
];

export const CAMERA_MOVEMENTS: Array<{ id: CameraMovementId; label: string }> = [
  { id: 'dolly-in', label: 'Cinematic Dolly In' },
  { id: 'dolly-out', label: 'Slow Pull Back' },
  { id: 'parallax-drift', label: 'Layered Parallax Drift' },
  { id: 'pan-left', label: 'Smooth Pan Left' },
  { id: 'pan-right', label: 'Smooth Pan Right' },
  { id: 'orbital-tilt', label: 'Perspective Orbit' },
  { id: 'static', label: 'Locked Editorial Frame' },
];

export const TRANSITION_TYPES: Array<{ id: TransitionTypeId; label: string }> = [
  { id: 'cross-dissolve', label: 'Cross Dissolve' },
  { id: 'cinematic-wipe', label: 'Cinematic Wipe' },
  { id: 'diagonal-wipe', label: 'Diagonal Studio Wipe' },
  { id: 'circular-iris', label: 'Circular Iris Reveal' },
  { id: 'zoom-through', label: 'Zoom Through' },
  { id: 'match-cut-zoom', label: 'Match Cut Zoom' },
  { id: 'slide-push', label: 'Editorial Slide Push' },
  { id: 'split-reveal', label: 'Split Panel Reveal' },
  { id: 'editorial-curtain', label: 'Swiss Curtain Reveal' },
  { id: 'blur-morph', label: 'Optical Blur Morph' },
];

export const BACKGROUND_STYLES: Array<{ id: SceneBackgroundStyle; label: string }> = [
  { id: 'obsidian-grid', label: 'Obsidian Architectural Grid' },
  { id: 'dark-studio', label: 'Dark Studio Matte' },
  { id: 'cinematic-glow', label: 'Cinematic Brand Glow' },
  { id: 'brand-gradient', label: 'Brand Atmospheric Gradient' },
  { id: 'swiss-light', label: 'Swiss Editorial Light' },
];

export const SFX_CUES: Array<{ id: SfxCueId; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'deep-swell', label: 'Deep Studio Swell' },
  { id: 'subtle-whoosh', label: 'Subtle Motion Whoosh' },
  { id: 'shutter-reveal', label: 'Optical Shutter Reveal' },
  { id: 'glass-tap', label: 'Crisp UI Glass Tap' },
  { id: 'minimal-chime', label: 'Minimal Closing Chime' },
];

export const EASING_CURVES: Array<{ id: EasingCurveId; label: string }> = [
  { id: 'expo-out', label: 'Expo Out (Snappy)' },
  { id: 'cubic-in-out', label: 'Cubic In-Out (Smooth)' },
  { id: 'quint-out', label: 'Quint Out (Cinematic)' },
  { id: 'smooth-spring', label: 'Damped Spring' },
];

export const DURATION_PRESETS = [10, 15, 30, 45, 60] as const;

export function applyEasing(t: number, curve: EasingCurveId): number {
  const x = Math.max(0, Math.min(1, t));
  switch (curve) {
    case 'expo-out':
      return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
    case 'quint-out':
      return 1 - Math.pow(1 - x, 5);
    case 'smooth-spring': {
      const c4 = (2 * Math.PI) / 4.2;
      if (x === 0 || x === 1) return x;
      return 1 - Math.pow(2, -9 * x) * Math.cos(x * c4);
    }
    case 'cubic-in-out':
    default:
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
}

function makeSceneId(prefix: string, index: number): string {
  return `${prefix}-${index + 1}-${Math.random().toString(36).slice(2, 6)}`;
}

function getFallbackSiteMeta(analysis: WebsiteAnalysis | null, fallbackName = 'Website Project', fallbackUrl = '') {
  const domain =
    analysis?.domain ||
    fallbackUrl.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0] ||
    'project-showcase.com';
  const siteName = analysis?.siteName || fallbackName || domain;
  const heroHeadline = analysis?.typography.heroHeadline || siteName;
  const tagline = analysis?.tagline || `Interactive digital showcase · ${domain}`;
  const primaryCta = analysis?.ctaButtons[0] || 'Interactive CTA';
  const keySection =
    analysis?.sections.find((s) => s.kind === 'features' || s.kind === 'cards') ||
    analysis?.sections[1];
  return { domain, siteName, heroHeadline, tagline, primaryCta, keySection };
}

export interface StoryboardCustomizationOptions {
  sceneCount?: number;
  animationIntensity?: AnimationIntensity;
  cameraPreference?: 'auto' | CameraMovementId;
  customInstructions?: string;
}

/**
 * Generates a tailored, cohesive scene storyboard for any of the 10 creative styles
 * (plus backward-compatible `premium-showcase`).
 * Default preset (`build-reveal`, 30s) strictly follows the 6-scene sequence:
 * 0-3s Intro, 3-8s Wireframe-to-Website Construction (stylized reconstruction), 8-15s Homepage Reveal,
 * 15-21s Website Exploration & UI Details, 21-26s Responsive Transformation, 26-30s Final Presentation.
 */
export function buildStoryboardForStyle(
  styleId: VideoStylePresetId,
  analysis: WebsiteAnalysis | null,
  targetDurationSec = 30,
  fallbackName = 'Website Project',
  fallbackUrl = '',
  options?: StoryboardCustomizationOptions
): VideoScene[] {
  const meta = getFallbackSiteMeta(analysis, fallbackName, fallbackUrl);
  const bg = getStylePresetMeta(styleId).defaultBackground;

  let rawScenes: Omit<VideoScene, 'id' | 'sceneNumber'>[] = [];

  if (styleId === 'cinematic-responsive-morph-pro') {
    // Flagship 6-scene 45.1s canonical storyboard: 4.4 + 8.9 + 5.4 + 6.2 + 8.9 + 11.3 = 45.1s
    rawScenes = [
      {
        name: 'Cinematic Brand Introduction',
        component: 'CinematicProjectIntro',
        durationSec: 4.4,
        websiteElements: ['Eyebrow', 'Masked Brand Title', 'Accent Line', '3 Vertical Photo Panels'],
        cameraMovement: 'parallax-drift',
        easing: 'expo-out',
        animationDescription:
          'Left-side masked character-by-character brand introduction paired with 3 sequential vertical real-screenshot panels, parallax drift, and directional exit.',
        transition: 'cinematic-wipe',
        backgroundStyle: 'brand-gradient',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.tagline.slice(0, 72),
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Desktop Website Construction & Smooth Scroll',
        component: 'WebsiteBuildReveal',
        durationSec: 8.9,
        websiteElements: [
          'Floating Desktop Browser',
          'Center-Outward Hero Reveal',
          '3-Column Construction',
          'Monotone Cubic Scroll',
        ],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription:
          'Desktop browser glides in with easeOutExpo, constructs the homepage from center-outward hero and staggered modules, then scrolls smoothly with Fritsch–Carlson spline pauses.',
        transition: 'blur-morph',
        backgroundStyle: 'brand-gradient',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: 'Desktop 1920px Construction & Exploration',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
        deviceFocus: 'desktop',
        scrollStartPct: 0,
        scrollEndPct: 0.78,
      },
      {
        name: 'Desktop → Laptop Continuous Morph',
        component: 'DeviceTransition',
        durationSec: 5.4,
        websiteElements: ['Continuous Frame Morph', 'Aluminum Keyboard Deck', 'Glowing Scan-Line', 'Laptop Viewport'],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription:
          'Continuously morphs Desktop geometry into an aluminum Laptop with emerging keyboard deck and a ghost-free glowing scan-line swapping to the real laptop screenshot.',
        transition: 'cinematic-wipe',
        backgroundStyle: 'brand-gradient',
        overlayTitle: 'Laptop Precision',
        overlaySubtitle: '1440px Fluid Breakpoint Adaptation',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        deviceFocus: 'laptop',
        scrollStartPct: 0.05,
        scrollEndPct: 0.72,
      },
      {
        name: 'Laptop → Tablet Transformation',
        component: 'ResponsiveShowcase',
        durationSec: 6.2,
        websiteElements: ['Oversized TABLET Typography', 'Continuous Tablet Morph', 'Glowing Scan-Line', 'Tablet Viewport'],
        cameraMovement: 'parallax-drift',
        easing: 'cubic-in-out',
        animationDescription:
          'Morphs into an aluminum Tablet bezel framed by oversized gradient TABLET typography, viewport width readout, glowing scan-line reveal, and smooth touch-grid scroll.',
        transition: 'cinematic-wipe',
        backgroundStyle: 'brand-gradient',
        overlayTitle: 'Tablet Editorial Layout',
        overlaySubtitle: '768px Touch-First Grid',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        deviceFocus: 'tablet',
        scrollStartPct: 0.04,
        scrollEndPct: 0.76,
      },
      {
        name: 'Tablet → Mobile Transformation',
        component: 'WebsiteScroll',
        durationSec: 8.9,
        websiteElements: ['Oversized MOBILE Typography', 'Titanium Smartphone + Dynamic Island', 'Glowing Scan-Line', 'Extended Mobile Scroll'],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription:
          'Morphs smoothly into a titanium Smartphone with Dynamic Island, oversized gradient MOBILE background typography, scan-line reveal, and extended monotone-cubic scroll with section pauses.',
        transition: 'blur-morph',
        backgroundStyle: 'brand-gradient',
        overlayTitle: 'Mobile-First Craft',
        overlaySubtitle: '390px Ergonomic Navigation & Flow',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
        deviceFocus: 'smartphone',
        scrollStartPct: 0,
        scrollEndPct: 0.92,
      },
      {
        name: 'Grand Multi-Device Finale',
        component: 'MultiDeviceFinalReveal',
        durationSec: 11.3,
        websiteElements: ['Brand Lockup', 'Desktop Monitor', 'Laptop', 'Tablet', 'Smartphone', '1.2s Fade to Black'],
        cameraMovement: 'dolly-out',
        easing: 'expo-out',
        animationDescription:
          'Left brand lockup & supporting story paired with staggered 4-device 3D showcase (Monitor, Laptop, Tablet, Smartphone), harmonic float, slow camera dolly, and 1.2s fade to black.',
        transition: 'cross-dissolve',
        backgroundStyle: 'brand-gradient',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'build-reveal') {
    // DEFAULT: Creative Website Build & Reveal (30s canonical sequence: 3 + 5 + 7 + 6 + 5 + 4 = 30s)
    rawScenes = [
      {
        name: 'Cinematic Project Introduction',
        component: 'CinematicProjectIntro',
        durationSec: 3,
        websiteElements: ['Project Title', 'Brand Palette', 'Domain Lockup'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription:
          'Opens on an architectural dark grid with subtle brand glow as the website title and domain resolve into view.',
        transition: 'editorial-curtain',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Wireframe-to-Website Construction',
        component: 'WebsiteBuildReveal',
        durationSec: 5,
        websiteElements: [
          'Design Grid',
          'Navigation Bar',
          'Hero Container',
          meta.primaryCta,
          'Desktop Homepage',
        ],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription:
          'Stylized blueprint wireframe containers assemble sequentially—navbar, headline, hero media, and CTAs—before revealing the real captured website.',
        transition: 'cinematic-wipe',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'Interface Architecture',
        overlaySubtitle: 'From layout blueprint to live digital experience',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Hero Reveal & Key Sections',
        component: 'HeroSectionReveal',
        durationSec: 7,
        websiteElements: ['Hero Section', 'Headline Typography', 'Primary CTA', 'Brand Accent'],
        cameraMovement: 'parallax-drift',
        easing: 'cubic-in-out',
        animationDescription:
          'Pushes into the live hero section with floating glass callouts spotlighting real typography and key interface elements.',
        transition: 'zoom-through',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: meta.keySection?.title || 'Visual Storytelling & Conversion Focus',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0,
        scrollEndPct: 0.24,
      },
      {
        name: 'Smooth Website Scroll & UI Details',
        component: 'WebsiteScroll',
        durationSec: 6,
        websiteElements: [
          'Full-Page Segments',
          ...(analysis?.sections.slice(1, 4).map((s) => s.title) || ['Core Sections', 'Footer']),
        ],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription:
          'Glides smoothly across multi-segment full-page captures from upper sections down through the footer with gentle focus accents.',
        transition: 'slide-push',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Full-Page Experience',
        overlaySubtitle: 'Seamless narrative flow from hero to footer',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
        scrollStartPct: 0.12,
        scrollEndPct: 0.96,
      },
      {
        name: 'Responsive Desktop-to-Mobile Transformation',
        component: 'ResponsiveShowcase',
        durationSec: 5,
        websiteElements: ['Desktop Capture', 'Laptop Capture', 'Tablet Capture', 'Mobile Capture'],
        cameraMovement: 'pan-right',
        easing: 'expo-out',
        animationDescription:
          'Transitions across real Desktop, Laptop, Tablet, and Smartphone captures with live viewport dimension badges.',
        transition: 'blur-morph',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: 'Fluid Responsive System',
        overlaySubtitle: 'Desktop · Laptop · Tablet · Mobile',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: 'Final Multi-Device Composition',
        component: 'MultiDeviceFinalReveal',
        durationSec: 4,
        websiteElements: ['4-Device Studio Hero', 'Brand Signature', 'Website URL'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription:
          'Reveals the complete four-device studio presentation under soft studio rim lighting with refined closing typography.',
        transition: 'cross-dissolve',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'premium-showcase') {
    rawScenes = [
      {
        name: 'Signature Opening Title',
        component: 'CinematicProjectIntro',
        durationSec: 3,
        websiteElements: ['Website Title', 'Brand Accent'],
        cameraMovement: 'dolly-in',
        easing: 'quint-out',
        animationDescription: 'High-contrast opening typography over soft ambient brand luminance.',
        transition: 'editorial-curtain',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.tagline.slice(0, 72),
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Aperture Hero Mask Reveal',
        component: 'ImageMaskReveal',
        durationSec: 5,
        websiteElements: ['Desktop Hero', 'Visual Aperture Mask'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'Geometric widescreen mask expands smoothly to unveil the captured homepage hero.',
        transition: 'cinematic-wipe',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: 'Above-the-Fold Composition',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Layered Section Exploration',
        component: 'WebsiteScroll',
        durationSec: 8,
        websiteElements: ['Full-Page Segments', 'Parallax Frame', 'Footer'],
        cameraMovement: 'parallax-drift',
        easing: 'cubic-in-out',
        animationDescription: 'Cinematic vertical glide through every website section with subtle parallax depth.',
        transition: 'zoom-through',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: 'Visual Storytelling',
        overlaySubtitle: `${analysis?.sections.length || 4} key page sections explored`,
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.05,
        scrollEndPct: 0.94,
      },
      {
        name: 'Interface Close-Up Spotlight',
        component: 'UIComponentHighlight',
        durationSec: 5,
        websiteElements: ['UI Loupe', meta.primaryCta, 'Card Components'],
        cameraMovement: 'orbital-tilt',
        easing: 'expo-out',
        animationDescription: 'Elevated detail loupe zooms cleanly into crisp interface typography and interactive CTAs.',
        transition: 'blur-morph',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Crafted UI Details',
        overlaySubtitle: meta.primaryCta,
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
        highlightFocus: { label: meta.primaryCta, xPct: 0.5, yPct: 0.34, widthPct: 0.48, heightPct: 0.34 },
      },
      {
        name: 'Cross-Device Perspective Sweep',
        component: 'DeviceTransition',
        durationSec: 5,
        websiteElements: ['Desktop', 'Laptop', 'Tablet', 'Smartphone'],
        cameraMovement: 'pan-left',
        easing: 'cubic-in-out',
        animationDescription: 'Sweeps gracefully across desktop, tablet, and smartphone frames.',
        transition: 'cross-dissolve',
        backgroundStyle: 'brand-gradient',
        overlayTitle: 'Every Screen, Considered',
        overlaySubtitle: 'Adaptive Responsive Layouts',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: 'Studio Hero Lockup',
        component: 'MultiDeviceFinalReveal',
        durationSec: 4,
        websiteElements: ['Multi-Device Composition', 'Domain Lockup'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Polished final multi-device reveal with closing brand signature.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'responsive-transform') {
    rawScenes = [
      {
        name: 'Responsive System Intro',
        component: 'CinematicProjectIntro',
        durationSec: 3,
        websiteElements: ['Project Title', 'Viewport Specs'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'Introduces the cross-device responsive presentation.',
        transition: 'slide-push',
        backgroundStyle: 'brand-gradient',
        overlayTitle: meta.siteName,
        overlaySubtitle: 'Responsive Design Transformation',
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Desktop 1920px Master View',
        component: 'HeroSectionReveal',
        durationSec: 5,
        websiteElements: ['Desktop 1920×1080 Capture'],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription: 'Showcases the widescreen desktop layout in a precision studio monitor frame.',
        transition: 'zoom-through',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Desktop Experience',
        overlaySubtitle: '1920 × 1080 Widescreen Grid',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
        deviceFocus: 'desktop',
      },
      {
        name: 'Desktop → Laptop → Tablet → Mobile Morph',
        component: 'DeviceTransition',
        durationSec: 8,
        websiteElements: ['Desktop', 'Laptop', 'Tablet', 'Smartphone'],
        cameraMovement: 'parallax-drift',
        easing: 'expo-out',
        animationDescription:
          'Continuously transforms the frame geometry from Desktop to Laptop, Tablet, and Smartphone using real viewport captures.',
        transition: 'cinematic-wipe',
        backgroundStyle: 'brand-gradient',
        overlayTitle: 'Adaptive Breakpoints',
        overlaySubtitle: '1920px → 1440px → 768px → 390px',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: 'Synchronized Responsive Showcase',
        component: 'ResponsiveShowcase',
        durationSec: 6,
        websiteElements: ['Desktop', 'Tablet', 'Smartphone'],
        cameraMovement: 'pan-right',
        easing: 'cubic-in-out',
        animationDescription: 'Places Desktop, Tablet, and Mobile side-by-side in synchronized scroll motion.',
        transition: 'blur-morph',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'Unified Design Language',
        overlaySubtitle: 'Consistent hierarchy across every viewport',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Full-Page Mobile & Desktop Flow',
        component: 'WebsiteScroll',
        durationSec: 4,
        websiteElements: ['Full-Page Segments'],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription: 'Smooth vertical scroll confirming complete section continuity.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Complete Page Flow',
        overlaySubtitle: 'Header through footer',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.1,
        scrollEndPct: 0.92,
      },
      {
        name: 'All-Device Final Presentation',
        component: 'MultiDeviceFinalReveal',
        durationSec: 4,
        websiteElements: ['4-Device Composition', 'Project Name'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Final multi-device hardware ensemble with website lockup.',
        transition: 'cross-dissolve',
        backgroundStyle: 'brand-gradient',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'agency-portfolio') {
    rawScenes = [
      {
        name: 'Case Study Title Card',
        component: 'CinematicProjectIntro',
        durationSec: 3.5,
        websiteElements: ['Project Name', 'Case Study Index'],
        cameraMovement: 'dolly-in',
        easing: 'quint-out',
        animationDescription: 'Agency portfolio slate introducing the client website and domain.',
        transition: 'editorial-curtain',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: `Web Case Study · ${meta.domain}`,
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Brand Palette & Typography System',
        component: 'TypographyAnimation',
        durationSec: 5.5,
        websiteElements: [
          'Extracted Brand Swatches',
          analysis?.typography.headingFont || 'Display Type',
          analysis?.typography.bodyFont || 'Body Type',
        ],
        cameraMovement: 'parallax-drift',
        easing: 'expo-out',
        animationDescription:
          'Presents the real extracted brand color tokens and typographic hierarchy as kinetic design specimens.',
        transition: 'slide-push',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: analysis?.typography.headingFont || 'Design System',
        overlaySubtitle: 'Color Palette & Typographic Scale',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Homepage Blueprint & Live Reveal',
        component: 'WebsiteBuildReveal',
        durationSec: 5,
        websiteElements: ['Wireframe Grid', 'Homepage Hero'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Transitions from structural grid layout directly into the finished homepage.',
        transition: 'cinematic-wipe',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Visual Architecture',
        overlaySubtitle: meta.heroHeadline.slice(0, 56),
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'UI Component & Interaction Spotlight',
        component: 'UIComponentHighlight',
        durationSec: 5,
        websiteElements: ['UI Cards', 'Primary CTAs', 'Navigation'],
        cameraMovement: 'orbital-tilt',
        easing: 'expo-out',
        animationDescription: 'Spotlights real captured UI cards and interactive calls-to-action.',
        transition: 'zoom-through',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: 'Component Craft',
        overlaySubtitle: analysis?.cardTitles[0] || meta.primaryCta,
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
        highlightFocus: { label: meta.primaryCta, xPct: 0.5, yPct: 0.42, widthPct: 0.52, heightPct: 0.36 },
      },
      {
        name: 'Complete Page Scroll Walkthrough',
        component: 'WebsiteScroll',
        durationSec: 6,
        websiteElements: ['Full-Page Sections', 'Footer'],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription: 'Scrolls cleanly through the full website architecture.',
        transition: 'blur-morph',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Page Walkthrough',
        overlaySubtitle: 'End-to-end user journey',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.08,
        scrollEndPct: 0.95,
      },
      {
        name: 'Portfolio Final Showcase',
        component: 'MultiDeviceFinalReveal',
        durationSec: 5,
        websiteElements: ['4-Device Mockup', 'Brand Signature'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Closing agency reel hero featuring all responsive devices.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'cinematic-tech') {
    rawScenes = [
      {
        name: 'Obsidian Volumetric Intro',
        component: 'CinematicProjectIntro',
        durationSec: 3.5,
        websiteElements: ['Metallic Title', 'Volumetric Rim Glow'],
        cameraMovement: 'dolly-in',
        easing: 'quint-out',
        animationDescription: 'Dramatic dark commercial opener with volumetric brand accent glow.',
        transition: 'zoom-through',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: meta.siteName,
        overlaySubtitle: 'Next-Generation Digital Experience',
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Layered Interface Perspective Reveal',
        component: 'ImageMaskReveal',
        durationSec: 5.5,
        websiteElements: ['Floating Glass Plane', 'Hero Capture'],
        cameraMovement: 'orbital-tilt',
        easing: 'expo-out',
        animationDescription: 'Slanted glass interface plane rotates smoothly into sharp focus under rim light.',
        transition: 'blur-morph',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: 'Precision Engineered Interface',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Precision UI Detail Scan',
        component: 'UIComponentHighlight',
        durationSec: 5,
        websiteElements: ['Interface Callout', 'Specular Reflections'],
        cameraMovement: 'parallax-drift',
        easing: 'cubic-in-out',
        animationDescription: 'High-contrast specular scan across core UI components and interactive elements.',
        transition: 'cinematic-wipe',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'System Precision',
        overlaySubtitle: meta.primaryCta,
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
        highlightFocus: { label: 'Interface Detail', xPct: 0.5, yPct: 0.36, widthPct: 0.5, heightPct: 0.35 },
      },
      {
        name: 'Deep Scroll Flow',
        component: 'WebsiteScroll',
        durationSec: 6,
        websiteElements: ['Full-Page Segments'],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription: 'Smooth cinematic vertical dolly down the entire rendered page.',
        transition: 'slide-push',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: 'Seamless Architecture',
        overlaySubtitle: 'Built for performance & clarity',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.1,
        scrollEndPct: 0.94,
      },
      {
        name: 'Hardware Ecosystem Morph',
        component: 'DeviceTransition',
        durationSec: 5.5,
        websiteElements: ['Space Black Hardware Frames'],
        cameraMovement: 'orbital-tilt',
        easing: 'expo-out',
        animationDescription: 'Metallic dark device frames sweep through desktop, laptop, tablet, and smartphone.',
        transition: 'zoom-through',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: 'Cross-Platform Ecosystem',
        overlaySubtitle: 'Desktop · Laptop · Tablet · Mobile',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: 'Dark Studio Hero Finale',
        component: 'MultiDeviceFinalReveal',
        durationSec: 4.5,
        websiteElements: ['Studio Lit 4-Device Ensemble'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Dramatic pull-back revealing the complete multi-device commercial tableau.',
        transition: 'cross-dissolve',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'apple-product') {
    rawScenes = [
      {
        name: 'Keynote Opening Slate',
        component: 'CinematicProjectIntro',
        durationSec: 3,
        websiteElements: ['Project Title', 'Minimalist Studio Lighting', 'Domain Signature'],
        cameraMovement: 'dolly-in',
        easing: 'quint-out',
        animationDescription:
          'Opens in immaculate studio minimalism as crisp keynote typography introduces the website with gentle diffused glow.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.tagline.slice(0, 68),
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Sculptural Hero Unveiling',
        component: 'HeroSectionReveal',
        durationSec: 5.5,
        websiteElements: ['Flagship Desktop Display', 'Hero Headline', meta.primaryCta],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription:
          'Silky slow-motion camera pull-back unveils the crisp homepage hero inside an edge-lit aluminum display frame.',
        transition: 'blur-morph',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: 'Designed down to every pixel',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
        deviceFocus: 'desktop',
      },
      {
        name: 'Macro UI Detail Focus',
        component: 'UIComponentHighlight',
        durationSec: 5.5,
        websiteElements: ['Interface Macro Loupe', meta.primaryCta, 'Card Elevation'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription:
          'Precision macro push-in elevates core interface details and buttons with whisper-soft depth of field.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Effortless Clarity',
        overlaySubtitle: meta.keySection?.title || meta.primaryCta,
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
        highlightFocus: { label: meta.primaryCta, xPct: 0.5, yPct: 0.35, widthPct: 0.46, heightPct: 0.34 },
      },
      {
        name: 'Silky Full-Page Glide',
        component: 'WebsiteScroll',
        durationSec: 6.5,
        websiteElements: ['Full-Page Captures', 'Content Sections', 'Footer'],
        cameraMovement: 'parallax-drift',
        easing: 'cubic-in-out',
        animationDescription:
          'Glides effortlessly down the full-page interface with buttery keynote deceleration across each content block.',
        transition: 'slide-push',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Fluid Experience',
        overlaySubtitle: 'Every section in quiet harmony',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.06,
        scrollEndPct: 0.94,
      },
      {
        name: 'Hardware Family Sweep',
        component: 'DeviceTransition',
        durationSec: 5,
        websiteElements: ['Desktop', 'Laptop', 'Tablet', 'Smartphone'],
        cameraMovement: 'pan-right',
        easing: 'quint-out',
        animationDescription:
          'Sweeps smoothly across calibrated desktop, laptop, tablet, and smartphone silhouettes.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Seamless Across Devices',
        overlaySubtitle: 'Desktop · Laptop · Tablet · Mobile',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: 'Iconic Product Lineup Finale',
        component: 'MultiDeviceFinalReveal',
        durationSec: 4.5,
        websiteElements: ['4-Device Studio Lineup', 'Project Title', 'Website URL'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription:
          'Composed keynote finale showcasing the complete responsive product family and website URL.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'behance-case-study') {
    rawScenes = [
      {
        name: 'Behance Case Study Cover',
        component: 'CinematicProjectIntro',
        durationSec: 3,
        websiteElements: ['Case Study Header', 'Project Domain', 'Brand Palette'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription:
          'Introduces the portfolio case study with clean chapter index metadata, project name, and brand palette accents.',
        transition: 'editorial-curtain',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: meta.siteName,
        overlaySubtitle: `Portfolio Case Study · ${meta.domain}`,
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Grid System & Wireframe Breakdown',
        component: 'WebsiteBuildReveal',
        durationSec: 5.5,
        websiteElements: ['12-Column Grid', 'Wireframe Blocks', 'Live Homepage'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription:
          'Stylized reconstruction showing the underlying layout grid and wireframe modules snapping into the finished homepage design.',
        transition: 'cinematic-wipe',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: '01 / Design Architecture',
        overlaySubtitle: 'Stylized wireframe-to-UI system breakdown',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Visual Identity & Type Scale',
        component: 'TypographyAnimation',
        durationSec: 5,
        websiteElements: [
          'Color Tokens',
          analysis?.typography.headingFont || 'Heading Typeface',
          analysis?.typography.bodyFont || 'Body Typeface',
        ],
        cameraMovement: 'parallax-drift',
        easing: 'expo-out',
        animationDescription:
          'Displays extracted brand color tokens and heading/body typography specimens as crisp Behance presentation cards.',
        transition: 'slide-push',
        backgroundStyle: 'dark-studio',
        overlayTitle: '02 / Visual System',
        overlaySubtitle: `${analysis?.typography.headingFont || 'Typography'} & Brand Tokens`,
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Interactive UI & Section Scroll',
        component: 'WebsiteScroll',
        durationSec: 6.5,
        websiteElements: ['Full-Page Captures', ...(analysis?.cardTitles.slice(0, 2) || ['Feature Cards'])],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription:
          'Scrolls methodically through the complete page layout, spotlighting visual hierarchy and section rhythm.',
        transition: 'zoom-through',
        backgroundStyle: 'dark-studio',
        overlayTitle: '03 / Page Architecture',
        overlaySubtitle: meta.keySection?.title || 'End-to-end UX flow',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.08,
        scrollEndPct: 0.94,
      },
      {
        name: 'Multi-Breakpoint Proof',
        component: 'ResponsiveShowcase',
        durationSec: 5.5,
        websiteElements: ['Desktop', 'Tablet', 'Smartphone'],
        cameraMovement: 'pan-right',
        easing: 'expo-out',
        animationDescription:
          'Aligns real desktop, tablet, and mobile layouts side by side to prove cross-device visual consistency.',
        transition: 'blur-morph',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: '04 / Responsive Execution',
        overlaySubtitle: 'Desktop · Tablet · Mobile',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Portfolio Hero Spread',
        component: 'MultiDeviceFinalReveal',
        durationSec: 4.5,
        websiteElements: ['4-Device Case Study Hero', 'Project URL'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription:
          'Closes with a signature Behance multi-device spread displaying the project title and live URL.',
        transition: 'cross-dissolve',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'cinematic-dark') {
    rawScenes = [
      {
        name: 'Low-Key Dark Studio Opening',
        component: 'CinematicProjectIntro',
        durationSec: 3.5,
        websiteElements: ['Luminous Title', 'Shadow Depth', 'Brand Rim Light'],
        cameraMovement: 'dolly-in',
        easing: 'quint-out',
        animationDescription:
          'Emerges from deep studio shadow with subtle directional rim lighting illuminating the website title and domain.',
        transition: 'blur-morph',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Dark Aperture Homepage Reveal',
        component: 'ImageMaskReveal',
        durationSec: 5.5,
        websiteElements: ['Desktop Hero', 'Optical Aperture Mask'],
        cameraMovement: 'orbital-tilt',
        easing: 'quint-out',
        animationDescription:
          'Widescreen cinematic aperture slowly expands to reveal the glowing homepage in rich studio contrast.',
        transition: 'cinematic-wipe',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: 'Cinematic Homepage Debut',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Dramatic Interface Close-Up',
        component: 'UIComponentHighlight',
        durationSec: 5,
        websiteElements: ['Elevated UI Detail', meta.primaryCta, 'Specular Edge Glow'],
        cameraMovement: 'parallax-drift',
        easing: 'expo-out',
        animationDescription:
          'Pushes tightly onto key interface cards and typography with moody studio depth and subtle luminous edges.',
        transition: 'blur-morph',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: 'Precision Craft',
        overlaySubtitle: meta.primaryCta,
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
        highlightFocus: { label: meta.primaryCta, xPct: 0.5, yPct: 0.36, widthPct: 0.48, heightPct: 0.34 },
      },
      {
        name: 'Atmospheric Full-Page Pan',
        component: 'WebsiteScroll',
        durationSec: 6.5,
        websiteElements: ['Full-Page Captures', 'Content Sections'],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription:
          'Glides smoothly through the entire page under calibrated low-key studio lighting.',
        transition: 'zoom-through',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Immersive Storytelling',
        overlaySubtitle: meta.keySection?.title || 'Complete Website Journey',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.08,
        scrollEndPct: 0.94,
      },
      {
        name: 'Shadow-Lit Responsive Sweep',
        component: 'DeviceTransition',
        durationSec: 5,
        websiteElements: ['Desktop', 'Laptop', 'Tablet', 'Smartphone'],
        cameraMovement: 'pan-left',
        easing: 'quint-out',
        animationDescription:
          'Sweeps dramatically across dark anodized hardware frames displaying each responsive breakpoint.',
        transition: 'cross-dissolve',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: 'Multi-Screen Presence',
        overlaySubtitle: 'Desktop · Laptop · Tablet · Mobile',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: 'Dark Studio Hero Pull-Back',
        component: 'MultiDeviceFinalReveal',
        durationSec: 4.5,
        websiteElements: ['Rim-Lit 4-Device Ensemble', 'Project Name', 'URL'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription:
          'Slow dramatic pull-back revealing the full rim-lit device ensemble and closing brand lockup.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'corporate-clean') {
    rawScenes = [
      {
        name: 'Executive Brand Introduction',
        component: 'CinematicProjectIntro',
        durationSec: 3,
        websiteElements: ['Company Name', 'Brand Gradient', 'Domain'],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription:
          'Clean, authoritative title sequence built on the website brand palette and crisp executive typography.',
        transition: 'slide-push',
        backgroundStyle: 'brand-gradient',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.tagline.slice(0, 72),
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Structured Homepage Overview',
        component: 'HeroSectionReveal',
        durationSec: 5.5,
        websiteElements: ['Desktop Hero', 'Value Proposition', meta.primaryCta],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription:
          'Presents the above-the-fold hero with calm studio framing so headlines, navigation, and CTAs read clearly.',
        transition: 'cross-dissolve',
        backgroundStyle: 'brand-gradient',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: 'Digital Experience Overview',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Core Solutions & Feature Highlight',
        component: 'UIComponentHighlight',
        durationSec: 5.5,
        websiteElements: ['Key Feature Cards', meta.primaryCta, 'Navigation'],
        cameraMovement: 'static',
        easing: 'expo-out',
        animationDescription:
          'Cleanly spotlights primary navigation and value-driving UI modules with composed executive restraint.',
        transition: 'slide-push',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.keySection?.title || 'Core Capabilities',
        overlaySubtitle: meta.primaryCta,
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
        highlightFocus: { label: meta.primaryCta, xPct: 0.5, yPct: 0.38, widthPct: 0.52, heightPct: 0.36 },
      },
      {
        name: 'Guided Page Walkthrough',
        component: 'WebsiteScroll',
        durationSec: 6.5,
        websiteElements: ['Full-Page Captures', 'Sections', 'Footer'],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription:
          'Steady vertical walkthrough across every page section from hero through social proof and footer.',
        transition: 'cross-dissolve',
        backgroundStyle: 'brand-gradient',
        overlayTitle: 'Complete Customer Journey',
        overlaySubtitle: `${analysis?.sections.length || 4} structured website sections`,
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.08,
        scrollEndPct: 0.94,
      },
      {
        name: 'Cross-Device Accessibility Showcase',
        component: 'ResponsiveShowcase',
        durationSec: 5,
        websiteElements: ['Desktop', 'Tablet', 'Smartphone'],
        cameraMovement: 'pan-right',
        easing: 'cubic-in-out',
        animationDescription:
          'Demonstrates reliable layout clarity across desktop, tablet, and smartphone viewports.',
        transition: 'cross-dissolve',
        backgroundStyle: 'brand-gradient',
        overlayTitle: 'Consistent Across Every Screen',
        overlaySubtitle: 'Desktop · Tablet · Mobile',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Executive Closing Lockup',
        component: 'MultiDeviceFinalReveal',
        durationSec: 4.5,
        websiteElements: ['Multi-Device Showcase', 'Company Title', 'Website URL'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription:
          'Composed multi-device closing tableau presenting the organization title and live website address.',
        transition: 'cross-dissolve',
        backgroundStyle: 'brand-gradient',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'luxury-brand') {
    rawScenes = [
      {
        name: 'Haute Editorial Monogram Intro',
        component: 'CinematicProjectIntro',
        durationSec: 3.5,
        websiteElements: ['Bespoke Title', 'Refined Hairline Rules', 'Domain'],
        cameraMovement: 'dolly-in',
        easing: 'quint-out',
        animationDescription:
          'Poised opening title emerging through warm gallery lighting with deliberate spacing and refined typography.',
        transition: 'editorial-curtain',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
      {
        name: 'Bespoke Palette & Type Specimen',
        component: 'TypographyAnimation',
        durationSec: 5,
        websiteElements: ['Signature Swatches', analysis?.typography.headingFont || 'Editorial Serif'],
        cameraMovement: 'static',
        easing: 'quint-out',
        animationDescription:
          'Showcases the website’s curated color palette and display typography with museum-grade calm.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: analysis?.typography.headingFont || meta.siteName,
        overlaySubtitle: 'Curated Identity & Craft',
        sfxCue: 'none',
        renderEngine: 'deterministic',
      },
      {
        name: 'Velvet Curtain Homepage Reveal',
        component: 'ImageMaskReveal',
        durationSec: 5.5,
        websiteElements: ['Homepage Hero', 'Editorial Aperture'],
        cameraMovement: 'dolly-in',
        easing: 'quint-out',
        animationDescription:
          'Slow geometric curtain opens onto the full homepage hero bathed in soft gallery contrast.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: 'Flagship Digital Presence',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Unhurried Editorial Scroll',
        component: 'WebsiteScroll',
        durationSec: 6.5,
        websiteElements: ['Full-Page Editorial Spreads', 'Imagery', 'Footer'],
        cameraMovement: 'parallax-drift',
        easing: 'cubic-in-out',
        animationDescription:
          'Graceful, unhurried glide through editorial imagery and storytelling sections down to the footer.',
        transition: 'blur-morph',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Timeless Composition',
        overlaySubtitle: 'Refined digital storytelling',
        sfxCue: 'none',
        renderEngine: 'deterministic',
        scrollStartPct: 0.06,
        scrollEndPct: 0.94,
      },
      {
        name: 'Poised Multi-Device Study',
        component: 'ResponsiveShowcase',
        durationSec: 5,
        websiteElements: ['Desktop', 'Tablet', 'Smartphone'],
        cameraMovement: 'pan-right',
        easing: 'quint-out',
        animationDescription:
          'Exhibits desktop, tablet, and smartphone editions in balanced studio proportion.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Bespoke Across Screens',
        overlaySubtitle: 'Desktop · Tablet · Mobile',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Signature Flagship Finale',
        component: 'MultiDeviceFinalReveal',
        durationSec: 4.5,
        websiteElements: ['4-Device Gallery Composition', 'Brand Lockup', 'URL'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription:
          'Graceful pull-back onto the multi-device flagship composition with understated closing typography.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'kinetic-typography') {
    rawScenes = [
      {
        name: 'Kinetic Display Hook',
        component: 'KineticTypographyHook',
        durationSec: 3.5,
        websiteElements: ['Kinetic Headline', 'Live Website Teaser'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'Staggered word-mask typography fires open with a diagonal teaser reveal of the live site.',
        transition: 'diagonal-wipe',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.heroHeadline.slice(0, 48),
        overlaySubtitle: meta.domain,
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Split-Screen Narrative Drive',
        component: 'SplitScreenEditorial',
        durationSec: 5.5,
        websiteElements: ['Section Architecture', 'Full-Bleed Scroll'],
        cameraMovement: 'pan-right',
        easing: 'expo-out',
        animationDescription: 'Dual-column split-screen syncs section callouts with live website scroll momentum.',
        transition: 'match-cut-zoom',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.tagline.slice(0, 72),
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
        scrollStartPct: 0.04,
        scrollEndPct: 0.62,
      },
      {
        name: 'Exploded Component Anatomy',
        component: 'ExplodedUiLayers',
        durationSec: 5.5,
        websiteElements: ['Header Band', 'Hero Layer', 'Content Layer'],
        cameraMovement: 'orbital-tilt',
        easing: 'smooth-spring',
        animationDescription: 'Real homepage layers separate in 3D space and snap back together cleanly.',
        transition: 'split-reveal',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'Modular Craft',
        overlaySubtitle: 'Layered UI architecture in motion',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Responsive Momentum',
        component: 'ResponsiveShowcase',
        durationSec: 5.5,
        websiteElements: ['Desktop', 'Tablet', 'Mobile'],
        cameraMovement: 'pan-left',
        easing: 'expo-out',
        animationDescription: 'Cross-device responsive staging across native screen proportions.',
        transition: 'diagonal-wipe',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Built For Every Screen',
        overlaySubtitle: 'Desktop · Tablet · Mobile',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: 'Closing Kinetic Lockup',
        component: 'MultiDeviceFinalReveal',
        durationSec: 5,
        websiteElements: ['4-Device Studio Finale', 'Domain'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Decisive multi-device sign-off with high-contrast brand lockup.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'digital-blueprint') {
    rawScenes = [
      {
        name: 'Blueprint Coordinate Init',
        component: 'DigitalBlueprintReveal',
        durationSec: 5.5,
        websiteElements: ['12-Col CAD Grid', 'Wireframe Scan', 'Live Homepage'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'Animated coordinate grid and technical wireframe sweep diagonally into the live site.',
        transition: 'diagonal-wipe',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: meta.siteName,
        overlaySubtitle: 'Precision Digital Blueprint',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Exploded Structural Layers',
        component: 'ExplodedUiLayers',
        durationSec: 6,
        websiteElements: ['Header', 'Hero', 'Content Architecture'],
        cameraMovement: 'orbital-tilt',
        easing: 'quint-out',
        animationDescription: 'Separates the real interface into annotated blueprint layers before reassembly.',
        transition: 'cinematic-wipe',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'System Architecture',
        overlaySubtitle: 'Navigation · Hero · Content Blocks',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Full-Page Technical Scan',
        component: 'WebsiteScroll',
        durationSec: 7,
        websiteElements: ['Full-Page Segments', 'Sections'],
        cameraMovement: 'static',
        easing: 'cubic-in-out',
        animationDescription: 'Calibrated vertical scroll traversing every captured page section.',
        transition: 'slide-push',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'End-to-End Layout Flow',
        overlaySubtitle: meta.keySection?.title || 'Complete vertical cadence',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.06,
        scrollEndPct: 0.94,
      },
      {
        name: 'Bento Design System Spec',
        component: 'BentoGridShowcase',
        durationSec: 6,
        websiteElements: ['Desktop', 'Mobile', 'Brand Tokens'],
        cameraMovement: 'parallax-drift',
        easing: 'expo-out',
        animationDescription: 'Modular bento spec sheet pairing desktop, mobile, and extracted visual tokens.',
        transition: 'editorial-curtain',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'Visual Specification',
        overlaySubtitle: `${analysis?.typography.headingFont || 'Typography'} & Palette`,
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Multi-Device Blueprint Finale',
        component: 'MultiDeviceFinalReveal',
        durationSec: 5.5,
        websiteElements: ['4-Device Blueprint Spread', 'URL'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Architectural four-device closing presentation with domain lockup.',
        transition: 'cross-dissolve',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'futuristic-tech') {
    rawScenes = [
      {
        name: 'Kinetic Tech Hook',
        component: 'KineticTypographyHook',
        durationSec: 4,
        websiteElements: ['Kinetic Display Type', 'Live Teaser'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'High-contrast futuristic opening hook revealing the live website behind a diagonal wipe.',
        transition: 'circular-iris',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.tagline.slice(0, 72),
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Circular Iris Spotlight',
        component: 'CircularSpotlightReveal',
        durationSec: 6,
        websiteElements: ['Studio Hardware', 'Circular Aperture'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'Sculpted circular iris opens onto the full homepage hero under volumetric rim lighting.',
        transition: 'diagonal-wipe',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: meta.heroHeadline.slice(0, 52),
        overlaySubtitle: 'Next-Generation Digital Experience',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Exploded 3D UI Dissection',
        component: 'ExplodedUiLayers',
        durationSec: 6.5,
        websiteElements: ['Header', 'Hero Viewport', 'Feature Modules'],
        cameraMovement: 'orbital-tilt',
        easing: 'smooth-spring',
        animationDescription: 'Real homepage splits cleanly into hovering depth planes before reassembling.',
        transition: 'match-cut-zoom',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'Spatial Interface Layers',
        overlaySubtitle: 'Precision component engineering',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Parallax Floating Modules',
        component: 'ParallaxFloatingCards',
        durationSec: 6.5,
        websiteElements: ['Desktop Frame', 'Floating Crops', 'Mobile Frame'],
        cameraMovement: 'parallax-drift',
        easing: 'cubic-in-out',
        animationDescription: 'Layered floating UI cards drift smoothly at multi-depth parallax velocities.',
        transition: 'slide-push',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: 'Depth & Responsiveness',
        overlaySubtitle: meta.keySection?.title || 'Multi-layer UI showcase',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: 'Multi-Viewport Sync',
        component: 'ResponsiveShowcase',
        durationSec: 6,
        websiteElements: ['Desktop', 'Tablet', 'Smartphone'],
        cameraMovement: 'pan-right',
        easing: 'expo-out',
        animationDescription: 'Synchronized multi-viewport showcase across every captured device.',
        transition: 'cross-dissolve',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: 'Cross-Platform Precision',
        overlaySubtitle: 'Desktop · Tablet · Mobile',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Futuristic Studio Finale',
        component: 'MultiDeviceFinalReveal',
        durationSec: 6,
        websiteElements: ['4-Device Studio Ensemble', 'Domain'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Sculpted multi-device studio finale with brand glow and URL lockup.',
        transition: 'cross-dissolve',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'minimal-white-studio') {
    rawScenes = [
      {
        name: 'Daylight Gallery Opening',
        component: 'BrandIdentityReveal',
        durationSec: 5,
        websiteElements: ['Brand Swatches', 'Typography Scale', 'Live Preview'],
        cameraMovement: 'static',
        easing: 'quint-out',
        animationDescription: 'Pure daylight gallery presentation of extracted colors, typography, and live hero.',
        transition: 'cross-dissolve',
        backgroundStyle: 'swiss-light',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
      {
        name: 'Clean Daylight Hero',
        component: 'CircularSpotlightReveal',
        durationSec: 5.5,
        websiteElements: ['Frameless Homepage', 'Contact Shadow'],
        cameraMovement: 'dolly-in',
        easing: 'quint-out',
        animationDescription: 'Smooth aperture opens onto the crisp website resting on a bright studio cyclorama.',
        transition: 'editorial-curtain',
        backgroundStyle: 'swiss-light',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: meta.tagline.slice(0, 72),
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Split-Screen White Gallery',
        component: 'SplitScreenEditorial',
        durationSec: 6.5,
        websiteElements: ['Section Architecture', 'Full-Page Scroll'],
        cameraMovement: 'static',
        easing: 'cubic-in-out',
        animationDescription: 'Balanced white-space editorial column paired with serene vertical website scrolling.',
        transition: 'cross-dissolve',
        backgroundStyle: 'swiss-light',
        overlayTitle: 'Editorial Clarity',
        overlaySubtitle: 'Full-page visual rhythm',
        sfxCue: 'none',
        renderEngine: 'deterministic',
        scrollStartPct: 0.05,
        scrollEndPct: 0.9,
      },
      {
        name: 'Bento Light System',
        component: 'BentoGridShowcase',
        durationSec: 6.5,
        websiteElements: ['Desktop', 'Mobile', 'Brand Tokens'],
        cameraMovement: 'static',
        easing: 'quint-out',
        animationDescription: 'Clean white bento arrangement showcasing desktop, mobile, and design system tokens.',
        transition: 'cross-dissolve',
        backgroundStyle: 'swiss-light',
        overlayTitle: 'Cohesive System',
        overlaySubtitle: 'Desktop & Mobile Harmony',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Serene Multi-Device Finale',
        component: 'MultiDeviceFinalReveal',
        durationSec: 6.5,
        websiteElements: ['Multi-Device White Cyclorama', 'URL'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Pure daylight multi-device hero tableau with refined closing lockup.',
        transition: 'cross-dissolve',
        backgroundStyle: 'swiss-light',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'dark-premium-studio') {
    rawScenes = [
      {
        name: 'Dark Studio Opening',
        component: 'CinematicProjectIntro',
        durationSec: 4,
        websiteElements: ['Luminous Brand Title', 'Matte Stage'],
        cameraMovement: 'dolly-in',
        easing: 'quint-out',
        animationDescription: 'Matte charcoal opening title illuminated by subtle brand rim light.',
        transition: 'circular-iris',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Studio Spotlight Hero',
        component: 'CircularSpotlightReveal',
        durationSec: 6.5,
        websiteElements: ['Titanium Display', 'Live Homepage'],
        cameraMovement: 'dolly-in',
        easing: 'quint-out',
        animationDescription: 'Circular iris spotlight reveals the titanium-framed desktop homepage.',
        transition: 'diagonal-wipe',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: 'Flagship Interface',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Floating Spatial Planes',
        component: 'ParallaxFloatingCards',
        durationSec: 6.5,
        websiteElements: ['Center Hardware', 'Parallax Section Cards'],
        cameraMovement: 'parallax-drift',
        easing: 'cubic-in-out',
        animationDescription: 'Layered dark-studio interface planes gliding in calibrated spatial parallax.',
        transition: 'blur-morph',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Crafted Depth',
        overlaySubtitle: meta.keySection?.title || 'Multi-layer UI exploration',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: 'Smooth Dark Full-Page Glide',
        component: 'WebsiteScroll',
        durationSec: 7,
        websiteElements: ['Full-Page Segments'],
        cameraMovement: 'dolly-in',
        easing: 'cubic-in-out',
        animationDescription: 'Silky vertical scroll across every captured website section.',
        transition: 'slide-push',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Seamless Experience',
        overlaySubtitle: 'Header to footer walkthrough',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
        scrollStartPct: 0.08,
        scrollEndPct: 0.94,
      },
      {
        name: 'Hardware Breakpoint Handoff',
        component: 'DeviceTransition',
        durationSec: 5.5,
        websiteElements: ['Desktop', 'Laptop', 'Tablet', 'Smartphone'],
        cameraMovement: 'pan-left',
        easing: 'quint-out',
        animationDescription: 'Graceful titanium hardware handoff across every captured breakpoint.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Adaptive Craft',
        overlaySubtitle: 'Every device, considered',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: 'Flagship Dark Studio Finale',
        component: 'MultiDeviceFinalReveal',
        durationSec: 5.5,
        websiteElements: ['4-Device Studio Hero', 'URL'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Poised four-device closing pull-back with signature domain lockup.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'exploded-ui') {
    rawScenes = [
      {
        name: 'Kinetic Architecture Hook',
        component: 'KineticTypographyHook',
        durationSec: 4,
        websiteElements: ['Display Hook', 'Live Website Crop'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'Opens with kinetic typography and a diagonally cropped preview of the live UI.',
        transition: 'diagonal-wipe',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: meta.siteName,
        overlaySubtitle: 'UI Component Anatomy',
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Exploded UI Layer Dissection',
        component: 'ExplodedUiLayers',
        durationSec: 8,
        websiteElements: ['Header Bar', 'Hero Viewport', 'Content Architecture'],
        cameraMovement: 'orbital-tilt',
        easing: 'smooth-spring',
        animationDescription: 'Real homepage separates into 3 annotated 3D layers before snapping seamlessly back together.',
        transition: 'split-reveal',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'Modular UI Layers',
        overlaySubtitle: 'Deconstructed & unified in 3D perspective',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Bento Component System',
        component: 'BentoGridShowcase',
        durationSec: 6.5,
        websiteElements: ['Desktop', 'Mobile', 'Brand Palette', 'Type'],
        cameraMovement: 'parallax-drift',
        easing: 'expo-out',
        animationDescription: 'Modular bento showcase presenting desktop, mobile, and extracted design tokens.',
        transition: 'slide-push',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Design System Tokens',
        overlaySubtitle: analysis?.typography.headingFont || 'Typography & Color',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'UI Close-Up Focus',
        component: 'UIComponentHighlight',
        durationSec: 6,
        websiteElements: ['Interactive CTA', meta.primaryCta, 'Cards'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'Magnified focus on real interface cards, typography, and primary calls-to-action.',
        transition: 'diagonal-wipe',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'Interaction Details',
        overlaySubtitle: meta.primaryCta,
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Parallax Spatial Showcase',
        component: 'ParallaxFloatingCards',
        durationSec: 5.5,
        websiteElements: ['Desktop', 'Mobile', 'Section Crops'],
        cameraMovement: 'parallax-drift',
        easing: 'cubic-in-out',
        animationDescription: 'Floating website modules drifting at layered parallax speeds.',
        transition: 'cross-dissolve',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'Multi-Viewport System',
        overlaySubtitle: 'Consistent spatial hierarchy',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: 'Complete Multi-Device Sign-Off',
        component: 'MultiDeviceFinalReveal',
        durationSec: 5,
        websiteElements: ['4-Device Studio Hero', 'Domain'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Studio four-device hero composition with clean closing domain lockup.',
        transition: 'cross-dissolve',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'creative-split-screen') {
    rawScenes = [
      {
        name: 'Split-Screen Title Hook',
        component: 'KineticTypographyHook',
        durationSec: 4.5,
        websiteElements: ['Editorial Type', 'Live Teaser'],
        cameraMovement: 'static',
        easing: 'expo-out',
        animationDescription: 'Asymmetric split opening pairing kinetic headline with live homepage teaser.',
        transition: 'split-reveal',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Editorial Narrative & Live Scroll',
        component: 'SplitScreenEditorial',
        durationSec: 7.5,
        websiteElements: ['Page Architecture Index', 'Full-Bleed Scroll'],
        cameraMovement: 'static',
        easing: 'cubic-in-out',
        animationDescription: 'Left column indexes real detected sections while right panel glides down the real page.',
        transition: 'slide-push',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.heroHeadline.slice(0, 52),
        overlaySubtitle: meta.tagline.slice(0, 72),
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
        scrollStartPct: 0.02,
        scrollEndPct: 0.55,
      },
      {
        name: 'Brand System Split',
        component: 'BrandIdentityReveal',
        durationSec: 6.5,
        websiteElements: ['Extracted Palette', 'Typography Specimen', 'Live Site'],
        cameraMovement: 'parallax-drift',
        easing: 'expo-out',
        animationDescription: 'Showcases extracted color swatches and display type alongside the real interface.',
        transition: 'editorial-curtain',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Visual Identity',
        overlaySubtitle: analysis?.typography.headingFont || 'Color & Type',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Lower Sections Split Exploration',
        component: 'SplitScreenEditorial',
        durationSec: 6.5,
        websiteElements: ['Content Sections', 'Footer Flow'],
        cameraMovement: 'static',
        easing: 'cubic-in-out',
        animationDescription: 'Continues vertical exploration from mid-page features down through the footer.',
        transition: 'diagonal-wipe',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.keySection?.title || 'Deep Dive',
        overlaySubtitle: 'Complete user journey',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.52,
        scrollEndPct: 0.98,
      },
      {
        name: 'Responsive Split Proof',
        component: 'ResponsiveShowcase',
        durationSec: 5,
        websiteElements: ['Desktop', 'Tablet', 'Smartphone'],
        cameraMovement: 'pan-right',
        easing: 'quint-out',
        animationDescription: 'Aligns native desktop, tablet, and mobile captures in balanced proportion.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Responsive Harmony',
        overlaySubtitle: 'Desktop · Tablet · Mobile',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Closing Studio Spread',
        component: 'MultiDeviceFinalReveal',
        durationSec: 5,
        websiteElements: ['4-Device Tableau', 'Domain'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Balanced multi-device closing tableau with domain signature.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'bento-grid-showcase') {
    rawScenes = [
      {
        name: 'Bento Hero Assembly',
        component: 'BentoGridShowcase',
        durationSec: 6.5,
        websiteElements: ['Desktop Tile', 'Mobile Tile', 'Brand Swatches', 'Type Tile'],
        cameraMovement: 'dolly-in',
        easing: 'smooth-spring',
        animationDescription: 'Modular bento tiles spring cleanly into frame uniting desktop, mobile, and brand tokens.',
        transition: 'slide-push',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.tagline.slice(0, 72),
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Full-Page Hero Spotlight',
        component: 'HeroSectionReveal',
        durationSec: 5.5,
        websiteElements: ['Desktop Hero', meta.primaryCta],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'Expands from the bento grid into a full-resolution hero showcase.',
        transition: 'diagonal-wipe',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: 'Flagship Landing Experience',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Smooth Vertical Flow',
        component: 'WebsiteScroll',
        durationSec: 6.5,
        websiteElements: ['Full-Page Segments'],
        cameraMovement: 'parallax-drift',
        easing: 'cubic-in-out',
        animationDescription: 'Fluid full-page vertical scroll through all captured page sections.',
        transition: 'blur-morph',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Page Architecture',
        overlaySubtitle: meta.keySection?.title || 'Seamless UX journey',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.06,
        scrollEndPct: 0.94,
      },
      {
        name: 'Floating Parallax Details',
        component: 'ParallaxFloatingCards',
        durationSec: 6,
        websiteElements: ['Desktop', 'Mobile', 'Section Cards'],
        cameraMovement: 'parallax-drift',
        easing: 'expo-out',
        animationDescription: 'Layered UI planes drift smoothly across desktop and mobile captures.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Responsive Craft',
        overlaySubtitle: 'Desktop · Laptop · Mobile',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Multi-Device Studio Finale',
        component: 'MultiDeviceFinalReveal',
        durationSec: 5.5,
        websiteElements: ['4-Device Studio Hero', 'URL'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Clean multi-device finale with closing domain signature.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'brand-to-website') {
    rawScenes = [
      {
        name: 'Brand Identity Monograph',
        component: 'BrandIdentityReveal',
        durationSec: 6.5,
        websiteElements: ['Extracted Palette Spectrum', 'Font Scale', 'Live Preview'],
        cameraMovement: 'dolly-in',
        easing: 'quint-out',
        animationDescription: 'Expands the website’s real brand color spectrum and typography specimen into the live hero.',
        transition: 'editorial-curtain',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: 'From Brand Identity to Digital Experience',
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: 'Digital Blueprint Translation',
        component: 'DigitalBlueprintReveal',
        durationSec: 6,
        websiteElements: ['Grid System', 'Wireframe', 'Live Homepage'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'Translates brand geometry into structured layout grids and live website pixels.',
        transition: 'diagonal-wipe',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'Grid & Proportion',
        overlaySubtitle: meta.heroHeadline.slice(0, 56),
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: 'Split-Screen Brand Storytelling',
        component: 'SplitScreenEditorial',
        durationSec: 6.5,
        websiteElements: ['Section Architecture', 'Full-Page Scroll'],
        cameraMovement: 'static',
        easing: 'cubic-in-out',
        animationDescription: 'Pairs editorial narrative with continuous scrolling through the real website.',
        transition: 'blur-morph',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Visual Storytelling',
        overlaySubtitle: meta.tagline.slice(0, 72),
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.08,
        scrollEndPct: 0.88,
      },
      {
        name: 'Bento Identity System',
        component: 'BentoGridShowcase',
        durationSec: 6,
        websiteElements: ['Desktop', 'Mobile', 'Color Swatches'],
        cameraMovement: 'parallax-drift',
        easing: 'expo-out',
        animationDescription: 'Unifies desktop, mobile, and brand identity tokens in one structured bento frame.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Unified Brand System',
        overlaySubtitle: analysis?.typography.headingFont || 'Cohesive across screens',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Responsive Brand Proof',
        component: 'ResponsiveShowcase',
        durationSec: 5,
        websiteElements: ['Desktop', 'Tablet', 'Smartphone'],
        cameraMovement: 'pan-right',
        easing: 'quint-out',
        animationDescription: 'Displays brand consistency across desktop, tablet, and smartphone captures.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: 'Every Viewport',
        overlaySubtitle: 'Desktop · Tablet · Mobile',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Signature Brand Finale',
        component: 'MultiDeviceFinalReveal',
        durationSec: 5,
        websiteElements: ['4-Device Studio Ensemble', 'URL'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Closing multi-device flagship composition with brand signature and domain.',
        transition: 'cross-dissolve',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else if (styleId === 'complete-creative-portfolio') {
    // Signature 8-Beat 40-Second Director Arc (3 + 5 + 6 + 6 + 7 + 5 + 4 + 4 = 40s)
    rawScenes = [
      {
        name: '01 · Visual Opening Hook',
        component: 'KineticTypographyHook',
        durationSec: 3,
        websiteElements: ['Kinetic Headline', 'Live Website Teaser'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'Immediate kinetic typography hook with diagonally masked live homepage teaser.',
        transition: 'diagonal-wipe',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'deep-swell',
        renderEngine: 'deterministic',
      },
      {
        name: '02 · Brand Identity Introduction',
        component: 'BrandIdentityReveal',
        durationSec: 5,
        websiteElements: ['Brand Color Spectrum', 'Typography System', 'Live Preview'],
        cameraMovement: 'parallax-drift',
        easing: 'expo-out',
        animationDescription: 'Reveals extracted brand color spectrum, heading/body fonts, and live visual personality.',
        transition: 'editorial-curtain',
        backgroundStyle: 'dark-studio',
        overlayTitle: analysis?.typography.headingFont || 'Visual Identity',
        overlaySubtitle: meta.tagline.slice(0, 72),
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: '03 · Website Construction Reveal',
        component: 'DigitalBlueprintReveal',
        durationSec: 6,
        websiteElements: ['Blueprint Grid', 'Wireframe Architecture', 'Live Homepage'],
        cameraMovement: 'dolly-in',
        easing: 'quint-out',
        animationDescription: 'Animated blueprint grid and wireframe layout sweep cleanly into the real captured website.',
        transition: 'circular-iris',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'Digital Architecture',
        overlaySubtitle: 'From structured grid to live pixels',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
      },
      {
        name: '04 · Homepage Hero Spotlight',
        component: 'CircularSpotlightReveal',
        durationSec: 6,
        websiteElements: ['Studio Hardware Display', 'Above-the-Fold Hero'],
        cameraMovement: 'dolly-in',
        easing: 'expo-out',
        animationDescription: 'Circular studio spotlight reveals the full-resolution desktop homepage hero.',
        transition: 'split-reveal',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: meta.primaryCta,
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: '05 · Pages, Sections & Live Flow',
        component: 'SplitScreenEditorial',
        durationSec: 7,
        websiteElements: ['Section Architecture', 'Full-Page Scroll'],
        cameraMovement: 'static',
        easing: 'cubic-in-out',
        animationDescription: 'Coordinated split-screen walks through real website sections from hero to footer.',
        transition: 'match-cut-zoom',
        backgroundStyle: 'dark-studio',
        overlayTitle: meta.keySection?.title || 'Full-Page Storytelling',
        overlaySubtitle: `${analysis?.sections.length || 4} real sections explored`,
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
        scrollStartPct: 0.08,
        scrollEndPct: 0.94,
      },
      {
        name: '06 · Exploded UI & Design Details',
        component: 'ExplodedUiLayers',
        durationSec: 5,
        websiteElements: ['Header Layer', 'Hero Layer', 'Content Layer'],
        cameraMovement: 'orbital-tilt',
        easing: 'smooth-spring',
        animationDescription: 'Deconstructs the real interface into floating 3D layers with callouts, then snaps back cleanly.',
        transition: 'slide-push',
        backgroundStyle: 'obsidian-grid',
        overlayTitle: 'Crafted UI Layers',
        overlaySubtitle: 'Modular design system anatomy',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: '07 · Responsive Multi-Device Proof',
        component: 'BentoGridShowcase',
        durationSec: 4,
        websiteElements: ['Desktop', 'Mobile', 'Design System Tokens'],
        cameraMovement: 'pan-right',
        easing: 'expo-out',
        animationDescription: 'Bento showcase uniting real Desktop and Mobile captures with authentic brand tokens.',
        transition: 'cross-dissolve',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: 'Responsive Transformation',
        overlaySubtitle: 'Desktop · Tablet · Mobile',
        sfxCue: 'subtle-whoosh',
        renderEngine: 'deterministic',
      },
      {
        name: '08 · Multi-Device Studio Finale',
        component: 'MultiDeviceFinalReveal',
        durationSec: 4,
        websiteElements: ['4-Device Studio Hero', 'Brand Lockup', 'Website URL'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Flagship multi-device closing composition with refined project title and live URL.',
        transition: 'cross-dissolve',
        backgroundStyle: 'cinematic-glow',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  } else {
    // minimal-editorial (Swiss Editorial)
    rawScenes = [
      {
        name: 'Swiss Editorial Cover',
        component: 'CinematicProjectIntro',
        durationSec: 3.5,
        websiteElements: ['Editorial Index', 'Hairline Rules', 'Title'],
        cameraMovement: 'static',
        easing: 'quint-out',
        animationDescription: 'Clean bone-white Swiss grid cover with disciplined typography and hairline rules.',
        transition: 'editorial-curtain',
        backgroundStyle: 'swiss-light',
        overlayTitle: meta.siteName,
        overlaySubtitle: `01 / ${meta.domain}`,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
      {
        name: 'Typography & Grid Specimen',
        component: 'BrandIdentityReveal',
        durationSec: 5,
        websiteElements: ['Swiss Grid', 'Brand Swatches', 'Type Scale'],
        cameraMovement: 'static',
        easing: 'expo-out',
        animationDescription: 'Presents brand color chips and primary typefaces within minimalist Swiss columns.',
        transition: 'editorial-curtain',
        backgroundStyle: 'swiss-light',
        overlayTitle: analysis?.typography.headingFont || 'Typography',
        overlaySubtitle: 'Visual Identity & Proportion',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Split-Screen Swiss Editorial',
        component: 'SplitScreenEditorial',
        durationSec: 6.5,
        websiteElements: ['Section Architecture', 'Homepage Scroll'],
        cameraMovement: 'static',
        easing: 'cubic-in-out',
        animationDescription: 'Asymmetric Swiss grid layout pairing disciplined commentary with live website scrolling.',
        transition: 'slide-push',
        backgroundStyle: 'swiss-light',
        overlayTitle: meta.heroHeadline.slice(0, 56),
        overlaySubtitle: 'Editorial Composition',
        sfxCue: 'shutter-reveal',
        renderEngine: 'deterministic',
        scrollStartPct: 0.04,
        scrollEndPct: 0.72,
      },
      {
        name: 'Measured Page Scroll',
        component: 'WebsiteScroll',
        durationSec: 5.5,
        websiteElements: ['Full-Page Segments'],
        cameraMovement: 'static',
        easing: 'cubic-in-out',
        animationDescription: 'Unrushed vertical exploration of the full page framed by fine editorial borders.',
        transition: 'editorial-curtain',
        backgroundStyle: 'swiss-light',
        overlayTitle: 'Content Rhythm',
        overlaySubtitle: 'Full-page editorial cadence',
        sfxCue: 'none',
        renderEngine: 'deterministic',
        scrollStartPct: 0.12,
        scrollEndPct: 0.96,
      },
      {
        name: 'Responsive Study',
        component: 'ResponsiveShowcase',
        durationSec: 5,
        websiteElements: ['Desktop', 'Tablet', 'Mobile'],
        cameraMovement: 'pan-right',
        easing: 'quint-out',
        animationDescription: 'Clean side-by-side responsive proportions across desktop, tablet, and smartphone.',
        transition: 'cross-dissolve',
        backgroundStyle: 'swiss-light',
        overlayTitle: 'Responsive Balance',
        overlaySubtitle: 'Desktop · Tablet · Mobile',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'Minimal Closing Tableau',
        component: 'MultiDeviceFinalReveal',
        durationSec: 4.5,
        websiteElements: ['Multi-Device Ensemble', 'Editorial Lockup'],
        cameraMovement: 'dolly-out',
        easing: 'quint-out',
        animationDescription: 'Balanced final multi-device spread with quiet closing typography.',
        transition: 'cross-dissolve',
        backgroundStyle: 'swiss-light',
        overlayTitle: meta.siteName,
        overlaySubtitle: meta.domain,
        sfxCue: 'minimal-chime',
        renderEngine: 'deterministic',
      },
    ];
  }

  // Optional sceneCount customization (preserve first intro and last finale cleanly;
  // keep Morph Pro's canonical 6-scene choreography intact)
  const desiredCount =
    styleId === 'cinematic-responsive-morph-pro'
      ? rawScenes.length
      : typeof options?.sceneCount === 'number' && Number.isFinite(options.sceneCount)
        ? Math.max(3, Math.min(8, Math.round(options.sceneCount)))
        : rawScenes.length;

  let adjustedRaw = rawScenes.slice();
  if (desiredCount < adjustedRaw.length) {
    const first = adjustedRaw[0];
    const last = adjustedRaw[adjustedRaw.length - 1];
    const middle = adjustedRaw.slice(1, adjustedRaw.length - 1).slice(0, desiredCount - 2);
    adjustedRaw = [first, ...middle, last];
  } else if (desiredCount > adjustedRaw.length) {
    const extraTemplates: Array<Omit<VideoScene, 'id' | 'sceneNumber'>> = [
      {
        name: 'Brand Palette & Typography Study',
        component: 'TypographyAnimation',
        durationSec: 4.5,
        websiteElements: ['Brand Swatches', analysis?.typography.headingFont || 'Display Type'],
        cameraMovement: 'parallax-drift',
        easing: 'expo-out',
        animationDescription:
          'Presents extracted brand colors and heading typography in refined editorial balance.',
        transition: 'slide-push',
        backgroundStyle: bg,
        overlayTitle: analysis?.typography.headingFont || 'Design System',
        overlaySubtitle: 'Palette & Typography',
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
      },
      {
        name: 'UI Component Detail Spotlight',
        component: 'UIComponentHighlight',
        durationSec: 4.5,
        websiteElements: ['UI Cards', meta.primaryCta, 'Navigation'],
        cameraMovement: 'orbital-tilt',
        easing: 'expo-out',
        animationDescription:
          'Spotlights interactive UI modules and calls-to-action with elevated depth.',
        transition: 'zoom-through',
        backgroundStyle: bg,
        overlayTitle: meta.keySection?.title || 'Interface Details',
        overlaySubtitle: meta.primaryCta,
        sfxCue: 'glass-tap',
        renderEngine: 'deterministic',
        highlightFocus: { label: meta.primaryCta, xPct: 0.5, yPct: 0.4, widthPct: 0.5, heightPct: 0.35 },
      },
    ];
    let extraIdx = 0;
    while (adjustedRaw.length < desiredCount) {
      const insertAt = Math.max(1, adjustedRaw.length - 1);
      adjustedRaw.splice(insertAt, 0, extraTemplates[extraIdx % extraTemplates.length]);
      extraIdx += 1;
    }
  }

  const intensity = options?.animationIntensity || 'balanced';
  const cameraPref = options?.cameraPreference || 'auto';

  const scenes: VideoScene[] = adjustedRaw.map((s, idx) => {
    let cameraMovement = s.cameraMovement;
    let easing = s.easing;
    if (cameraPref !== 'auto') {
      cameraMovement = cameraPref;
    } else if (intensity === 'subtle') {
      if (cameraMovement === 'orbital-tilt') cameraMovement = 'dolly-in';
      easing = 'cubic-in-out';
    } else if (intensity === 'dynamic') {
      if (cameraMovement === 'static' && idx > 0 && idx < adjustedRaw.length - 1) {
        cameraMovement = idx % 2 === 0 ? 'parallax-drift' : 'orbital-tilt';
      }
      if (easing === 'cubic-in-out') easing = 'expo-out';
    }

    return {
      ...s,
      id: makeSceneId(styleId, idx),
      sceneNumber: idx + 1,
      cameraMovement,
      easing,
      backgroundStyle: s.backgroundStyle || bg,
    };
  });

  return scaleScenesToDuration(scenes, targetDurationSec);
}

export function getTotalDurationSec(scenes: VideoScene[]): number {
  const sum = scenes.reduce((acc, s) => acc + Math.max(1, Number(s.durationSec) || 1), 0);
  return Math.round(sum * 10) / 10;
}

export function scaleScenesToDuration(
  scenes: VideoScene[],
  targetDurationSec: number
): VideoScene[] {
  if (scenes.length === 0) return [];
  const safeTarget = Math.max(5, Math.min(180, Math.round(targetDurationSec * 10) / 10));
  const currentTotal = getTotalDurationSec(scenes);
  if (Math.abs(currentTotal - safeTarget) < 0.05) {
    return scenes.map((s, idx) => ({ ...s, sceneNumber: idx + 1 }));
  }

  const ratio = safeTarget / Math.max(0.1, currentTotal);
  const avgPerScene = safeTarget / scenes.length;
  const minPerScene =
    avgPerScene < 1.5
      ? 1.0
      : avgPerScene < 2
        ? 1.2
        : 1.5;

  const scaled = scenes.map((s) => ({
    ...s,
    durationSec: Math.max(minPerScene, Math.round(s.durationSec * ratio * 10) / 10),
  }));

  // Adjust longest scenes in 0.1s increments so total matches targetDurationSec exactly to 0.1s
  let safety = 40;
  while (safety-- > 0) {
    const scaledSum = getTotalDurationSec(scaled);
    const diff = Math.round((safeTarget - scaledSum) * 10) / 10;
    if (Math.abs(diff) < 0.09) break;
    const step = diff > 0 ? 0.1 : -0.1;
    let targetIdx = -1;
    let bestDur = diff > 0 ? -1 : -1;
    for (let i = 0; i < scaled.length; i++) {
      if (step < 0 && scaled[i].durationSec - 0.1 < minPerScene - 1e-6) continue;
      if (scaled[i].durationSec > bestDur) {
        bestDur = scaled[i].durationSec;
        targetIdx = i;
      }
    }
    if (targetIdx === -1) break;
    scaled[targetIdx].durationSec = Math.round((scaled[targetIdx].durationSec + step) * 10) / 10;
  }

  return scaled.map((s, idx) => ({ ...s, sceneNumber: idx + 1 }));
}

export function reorderScenes(
  scenes: VideoScene[],
  fromIndex: number,
  toIndex: number
): VideoScene[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= scenes.length ||
    toIndex >= scenes.length ||
    fromIndex === toIndex
  ) {
    return scenes;
  }
  const next = [...scenes];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next.map((s, idx) => ({ ...s, sceneNumber: idx + 1 }));
}

export function removeSceneById(scenes: VideoScene[], sceneId: string): VideoScene[] {
  if (scenes.length <= 1) return scenes;
  return scenes
    .filter((s) => s.id !== sceneId)
    .map((s, idx) => ({ ...s, sceneNumber: idx + 1 }));
}

export function addSceneToStoryboard(
  scenes: VideoScene[],
  analysis: WebsiteAnalysis | null,
  styleId: VideoStylePresetId
): VideoScene[] {
  const meta = getFallbackSiteMeta(analysis);
  const bg =
    VIDEO_STYLE_PRESETS.find((p) => p.id === styleId)?.defaultBackground || 'dark-studio';
  const newScene: VideoScene = {
    id: makeSceneId('custom', scenes.length),
    sceneNumber: scenes.length + 1,
    name: `Feature Spotlight ${scenes.length + 1}`,
    component: 'UIComponentHighlight',
    durationSec: 4.5,
    websiteElements: ['Captured Interface', meta.primaryCta],
    cameraMovement: 'dolly-in',
    easing: 'expo-out',
    animationDescription: 'Highlights an additional interface region with smooth camera push-in.',
    transition: 'cross-dissolve',
    backgroundStyle: bg,
    overlayTitle: meta.keySection?.title || meta.siteName,
    overlaySubtitle: 'Interactive Interface Spotlight',
    sfxCue: 'glass-tap',
    renderEngine: 'deterministic',
    highlightFocus: { label: 'Feature Detail', xPct: 0.5, yPct: 0.45, widthPct: 0.5, heightPct: 0.35 },
  };
  return [...scenes, newScene].map((s, idx) => ({ ...s, sceneNumber: idx + 1 }));
}

const REGEN_COMPONENT_CYCLE: MotionComponentId[] = [
  'KineticTypographyHook',
  'BrandIdentityReveal',
  'DigitalBlueprintReveal',
  'ExplodedUiLayers',
  'SplitScreenEditorial',
  'BentoGridShowcase',
  'ParallaxFloatingCards',
  'CircularSpotlightReveal',
  'WebsiteBuildReveal',
  'HeroSectionReveal',
  'ImageMaskReveal',
  'UIComponentHighlight',
  'WebsiteScroll',
  'TypographyAnimation',
  'DeviceTransition',
  'ResponsiveShowcase',
];

const REGEN_CAMERA_CYCLE: CameraMovementId[] = [
  'dolly-in',
  'parallax-drift',
  'orbital-tilt',
  'dolly-out',
  'pan-right',
  'pan-left',
];

const REGEN_TRANSITION_CYCLE: TransitionTypeId[] = [
  'diagonal-wipe',
  'circular-iris',
  'split-reveal',
  'match-cut-zoom',
  'cinematic-wipe',
  'zoom-through',
  'blur-morph',
  'editorial-curtain',
  'slide-push',
  'cross-dissolve',
];

/**
 * Mode D (Creative Remix) deterministic generator:
 * Produces a genuinely distinct creative direction (different template architecture,
 * opening hook, scene components, backgrounds, and transitions) seeded by `creativeSeed`
 * so users always get fresh agency concepts even when offline or without an AI key.
 */
export function buildCreativeRemixStoryboard(params: {
  currentStyleId: VideoStylePresetId;
  analysis: WebsiteAnalysis | null;
  targetDurationSec: number;
  fallbackName: string;
  fallbackUrl: string;
  creativeSeed: number;
  creativeLevel?: CreativeLevel;
  options?: StoryboardCustomizationOptions;
}): {
  stylePreset: VideoStylePresetId;
  scenes: VideoScene[];
  concept: CreativeDirectionConcept;
} {
  const candidates = VIDEO_STYLE_PRESETS.filter((p) => p.id !== params.currentStyleId);
  const idx = Math.abs(Math.round(params.creativeSeed)) % candidates.length;
  const chosen = candidates[idx] || VIDEO_STYLE_PRESETS[0];

  const baseScenes = buildStoryboardForStyle(
    chosen.id,
    params.analysis,
    params.targetDurationSec,
    params.fallbackName,
    params.fallbackUrl,
    params.options
  );

  // Rotate transitions & cameras subtly by seed so even repeated remixes stay original
  const remixedScenes = baseScenes.map((scene, sIdx) => {
    const tr =
      REGEN_TRANSITION_CYCLE[(Math.abs(params.creativeSeed) + sIdx * 3) % REGEN_TRANSITION_CYCLE.length];
    return {
      ...scene,
      transition: sIdx === baseScenes.length - 1 ? 'cross-dissolve' : tr,
    };
  });

  const concept: CreativeDirectionConcept = {
    industry: params.analysis?.visualTone === 'editorial-light'
      ? 'Editorial & Creative Studio'
      : params.analysis?.visualTone === 'dark-tech'
        ? 'Technology & Digital Product'
        : 'Modern Digital Brand',
    targetAudience: 'Design-conscious visitors, clients & stakeholders',
    visualLanguage: chosen.cinematicDirection,
    openingHook: `${remixedScenes[0]?.name || chosen.name} (${remixedScenes[0]?.component})`,
    storytellingArc: remixedScenes.map((s) => s.name).join(' → '),
    typographyDirection: `${params.analysis?.typography?.headingFont || 'Display Sans'} · ${chosen.animationStyle}`,
    backgroundTreatment: chosen.lightingStyle,
    transitionLanguage: chosen.pacingProfile,
    pacingStrategy: `${params.creativeLevel || 'extra-creative'} · ${params.targetDurationSec}s (${remixedScenes.length} scenes)`,
    recommendedTemplateId: chosen.id,
    reasoning: `Creative Remix #${params.creativeSeed} reimagined the presentation in "${chosen.name}" style (${chosen.animationStyle}), replacing the previous scene structure and visual pacing.`,
    generatedAt: Date.now(),
    mode: 'creative-remix' as CreativeGenerationMode,
  };

  return {
    stylePreset: chosen.id,
    scenes: remixedScenes,
    concept,
  };
}

/**
 * Regenerates ONE scene creatively (cycling component, camera, transition, and focus)
 * without rebuilding or altering the rest of the timeline.
 */
export function regenerateSingleScene(
  scenes: VideoScene[],
  sceneId: string,
  analysis: WebsiteAnalysis | null
): VideoScene[] {
  const meta = getFallbackSiteMeta(analysis);
  return scenes.map((scene) => {
    if (scene.id !== sceneId) return scene;

    const compIdx = REGEN_COMPONENT_CYCLE.indexOf(scene.component);
    const nextComp =
      scene.sceneNumber === 1
        ? scene.component === 'CinematicProjectIntro'
          ? 'ImageMaskReveal'
          : 'CinematicProjectIntro'
        : scene.sceneNumber === scenes.length
          ? scene.component === 'MultiDeviceFinalReveal'
            ? 'ResponsiveShowcase'
            : 'MultiDeviceFinalReveal'
          : REGEN_COMPONENT_CYCLE[(compIdx + 1) % REGEN_COMPONENT_CYCLE.length];

    const camIdx = REGEN_CAMERA_CYCLE.indexOf(scene.cameraMovement);
    const nextCam = REGEN_CAMERA_CYCLE[(camIdx + 1) % REGEN_CAMERA_CYCLE.length];

    const trIdx = REGEN_TRANSITION_CYCLE.indexOf(scene.transition);
    const nextTrans = REGEN_TRANSITION_CYCLE[(trIdx + 1) % REGEN_TRANSITION_CYCLE.length];

    const compMeta = MOTION_COMPONENT_CATALOG.find((c) => c.id === nextComp);
    return {
      ...scene,
      name: compMeta ? compMeta.label : scene.name,
      component: nextComp,
      cameraMovement: nextCam,
      transition: nextTrans,
      animationDescription:
        compMeta?.description || `Refreshed creative angle with ${nextCam} camera motion.`,
      overlayTitle:
        nextComp === 'TypographyAnimation'
          ? analysis?.typography.headingFont || meta.siteName
          : scene.overlayTitle || meta.siteName,
      veoStatus: 'idle',
      veoClipUrl: undefined,
      veoError: undefined,
    };
  });
}

export interface ActiveTimelineFrame {
  sceneIndex: number;
  scene: VideoScene;
  sceneStartSec: number;
  sceneEndSec: number;
  localTimeSec: number;
  localProgress: number; // 0..1
  previousScene: VideoScene | null;
  transitionProgress: number; // 0..1 (1 = transition finished)
  inTransition: boolean;
}

export const TRANSITION_DURATION_SEC = 0.55;

export function resolveActiveSceneAtTime(
  scenes: VideoScene[],
  timeSec: number
): ActiveTimelineFrame | null {
  if (scenes.length === 0) return null;
  const total = getTotalDurationSec(scenes);
  const clamped = Math.max(0, Math.min(total, timeSec));

  let cursor = 0;
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const start = cursor;
    const end = cursor + Math.max(0.5, scene.durationSec);
    if (clamped < end || i === scenes.length - 1) {
      const localTimeSec = Math.max(0, Math.min(scene.durationSec, clamped - start));
      const localProgress = Math.max(0, Math.min(1, localTimeSec / Math.max(0.1, scene.durationSec)));
      const transDur = Math.min(TRANSITION_DURATION_SEC, scene.durationSec * 0.35);
      const inTransition = i > 0 && localTimeSec < transDur;
      const transitionProgress = inTransition
        ? Math.max(0, Math.min(1, localTimeSec / Math.max(0.05, transDur)))
        : 1;
      return {
        sceneIndex: i,
        scene,
        sceneStartSec: start,
        sceneEndSec: end,
        localTimeSec,
        localProgress,
        previousScene: i > 0 ? scenes[i - 1] : null,
        transitionProgress,
        inTransition,
      };
    }
    cursor = end;
  }
  return null;
}

export interface SegmentCompositeSlice {
  segmentIndex: number;
  srcY: number;
  srcHeight: number;
  destYFraction: number; // 0..1 of visible viewport height
  destHeightFraction: number; // 0..1 of visible viewport height
}

/**
 * Pure multi-segment compositor math for long full-page screenshots (>4000px).
 * Given ordered vertical segments (each <= 4000x4000), computes ONLY the visible
 * source slice(s) intersecting [scrollY, scrollY + visibleHeight] so rendering NEVER
 * flattens a multi-part screenshot into an oversized bitmap.
 */
export function computeMultiSegmentVisibleSlices(
  segments: Array<Pick<ScreenshotSegment, 'width' | 'height' | 'offsetY'>>,
  scrollY: number,
  visibleHeight: number
): SegmentCompositeSlice[] {
  if (segments.length === 0 || visibleHeight <= 0) return [];
  const totalHeight = segments.reduce((acc, s) => acc + s.height, 0);
  const maxScroll = Math.max(0, totalHeight - visibleHeight);
  const clampedScrollY = Math.max(0, Math.min(maxScroll, scrollY));
  const viewBottom = clampedScrollY + visibleHeight;

  const slices: SegmentCompositeSlice[] = [];
  let runningY = 0;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const segTop = typeof seg.offsetY === 'number' ? seg.offsetY : runningY;
    const segBottom = segTop + seg.height;
    runningY = segBottom;

    const overlapTop = Math.max(clampedScrollY, segTop);
    const overlapBottom = Math.min(viewBottom, segBottom);
    const overlapH = overlapBottom - overlapTop;
    if (overlapH <= 0.5) continue;

    slices.push({
      segmentIndex: i,
      srcY: overlapTop - segTop,
      srcHeight: overlapH,
      destYFraction: (overlapTop - clampedScrollY) / visibleHeight,
      destHeightFraction: overlapH / visibleHeight,
    });
  }

  return slices;
}

export function createInitialVideoState(
  analysis: WebsiteAnalysis | null = null,
  fallbackName = 'Website Project',
  fallbackUrl = ''
): VideoProjectState {
  const defaultStyle: VideoStylePresetId = 'complete-creative-portfolio';
  const defaultDuration = 40;
  return {
    stylePreset: defaultStyle,
    creationMode: 'auto',
    targetDurationSec: defaultDuration,
    resolution: '1080p',
    format: 'mp4',
    fps: 30,
    scenes: buildStoryboardForStyle(
      defaultStyle,
      analysis,
      defaultDuration,
      fallbackName,
      fallbackUrl
    ),
    analysis,
    audioTrack: null,
    sfxEnabled: true,
    storyboardSource: 'deterministic',
    lastRender: null,
    renderEngine: 'remotion-browser',
    language: 'en',
    showDescriptions: true,
    customHeadline: '',
    customSubheadline: '',
    generationEngine: 'google-flow',
    aiModel: 'gemini-omni-1.2-flash',
    sceneCount: 8,
    animationIntensity: 'balanced',
    cameraPreference: 'auto',
    audioPreference: 'ambient-sfx',
    customInstructions: '',
    googleFlowUrl: DEFAULT_GOOGLE_FLOW_URL,
    lastImportedVideoMeta: null,
    exportConfig: { ...DEFAULT_VIDEO_EXPORT_CONFIG },
    generationMode: 'template',
    creativeLevel: 'extra-creative',
    customCreativePrompt: '',
    creativeSeed: 1042,
    typographyStyle: 'auto',
    motionSpeed: 'normal',
    sceneComplexity: 'cinematic',
    deviceComposition: 'auto',
    creativeConcept: null,
    morphProConfig: { ...DEFAULT_MORPH_PRO_CONFIG },
    soundDesign: {
      enabled: false,
      includeSynthAccents: true,
      accentIntensity: 0.55,
      fadeInSec: 0.45,
      fadeOutSec: 0.9,
      musicVolume: 0.65,
      silentExport: true,
    },
  };
}
