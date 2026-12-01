import JSZip from 'jszip';
import {
  ALL_CUSTOMIZABLE_PROPERTIES,
  ALLOWED_TEMPLATE_DEPENDENCIES,
  INSTALLED_REMOTION_VERSION,
  MOCKUP_STUDIO_APP_VERSION,
  MSTP_SCHEMA_VERSION,
  SUPPORTED_SCHEMA_MAJOR,
  type CustomizablePropertyId,
  type DeclarativeTemplateConfig,
  type ParsedMstpPackage,
  type SecurityScanFinding,
  type TemplateAnimationConfig,
  type TemplateAspectRatio,
  type TemplateBinaryAsset,
  type TemplateCompatibilityReport,
  type TemplateManifest,
  type TemplateSourceFile,
  type TemplateStoryboardDefinition,
  type TemplateStoryboardSceneSpec,
  type TemplateValidationIssue,
  type TemplateValidationReport,
  type UniversalAssetBindingKey,
} from '../types/customTemplate';
import {
  VIDEO_RESOLUTIONS,
  type AnimationIntensity,
  type CameraMovementId,
  type EasingCurveId,
  type MotionComponentId,
  type MotionSpeedId,
  type SceneBackgroundStyle,
  type SfxCueId,
  type TransitionTypeId,
  type TypographyStyleId,
  type VideoResolutionPresetId,
  type VideoStylePresetId,
} from '../types/video';
import type { DeviceKind } from '../types/mockup';

export const MSTP_SECURITY_LIMITS = {
  MAX_PACKAGE_BYTES: 25 * 1024 * 1024, // 25 MB compressed ZIP or JSON
  MAX_UNCOMPRESSED_BYTES: 40 * 1024 * 1024, // 40 MB total uncompressed
  MAX_SINGLE_FILE_BYTES: 10 * 1024 * 1024, // 10 MB per extracted file
  MAX_FILE_COUNT: 120,
  MAX_COMPRESSION_RATIO: 80,
  MIN_BYTES_FOR_RATIO_CHECK: 2 * 1024 * 1024,
} as const;

export const ALLOWED_MOTION_COMPONENTS = new Set<MotionComponentId>([
  'CinematicProjectIntro',
  'WebsiteBuildReveal',
  'HeroSectionReveal',
  'TypographyAnimation',
  'WebsiteScroll',
  'ImageMaskReveal',
  'DeviceTransition',
  'ResponsiveShowcase',
  'UIComponentHighlight',
  'MultiDeviceFinalReveal',
  'KineticTypographyHook',
  'BrandIdentityReveal',
  'ExplodedUiLayers',
  'SplitScreenEditorial',
  'BentoGridShowcase',
  'DigitalBlueprintReveal',
  'ParallaxFloatingCards',
  'CircularSpotlightReveal',
]);

export const ALLOWED_CAMERA_MOVEMENTS = new Set<CameraMovementId>([
  'static',
  'dolly-in',
  'dolly-out',
  'pan-left',
  'pan-right',
  'parallax-drift',
  'orbital-tilt',
]);

export const ALLOWED_TRANSITIONS = new Set<TransitionTypeId>([
  'cross-dissolve',
  'cinematic-wipe',
  'zoom-through',
  'slide-push',
  'editorial-curtain',
  'blur-morph',
  'diagonal-wipe',
  'circular-iris',
  'match-cut-zoom',
  'split-reveal',
]);

export const ALLOWED_EASINGS = new Set<EasingCurveId>([
  'expo-out',
  'cubic-in-out',
  'quint-out',
  'smooth-spring',
]);

export const ALLOWED_BACKGROUNDS = new Set<SceneBackgroundStyle>([
  'dark-studio',
  'brand-gradient',
  'swiss-light',
  'obsidian-grid',
  'cinematic-glow',
]);

export const ALLOWED_SFX_CUES = new Set<SfxCueId>([
  'none',
  'subtle-whoosh',
  'glass-tap',
  'shutter-reveal',
  'deep-swell',
  'minimal-chime',
]);

export const ALLOWED_STYLE_PRESETS = new Set<VideoStylePresetId>([
  'cinematic-responsive-morph-pro',
  'minimal-editorial',
  'apple-product',
  'build-reveal',
  'agency-portfolio',
  'behance-case-study',
  'cinematic-tech',
  'cinematic-dark',
  'luxury-brand',
  'kinetic-typography',
  'responsive-transform',
  'digital-blueprint',
  'corporate-clean',
  'futuristic-tech',
  'minimal-white-studio',
  'dark-premium-studio',
  'exploded-ui',
  'creative-split-screen',
  'bento-grid-showcase',
  'brand-to-website',
  'complete-creative-portfolio',
  'premium-showcase',
]);

const ALLOWED_CATEGORIES = new Set([
  'cinematic',
  'editorial',
  'creative-agency',
  'technology',
  'luxury',
  'corporate',
  'architecture',
  'minimal',
  'responsive-design',
]);

const ALLOWED_ASPECT_RATIOS = new Set<TemplateAspectRatio>(['16:9', '9:16', '1:1']);
const ALLOWED_DEVICES = new Set<DeviceKind>(['desktop', 'laptop', 'tablet', 'smartphone']);
const ALLOWED_FPS = new Set([24, 30, 60]);
const ALLOWED_MOTION_SPEEDS = new Set<MotionSpeedId>(['slow', 'normal', 'snappy']);
const ALLOWED_INTENSITIES = new Set<AnimationIntensity>(['subtle', 'balanced', 'dynamic']);
const ALLOWED_TYPOGRAPHY_STYLES = new Set<TypographyStyleId>([
  'auto',
  'swiss-grotesk',
  'editorial-serif',
  'tech-mono',
  'bold-display',
]);
const ALLOWED_CUSTOMIZABLE_SET = new Set<string>(ALL_CUSTOMIZABLE_PROPERTIES);
const ALLOWED_DEPENDENCY_SET = new Set<string>(ALLOWED_TEMPLATE_DEPENDENCIES);
const ALLOWED_ASSET_BINDING_KEYS = new Set<UniversalAssetBindingKey>([
  'websiteName',
  'websiteUrl',
  'brandLogo',
  'brandColors',
  'typography',
  'desktopScreenshot',
  'laptopScreenshot',
  'tabletScreenshot',
  'mobileScreenshot',
  'fullPageScreenshots',
  'screenshotSegments',
  'heroSection',
  'websitePageTitles',
  'websiteSections',
  'creativeReferenceImages',
  'backgroundMusic',
  'soundEffects',
  'projectMetadata',
]);

const ALLOWED_STATIC_EXTENSIONS = new Set([
  '.json',
  '.md',
  '.txt',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.svg',
  '.woff2',
  '.woff',
  '.ttf',
  '.otf',
  '.mp3',
  '.wav',
  '.ogg',
]);

const ALLOWED_ADVANCED_CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.css']);

const TEMPLATE_ID_REGEX = /^[a-z0-9][a-z0-9-_]{2,63}$/;
const SEMVER_REGEX = /^(\d+)\.(\d+)\.(\d+)(?:-[a-zA-Z0-9.-]+)?$/;
const HEX_OR_RGBA_REGEX = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*[0-9.]+)?\s*\))$/i;

function getFileExtension(path: string): string {
  const lower = path.toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot >= 0 ? lower.slice(dot) : '';
}

function getMimeTypeForExt(ext: string): string {
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.svg':
      return 'image/svg+xml';
    case '.woff2':
      return 'font/woff2';
    case '.woff':
      return 'font/woff';
    case '.ttf':
      return 'font/ttf';
    case '.otf':
      return 'font/otf';
    case '.mp3':
      return 'audio/mpeg';
    case '.wav':
      return 'audio/wav';
    case '.ogg':
      return 'audio/ogg';
    default:
      return 'application/octet-stream';
  }
}

/**
 * Prevents zip-slip / path traversal attacks and invalid archive entry paths.
 */
export function isSafePackagePath(entryPath: string): boolean {
  if (!entryPath || typeof entryPath !== 'string') return false;
  if (entryPath.includes('\0') || entryPath.includes('\\')) return false;
  if (entryPath.startsWith('/') || entryPath.startsWith('~')) return false;
  if (/^[a-zA-Z]:/.test(entryPath)) return false;
  if (/[\x00-\x1f\x7f]/.test(entryPath)) return false;

  const segments = entryPath.split('/');
  for (const seg of segments) {
    if (seg === '..' || seg === '.') return false;
  }
  return true;
}

/**
 * Strips scripts, foreignObject, event handlers, javascript: URIs, and remote URLs from SVG assets.
 */
export function sanitizeSvgMarkup(rawSvg: string): {
  sanitized: string;
  modified: boolean;
  removedReasons: string[];
} {
  let result = rawSvg;
  const removedReasons: string[] = [];

  const stripPattern = (regex: RegExp, reason: string, replacement = '') => {
    const next = result.replace(regex, replacement);
    if (next !== result) {
      removedReasons.push(reason);
      result = next;
    }
  };

  stripPattern(/<script\b[\s\S]*?<\/script\s*>/gi, 'Removed <script> element');
  stripPattern(/<script\b[^>]*\/?>/gi, 'Removed self-closing <script> tag');
  stripPattern(/<foreignObject\b[\s\S]*?<\/foreignObject\s*>/gi, 'Removed <foreignObject> element');
  stripPattern(/<(iframe|object|embed|applet|meta|link)\b[\s\S]*?(?:<\/\1\s*>|\/>|>)/gi, 'Removed active embedded element');
  stripPattern(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, 'Removed inline event handler attribute');
  stripPattern(
    /(href|xlink:href|src)\s*=\s*["']\s*(?:javascript:|vbscript:|data:text\/html|https?:\/\/)[^"']*["']/gi,
    'Removed unsafe or remote URI reference',
    ''
  );
  stripPattern(/url\(\s*['"]?\s*https?:\/\/[^)]*\)/gi, 'Removed remote CSS url() reference', 'none');

  return {
    sanitized: result,
    modified: removedReasons.length > 0,
    removedReasons,
  };
}

/**
 * Semver range compatibility checker supporting exact, ^, ~, >=, <=, and *.
 */
export function checkSemverCompatibility(rangeExpression: string, currentVersion: string): boolean {
  if (!rangeExpression || typeof rangeExpression !== 'string') return false;
  const trimmed = rangeExpression.trim();
  if (trimmed === '*' || trimmed === 'any') return true;

  const curMatch = currentVersion.trim().match(SEMVER_REGEX);
  if (!curMatch) return false;
  const cur = [Number(curMatch[1]), Number(curMatch[2]), Number(curMatch[3])];

  const cmp = (a: number[], b: number[]): number => {
    if (a[0] !== b[0]) return a[0] - b[0];
    if (a[1] !== b[1]) return a[1] - b[1];
    return a[2] - b[2];
  };

  const parts = trimmed.split(/\s+/).filter(Boolean);
  for (const part of parts) {
    const opMatch = part.match(/^(\^|~|>=|<=|>|<|=)?(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
    if (!opMatch) return false;
    const op = opMatch[1] || '=';
    const target = [
      Number(opMatch[2]),
      opMatch[3] !== undefined ? Number(opMatch[3]) : 0,
      opMatch[4] !== undefined ? Number(opMatch[4]) : 0,
    ];

    if (op === '^') {
      if (cmp(cur, target) < 0) return false;
      if (target[0] > 0 && cur[0] !== target[0]) return false;
      if (target[0] === 0 && cur[0] === 0 && cur[1] !== target[1]) return false;
    } else if (op === '~') {
      if (cmp(cur, target) < 0) return false;
      if (cur[0] !== target[0] || cur[1] !== target[1]) return false;
    } else if (op === '>=') {
      if (cmp(cur, target) < 0) return false;
    } else if (op === '<=') {
      if (cmp(cur, target) > 0) return false;
    } else if (op === '>') {
      if (cmp(cur, target) <= 0) return false;
    } else if (op === '<') {
      if (cmp(cur, target) >= 0) return false;
    } else {
      if (cmp(cur, target) !== 0) return false;
    }
  }
  return true;
}

/**
 * Static security scanner for Type B Advanced Remotion source files.
 * Never executes code — inspects imports and dangerous browser/Node APIs for developer review.
 */
export function scanAdvancedSourceCode(filePath: string, code: string): SecurityScanFinding[] {
  const findings: SecurityScanFinding[] = [];

  const rules: Array<{
    regex: RegExp;
    severity: 'error' | 'warning';
    code: string;
    message: string;
  }> = [
    {
      regex: /\beval\s*\(/g,
      severity: 'error',
      code: 'FORBIDDEN_EVAL',
      message: 'Dynamic eval() execution is strictly prohibited in custom templates.',
    },
    {
      regex: /\bnew\s+Function\s*\(/g,
      severity: 'error',
      code: 'FORBIDDEN_NEW_FUNCTION',
      message: 'Dynamic new Function() code compilation is strictly prohibited.',
    },
    {
      regex: /\b(?:fetch|XMLHttpRequest|WebSocket|navigator\.sendBeacon)\b/g,
      severity: 'error',
      code: 'FORBIDDEN_NETWORK_API',
      message: 'Unauthorized network requests are blocked inside Remotion template code.',
    },
    {
      regex: /\b(?:document\.cookie|localStorage|sessionStorage|indexedDB)\b/g,
      severity: 'error',
      code: 'FORBIDDEN_STORAGE_ACCESS',
      message: 'Direct access to cookies, browser storage, or session state is prohibited.',
    },
    {
      regex: /\b(?:process\.env|child_process|fs\.|require\s*\()/g,
      severity: 'error',
      code: 'FORBIDDEN_NODE_API',
      message: 'Node.js environment, filesystem, or shell access is prohibited in templates.',
    },
    {
      regex: /\b(?:dangerouslySetInnerHTML|innerHTML|outerHTML|document\.write)\b/g,
      severity: 'error',
      code: 'FORBIDDEN_RAW_HTML',
      message: 'Raw HTML injection APIs are prohibited to prevent XSS.',
    },
    {
      regex: /\b(?:window\.open|window\.location|top\.location)\b/g,
      severity: 'error',
      code: 'FORBIDDEN_NAVIGATION',
      message: 'Popup or window navigation calls are prohibited in video templates.',
    },
    {
      regex: /\b(?:firebase|getAuth|gapi|accessToken|OAuth)\b/g,
      severity: 'error',
      code: 'FORBIDDEN_CREDENTIAL_ACCESS',
      message: 'Templates must not access Firebase, OAuth tokens, or authentication state.',
    },
    {
      regex: /\bimport\s*\(/g,
      severity: 'error',
      code: 'FORBIDDEN_DYNAMIC_IMPORT',
      message: 'Dynamic import() expressions are prohibited in imported template code.',
    },
    {
      regex: /https?:\/\/[^\s"'`)]+/gi,
      severity: 'warning',
      code: 'REMOTE_URL_IN_SOURCE',
      message: 'External URL literal detected in source code; verify no remote assets are fetched at render time.',
    },
  ];

  for (const rule of rules) {
    if (rule.regex.test(code)) {
      findings.push({
        severity: rule.severity,
        code: rule.code,
        filePath,
        message: rule.message,
      });
    }
  }

  // Validate ES import specifiers against allowlist (relative './' or '../' imports are permitted inside src/)
  const importRegex = /(?:import|export)\s+(?:[^'"]*from\s+)?['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = importRegex.exec(code)) !== null) {
    const spec = match[1].trim();
    if (spec.startsWith('./') || spec.startsWith('../')) {
      if (spec.includes('..') && spec.split('../').length > 3) {
        findings.push({
          severity: 'error',
          code: 'SUSPICIOUS_RELATIVE_IMPORT',
          filePath,
          message: `Relative import "${spec}" traverses outside template src/ directory.`,
        });
      }
      continue;
    }
    const basePkg = spec.startsWith('@')
      ? spec.split('/').slice(0, 2).join('/')
      : spec.split('/')[0];
    if (!ALLOWED_DEPENDENCY_SET.has(basePkg)) {
      findings.push({
        severity: 'error',
        code: 'DISALLOWED_SOURCE_IMPORT',
        filePath,
        message: `Import "${spec}" uses package "${basePkg}" which is not in the approved template dependency allowlist (${ALLOWED_TEMPLATE_DEPENDENCIES.join(', ')}).`,
      });
    }
  }

  return findings;
}

/**
 * Recursively checks declarative JSON configs for unauthorized remote URLs.
 */
function findUnauthorizedRemoteUrls(value: unknown, path = 'root'): string[] {
  const hits: string[] = [];
  if (typeof value === 'string') {
    if (/^\s*https?:\/\//i.test(value)) {
      hits.push(`${path}: ${value.slice(0, 80)}`);
    }
    return hits;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => {
      hits.push(...findUnauthorizedRemoteUrls(item, `${path}[${idx}]`));
    });
    return hits;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      // Allow documentation/reference links inside README text or author metadata, block everywhere else
      if (k === 'authorUrl' || k === 'homepage') continue;
      hits.push(...findUnauthorizedRemoteUrls(v, `${path}.${k}`));
    }
  }
  return hits;
}

/**
 * Computes a deterministic fingerprint over all Type B source files (used to bind developer approval).
 */
export async function computeSourceFilesDigest(sourceFiles: TemplateSourceFile[]): Promise<string> {
  const canonical = [...sourceFiles]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((f) => `${f.path}\n${f.content}`)
    .join('\n---MSTP-FILE-BOUNDARY---\n');

  const bytes = new TextEncoder().encode(canonical);
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 = Math.imul(h1 ^ bytes[i], 0x01000193);
    h2 = Math.imul(h2 ^ bytes[i], 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function normalizeDefaultDeclarativeConfig(manifest: TemplateManifest): DeclarativeTemplateConfig {
  return {
    schemaVersion: manifest.schemaVersion || MSTP_SCHEMA_VERSION,
    templateId: manifest.templateId,
    creativeDirection: {
      conceptName: manifest.name,
      visualTone: manifest.description,
      pacingProfile: 'Calibrated cinematic transitions and smooth spring curves',
      recommendedIndustry: 'Websites · SaaS · Agencies',
      animationStyleLabel: `${manifest.category} custom motion`,
    },
    theme: {
      baseStylePreset: 'complete-creative-portfolio',
      isLightTheme: false,
      bgBase: '#07080D',
      bgSecondary: '#111420',
      surfaceColor: 'rgba(17, 20, 32, 0.92)',
      borderColor: 'rgba(255, 255, 255, 0.14)',
      textPrimary: '#F8FAFC',
      textMuted: '#94A3B8',
      accentColor: '#38BDF8',
      secondaryAccentColor: '#6366F1',
      showBlueprintGrid: false,
      showEditorialRules: true,
      showRadialGlow: true,
      frameStyle: 'metallic-bezel',
      frameRadiusPx: 16,
    },
    deviceLayout: {
      primaryDevice: 'desktop',
      featuredDevices: ['desktop', 'laptop', 'tablet', 'smartphone'],
      showDeviceFrames: true,
      showViewportLabels: true,
    },
    exportDefaults: {
      resolution: manifest.defaultResolution || '1080p',
      fps: manifest.defaultFps || 30,
      bitrateMbps: 20,
    },
  };
}

function normalizeDefaultAnimationConfig(manifest: TemplateManifest): TemplateAnimationConfig {
  return {
    schemaVersion: manifest.schemaVersion || MSTP_SCHEMA_VERSION,
    templateId: manifest.templateId,
    defaultMotionSpeed: 'normal',
    defaultAnimationIntensity: 'balanced',
    defaultTypographyStyle: 'auto',
    springConfig: { damping: 22, stiffness: 120, mass: 1 },
    transitionDurationSec: 0.45,
    showDescriptionsByDefault: true,
  };
}

function validateManifestObject(
  raw: unknown,
  errors: TemplateValidationIssue[],
  warnings: TemplateValidationIssue[]
): {
  manifest: TemplateManifest | null;
  schemaCompatible: boolean;
  appVersionCompatible: boolean;
  remotionVersionCompatible: boolean;
  dependenciesValid: boolean;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push({
      severity: 'error',
      code: 'INVALID_MANIFEST',
      message: 'manifest.json must be a valid JSON object.',
    });
    return {
      manifest: null,
      schemaCompatible: false,
      appVersionCompatible: false,
      remotionVersionCompatible: false,
      dependenciesValid: false,
    };
  }

  const m = raw as Record<string, unknown>;

  const templateId = typeof m.templateId === 'string' ? m.templateId.trim() : '';
  if (!TEMPLATE_ID_REGEX.test(templateId)) {
    errors.push({
      severity: 'error',
      code: 'INVALID_MANIFEST',
      field: 'templateId',
      message:
        'manifest.templateId must be 3-64 lowercase alphanumeric characters, hyphens, or underscores (e.g. "custom-swiss-editorial").',
    });
  }

  const name = typeof m.name === 'string' ? m.name.trim() : '';
  if (name.length < 2 || name.length > 80) {
    errors.push({
      severity: 'error',
      code: 'INVALID_MANIFEST',
      field: 'name',
      message: 'manifest.name is required (2–80 characters).',
    });
  }

  const author = typeof m.author === 'string' && m.author.trim().length > 0 ? m.author.trim().slice(0, 80) : '';
  if (!author) {
    errors.push({
      severity: 'error',
      code: 'INVALID_MANIFEST',
      field: 'author',
      message: 'manifest.author is required.',
    });
  }

  const version = typeof m.version === 'string' ? m.version.trim() : '';
  if (!SEMVER_REGEX.test(version)) {
    errors.push({
      severity: 'error',
      code: 'INVALID_MANIFEST',
      field: 'version',
      message: 'manifest.version must follow semantic versioning (e.g. "1.0.0").',
    });
  }

  const schemaVersion = typeof m.schemaVersion === 'string' ? m.schemaVersion.trim() : '';
  const schemaMatch = schemaVersion.match(SEMVER_REGEX);
  const schemaCompatible = Boolean(schemaMatch && Number(schemaMatch[1]) === SUPPORTED_SCHEMA_MAJOR);
  if (!schemaCompatible) {
    errors.push({
      severity: 'error',
      code: 'UNSUPPORTED_SCHEMA_VERSION',
      field: 'schemaVersion',
      message: `Unsupported schemaVersion "${schemaVersion || 'missing'}". This version of Mockup Studio supports MSTP schema v${SUPPORTED_SCHEMA_MAJOR}.x (current: ${MSTP_SCHEMA_VERSION}).`,
    });
  }

  const description = typeof m.description === 'string' ? m.description.trim() : '';
  if (description.length < 4 || description.length > 600) {
    errors.push({
      severity: 'error',
      code: 'INVALID_MANIFEST',
      field: 'description',
      message: 'manifest.description is required (4–600 characters).',
    });
  }

  const category = typeof m.category === 'string' ? m.category.trim() : '';
  if (!ALLOWED_CATEGORIES.has(category)) {
    errors.push({
      severity: 'error',
      code: 'INVALID_MANIFEST',
      field: 'category',
      message: `Invalid manifest.category "${category}". Allowed: ${Array.from(ALLOWED_CATEGORIES).join(', ')}.`,
    });
  }

  const templateType = m.templateType;
  if (templateType !== 'declarative' && templateType !== 'advanced-remotion') {
    errors.push({
      severity: 'error',
      code: 'INVALID_MANIFEST',
      field: 'templateType',
      message: 'manifest.templateType must be either "declarative" (Type A) or "advanced-remotion" (Type B).',
    });
  }

  const compatibleAppVersions =
    typeof m.compatibleAppVersions === 'string' ? m.compatibleAppVersions.trim() : '';
  const appVersionCompatible = checkSemverCompatibility(
    compatibleAppVersions,
    MOCKUP_STUDIO_APP_VERSION
  );
  if (!compatibleAppVersions || !appVersionCompatible) {
    errors.push({
      severity: 'error',
      code: 'INCOMPATIBLE_APP_VERSION',
      field: 'compatibleAppVersions',
      message: `Template requires Mockup Studio "${compatibleAppVersions || 'unspecified'}", but installed version is ${MOCKUP_STUDIO_APP_VERSION}.`,
    });
  }

  const compatibleRemotionVersions =
    typeof m.compatibleRemotionVersions === 'string' ? m.compatibleRemotionVersions.trim() : '';
  const remotionVersionCompatible = checkSemverCompatibility(
    compatibleRemotionVersions,
    INSTALLED_REMOTION_VERSION
  );
  if (!compatibleRemotionVersions || !remotionVersionCompatible) {
    errors.push({
      severity: 'error',
      code: 'INCOMPATIBLE_REMOTION_VERSION',
      field: 'compatibleRemotionVersions',
      message: `Template requires Remotion "${compatibleRemotionVersions || 'unspecified'}", but installed Remotion version is ${INSTALLED_REMOTION_VERSION}.`,
    });
  }

  const rawDeps = Array.isArray(m.dependencies) ? m.dependencies : [];
  const dependencies: string[] = [];
  let dependenciesValid = true;
  for (const dep of rawDeps) {
    if (typeof dep !== 'string' || !dep.trim()) continue;
    const cleanDep = dep.trim().split('@').length > 1 && !dep.startsWith('@')
      ? dep.trim().split('@')[0]
      : dep.trim();
    dependencies.push(cleanDep);
    if (!ALLOWED_DEPENDENCY_SET.has(cleanDep)) {
      dependenciesValid = false;
      errors.push({
        severity: 'error',
        code: 'DISALLOWED_DEPENDENCY',
        field: 'dependencies',
        message: `Dependency "${dep}" is not supported in Mockup Studio. Allowed packages: ${ALLOWED_TEMPLATE_DEPENDENCIES.join(', ')}.`,
      });
    }
  }

  const rawReqAssets = Array.isArray(m.requiredAssets) ? m.requiredAssets : [];
  const requiredAssets: TemplateManifest['requiredAssets'] = [];
  for (const item of rawReqAssets) {
    if (typeof item === 'string') {
      if (!ALLOWED_ASSET_BINDING_KEYS.has(item as UniversalAssetBindingKey)) {
        warnings.push({
          severity: 'warning',
          code: 'INVALID_MANIFEST',
          field: 'requiredAssets',
          message: `Unrecognized asset binding key "${item}" ignored.`,
        });
      } else {
        requiredAssets.push(item as UniversalAssetBindingKey);
      }
    } else if (item && typeof item === 'object' && typeof (item as { key?: unknown }).key === 'string') {
      const reqObj = item as { key: string; required?: boolean; description?: string };
      if (ALLOWED_ASSET_BINDING_KEYS.has(reqObj.key as UniversalAssetBindingKey)) {
        requiredAssets.push({
          key: reqObj.key as UniversalAssetBindingKey,
          required: Boolean(reqObj.required),
          description: typeof reqObj.description === 'string' ? reqObj.description.slice(0, 160) : undefined,
        });
      }
    }
  }

  const rawRatios = Array.isArray(m.supportedAspectRatios) ? m.supportedAspectRatios : [];
  const supportedAspectRatios = rawRatios.filter(
    (r): r is TemplateAspectRatio => typeof r === 'string' && ALLOWED_ASPECT_RATIOS.has(r as TemplateAspectRatio)
  );
  if (supportedAspectRatios.length === 0) {
    errors.push({
      severity: 'error',
      code: 'INVALID_DIMENSIONS',
      field: 'supportedAspectRatios',
      message: 'manifest.supportedAspectRatios must contain at least one of "16:9", "9:16", or "1:1".',
    });
  }

  const defaultDurationSec =
    typeof m.defaultDurationSec === 'number' && Number.isFinite(m.defaultDurationSec)
      ? m.defaultDurationSec
      : NaN;
  if (!Number.isFinite(defaultDurationSec) || defaultDurationSec < 5 || defaultDurationSec > 180) {
    errors.push({
      severity: 'error',
      code: 'INVALID_DIMENSIONS',
      field: 'defaultDurationSec',
      message: 'manifest.defaultDurationSec must be between 5 and 180 seconds.',
    });
  }

  const defaultResolution = typeof m.defaultResolution === 'string' ? m.defaultResolution : '';
  if (!(defaultResolution in VIDEO_RESOLUTIONS)) {
    errors.push({
      severity: 'error',
      code: 'INVALID_DIMENSIONS',
      field: 'defaultResolution',
      message: `Invalid manifest.defaultResolution "${defaultResolution}". Allowed: ${Object.keys(VIDEO_RESOLUTIONS).join(', ')}.`,
    });
  }

  const defaultFps = typeof m.defaultFps === 'number' ? m.defaultFps : NaN;
  if (!ALLOWED_FPS.has(defaultFps)) {
    errors.push({
      severity: 'error',
      code: 'INVALID_DIMENSIONS',
      field: 'defaultFps',
      message: 'manifest.defaultFps must be 24, 30, or 60.',
    });
  }

  const compositionEntry =
    typeof m.compositionEntry === 'string' ? m.compositionEntry.trim() : '';
  if (!compositionEntry) {
    errors.push({
      severity: 'error',
      code: 'INVALID_MANIFEST',
      field: 'compositionEntry',
      message: 'manifest.compositionEntry is required (e.g. "WebsitePresentationComposition" or "src/Composition.tsx").',
    });
  } else if (templateType === 'advanced-remotion' && !isSafePackagePath(compositionEntry)) {
    errors.push({
      severity: 'error',
      code: 'PATH_TRAVERSAL',
      field: 'compositionEntry',
      message: `Unsafe manifest.compositionEntry path "${compositionEntry}".`,
    });
  }

  const rawCustomizable = Array.isArray(m.customizableProperties) ? m.customizableProperties : [];
  const customizableProperties = rawCustomizable.filter(
    (p): p is CustomizablePropertyId => typeof p === 'string' && ALLOWED_CUSTOMIZABLE_SET.has(p)
  );
  if (rawCustomizable.length > customizableProperties.length) {
    warnings.push({
      severity: 'warning',
      code: 'INVALID_MANIFEST',
      field: 'customizableProperties',
      message: 'Some unknown customizableProperties entries were ignored.',
    });
  }

  const manifest: TemplateManifest = {
    templateId: templateId || 'invalid-template',
    name: name || 'Untitled Template',
    author: author || 'Unknown Author',
    version: version || '1.0.0',
    schemaVersion: schemaVersion || MSTP_SCHEMA_VERSION,
    description: description || '',
    category: (ALLOWED_CATEGORIES.has(category)
      ? category
      : 'cinematic') as TemplateManifest['category'],
    templateType: templateType === 'advanced-remotion' ? 'advanced-remotion' : 'declarative',
    compatibleAppVersions,
    compatibleRemotionVersions,
    requiredAssets,
    dependencies,
    compositionEntry,
    supportedAspectRatios: supportedAspectRatios.length > 0 ? supportedAspectRatios : ['16:9'],
    defaultDurationSec: Number.isFinite(defaultDurationSec) ? defaultDurationSec : 30,
    defaultResolution: (defaultResolution in VIDEO_RESOLUTIONS
      ? defaultResolution
      : '1080p') as VideoResolutionPresetId,
    defaultFps: (ALLOWED_FPS.has(defaultFps) ? defaultFps : 30) as 24 | 30 | 60,
    customizableProperties,
    tags: Array.isArray(m.tags)
      ? m.tags.filter((t): t is string => typeof t === 'string').slice(0, 12)
      : undefined,
    previewImage:
      typeof m.previewImage === 'string' && isSafePackagePath(m.previewImage)
        ? m.previewImage
        : undefined,
    rendererCompatibility:
      m.rendererCompatibility && typeof m.rendererCompatibility === 'object'
        ? {
            webRenderer: Boolean(
              (m.rendererCompatibility as { webRenderer?: unknown }).webRenderer !== false
            ),
            nativeRemotionRecommended: Boolean(
              (m.rendererCompatibility as { nativeRemotionRecommended?: unknown })
                .nativeRemotionRecommended
            ),
            notes:
              typeof (m.rendererCompatibility as { notes?: unknown }).notes === 'string'
                ? (m.rendererCompatibility as { notes: string }).notes.slice(0, 300)
                : undefined,
          }
        : undefined,
  };

  return {
    manifest,
    schemaCompatible,
    appVersionCompatible,
    remotionVersionCompatible,
    dependenciesValid,
  };
}

function validateStoryboardObject(
  raw: unknown,
  manifest: TemplateManifest,
  errors: TemplateValidationIssue[]
): TemplateStoryboardDefinition | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push({
      severity: 'error',
      code: 'INVALID_STORYBOARD',
      message: 'storyboard.json must be a valid JSON object containing a "scenes" array.',
    });
    return null;
  }

  const sb = raw as Record<string, unknown>;
  if (!Array.isArray(sb.scenes) || sb.scenes.length === 0) {
    errors.push({
      severity: 'error',
      code: 'INVALID_STORYBOARD',
      field: 'scenes',
      message: 'storyboard.scenes must contain at least 1 valid scene.',
    });
    return null;
  }

  if (sb.scenes.length > 24) {
    errors.push({
      severity: 'error',
      code: 'INVALID_STORYBOARD',
      field: 'scenes',
      message: 'storyboard.scenes cannot exceed 24 scenes.',
    });
    return null;
  }

  const validScenes: TemplateStoryboardSceneSpec[] = [];
  let sumDuration = 0;

  sb.scenes.forEach((rawScene, idx) => {
    if (!rawScene || typeof rawScene !== 'object' || Array.isArray(rawScene)) {
      errors.push({
        severity: 'error',
        code: 'INVALID_STORYBOARD',
        field: `scenes[${idx}]`,
        message: `Scene #${idx + 1} is not a valid object.`,
      });
      return;
    }

    const s = rawScene as Record<string, unknown>;
    const comp = typeof s.component === 'string' ? s.component : '';
    if (!ALLOWED_MOTION_COMPONENTS.has(comp as MotionComponentId)) {
      errors.push({
        severity: 'error',
        code: 'UNSUPPORTED_ANIMATION_FEATURE',
        field: `scenes[${idx}].component`,
        message: `Scene #${idx + 1} uses unsupported motion component "${comp}". Check supported-animations.json in the AI Template Creator Kit.`,
      });
      return;
    }

    const cam = typeof s.cameraMovement === 'string' ? s.cameraMovement : 'dolly-in';
    if (!ALLOWED_CAMERA_MOVEMENTS.has(cam as CameraMovementId)) {
      errors.push({
        severity: 'error',
        code: 'UNSUPPORTED_ANIMATION_FEATURE',
        field: `scenes[${idx}].cameraMovement`,
        message: `Scene #${idx + 1} uses unsupported cameraMovement "${cam}".`,
      });
      return;
    }

    const trans = typeof s.transition === 'string' ? s.transition : 'cross-dissolve';
    if (!ALLOWED_TRANSITIONS.has(trans as TransitionTypeId)) {
      errors.push({
        severity: 'error',
        code: 'UNSUPPORTED_ANIMATION_FEATURE',
        field: `scenes[${idx}].transition`,
        message: `Scene #${idx + 1} uses unsupported transition "${trans}".`,
      });
      return;
    }

    const easing = typeof s.easing === 'string' ? s.easing : 'expo-out';
    if (!ALLOWED_EASINGS.has(easing as EasingCurveId)) {
      errors.push({
        severity: 'error',
        code: 'UNSUPPORTED_ANIMATION_FEATURE',
        field: `scenes[${idx}].easing`,
        message: `Scene #${idx + 1} uses unsupported easing "${easing}".`,
      });
      return;
    }

    const bg = typeof s.backgroundStyle === 'string' ? s.backgroundStyle : 'dark-studio';
    if (!ALLOWED_BACKGROUNDS.has(bg as SceneBackgroundStyle)) {
      errors.push({
        severity: 'error',
        code: 'UNSUPPORTED_ANIMATION_FEATURE',
        field: `scenes[${idx}].backgroundStyle`,
        message: `Scene #${idx + 1} uses unsupported backgroundStyle "${bg}".`,
      });
      return;
    }

    const sfx = typeof s.sfxCue === 'string' ? s.sfxCue : 'none';
    if (!ALLOWED_SFX_CUES.has(sfx as SfxCueId)) {
      errors.push({
        severity: 'error',
        code: 'UNSUPPORTED_ANIMATION_FEATURE',
        field: `scenes[${idx}].sfxCue`,
        message: `Scene #${idx + 1} uses unsupported sfxCue "${sfx}".`,
      });
      return;
    }

    const dur = typeof s.durationSec === 'number' && Number.isFinite(s.durationSec) ? s.durationSec : NaN;
    if (!Number.isFinite(dur) || dur < 1 || dur > 45) {
      errors.push({
        severity: 'error',
        code: 'INVALID_STORYBOARD',
        field: `scenes[${idx}].durationSec`,
        message: `Scene #${idx + 1} durationSec must be between 1 and 45 seconds.`,
      });
      return;
    }

    const deviceFocus =
      typeof s.deviceFocus === 'string' && ALLOWED_DEVICES.has(s.deviceFocus as DeviceKind)
        ? (s.deviceFocus as DeviceKind)
        : undefined;

    sumDuration += dur;

    validScenes.push({
      id: typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 64) : `scene-${idx + 1}`,
      sceneNumber: idx + 1,
      name: typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 80) : `Scene ${idx + 1}`,
      component: comp as MotionComponentId,
      durationSec: Math.round(dur * 10) / 10,
      overlayTitle: typeof s.overlayTitle === 'string' ? s.overlayTitle.slice(0, 140) : '',
      overlaySubtitle: typeof s.overlaySubtitle === 'string' ? s.overlaySubtitle.slice(0, 220) : '',
      deviceFocus,
      cameraMovement: cam as CameraMovementId,
      transition: trans as TransitionTypeId,
      easing: easing as EasingCurveId,
      backgroundStyle: bg as SceneBackgroundStyle,
      sfxCue: sfx as SfxCueId,
      emphasisNote: typeof s.emphasisNote === 'string' ? s.emphasisNote.slice(0, 220) : '',
      assetBinding:
        typeof s.assetBinding === 'string' &&
        ALLOWED_ASSET_BINDING_KEYS.has(s.assetBinding as UniversalAssetBindingKey)
          ? (s.assetBinding as UniversalAssetBindingKey)
          : undefined,
    });
  });

  if (validScenes.length === 0) return null;

  return {
    schemaVersion: manifest.schemaVersion,
    templateId: manifest.templateId,
    totalDurationSec: Math.round(sumDuration * 10) / 10,
    scenes: validScenes,
  };
}

function validateDeclarativeTemplateConfig(
  raw: unknown,
  manifest: TemplateManifest,
  errors: TemplateValidationIssue[]
): DeclarativeTemplateConfig {
  const defaults = normalizeDefaultDeclarativeConfig(manifest);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push({
      severity: 'error',
      code: 'INVALID_TEMPLATE_CONFIG',
      message: 'template.json must be a valid JSON object.',
    });
    return defaults;
  }

  const obj = raw as Record<string, unknown>;
  const themeRaw = (obj.theme && typeof obj.theme === 'object' ? obj.theme : {}) as Record<
    string,
    unknown
  >;

  const validateColor = (val: unknown, fallback: string, field: string): string => {
    if (typeof val !== 'string' || !val.trim()) return fallback;
    const trimmed = val.trim();
    if (!HEX_OR_RGBA_REGEX.test(trimmed)) {
      errors.push({
        severity: 'error',
        code: 'INVALID_TEMPLATE_CONFIG',
        field,
        message: `Color "${trimmed}" for ${field} must be a valid #HEX or rgb()/rgba() color.`,
      });
      return fallback;
    }
    return trimmed;
  };

  const basePreset =
    typeof themeRaw.baseStylePreset === 'string' &&
    ALLOWED_STYLE_PRESETS.has(themeRaw.baseStylePreset as VideoStylePresetId)
      ? (themeRaw.baseStylePreset as VideoStylePresetId)
      : defaults.theme.baseStylePreset;

  const validFrameStyles = new Set([
    'browser-dark',
    'browser-light',
    'frameless-shadow',
    'metallic-bezel',
    'architectural-wire',
  ]);
  const frameStyle =
    typeof themeRaw.frameStyle === 'string' && validFrameStyles.has(themeRaw.frameStyle)
      ? (themeRaw.frameStyle as DeclarativeTemplateConfig['theme']['frameStyle'])
      : defaults.theme.frameStyle;

  const decorativeSvgAssetPath =
    typeof themeRaw.decorativeSvgAssetPath === 'string' && themeRaw.decorativeSvgAssetPath.trim()
      ? themeRaw.decorativeSvgAssetPath.trim()
      : undefined;
  if (decorativeSvgAssetPath && !isSafePackagePath(decorativeSvgAssetPath)) {
    errors.push({
      severity: 'error',
      code: 'PATH_TRAVERSAL',
      field: 'theme.decorativeSvgAssetPath',
      message: `Unsafe decorativeSvgAssetPath "${decorativeSvgAssetPath}".`,
    });
  }

  const cdRaw = (
    obj.creativeDirection && typeof obj.creativeDirection === 'object'
      ? obj.creativeDirection
      : {}
  ) as Record<string, unknown>;
  const dlRaw = (
    obj.deviceLayout && typeof obj.deviceLayout === 'object' ? obj.deviceLayout : {}
  ) as Record<string, unknown>;
  const edRaw = (
    obj.exportDefaults && typeof obj.exportDefaults === 'object' ? obj.exportDefaults : {}
  ) as Record<string, unknown>;

  const primaryDevice =
    typeof dlRaw.primaryDevice === 'string' && ALLOWED_DEVICES.has(dlRaw.primaryDevice as DeviceKind)
      ? (dlRaw.primaryDevice as DeviceKind)
      : 'desktop';
  const featuredDevices = Array.isArray(dlRaw.featuredDevices)
    ? dlRaw.featuredDevices.filter(
        (d): d is DeviceKind => typeof d === 'string' && ALLOWED_DEVICES.has(d as DeviceKind)
      )
    : defaults.deviceLayout.featuredDevices;

  return {
    schemaVersion: manifest.schemaVersion,
    templateId: manifest.templateId,
    creativeDirection: {
      conceptName:
        typeof cdRaw.conceptName === 'string' && cdRaw.conceptName.trim()
          ? cdRaw.conceptName.trim().slice(0, 80)
          : manifest.name,
      visualTone:
        typeof cdRaw.visualTone === 'string' && cdRaw.visualTone.trim()
          ? cdRaw.visualTone.trim().slice(0, 240)
          : manifest.description,
      pacingProfile:
        typeof cdRaw.pacingProfile === 'string' && cdRaw.pacingProfile.trim()
          ? cdRaw.pacingProfile.trim().slice(0, 200)
          : defaults.creativeDirection.pacingProfile,
      recommendedIndustry:
        typeof cdRaw.recommendedIndustry === 'string' && cdRaw.recommendedIndustry.trim()
          ? cdRaw.recommendedIndustry.trim().slice(0, 120)
          : defaults.creativeDirection.recommendedIndustry,
      animationStyleLabel:
        typeof cdRaw.animationStyleLabel === 'string' && cdRaw.animationStyleLabel.trim()
          ? cdRaw.animationStyleLabel.trim().slice(0, 100)
          : defaults.creativeDirection.animationStyleLabel,
    },
    theme: {
      baseStylePreset: basePreset,
      isLightTheme: typeof themeRaw.isLightTheme === 'boolean' ? themeRaw.isLightTheme : defaults.theme.isLightTheme,
      bgBase: validateColor(themeRaw.bgBase, defaults.theme.bgBase, 'theme.bgBase'),
      bgSecondary: validateColor(themeRaw.bgSecondary, defaults.theme.bgSecondary, 'theme.bgSecondary'),
      surfaceColor: validateColor(themeRaw.surfaceColor, defaults.theme.surfaceColor, 'theme.surfaceColor'),
      borderColor: validateColor(themeRaw.borderColor, defaults.theme.borderColor, 'theme.borderColor'),
      textPrimary: validateColor(themeRaw.textPrimary, defaults.theme.textPrimary, 'theme.textPrimary'),
      textMuted: validateColor(themeRaw.textMuted, defaults.theme.textMuted, 'theme.textMuted'),
      accentColor: validateColor(themeRaw.accentColor, defaults.theme.accentColor, 'theme.accentColor'),
      secondaryAccentColor: themeRaw.secondaryAccentColor
        ? validateColor(
            themeRaw.secondaryAccentColor,
            defaults.theme.secondaryAccentColor || '#6366F1',
            'theme.secondaryAccentColor'
          )
        : undefined,
      showBlueprintGrid:
        typeof themeRaw.showBlueprintGrid === 'boolean'
          ? themeRaw.showBlueprintGrid
          : defaults.theme.showBlueprintGrid,
      showEditorialRules:
        typeof themeRaw.showEditorialRules === 'boolean'
          ? themeRaw.showEditorialRules
          : defaults.theme.showEditorialRules,
      showRadialGlow:
        typeof themeRaw.showRadialGlow === 'boolean'
          ? themeRaw.showRadialGlow
          : defaults.theme.showRadialGlow,
      frameStyle,
      frameRadiusPx:
        typeof themeRaw.frameRadiusPx === 'number' && Number.isFinite(themeRaw.frameRadiusPx)
          ? Math.max(0, Math.min(36, Math.round(themeRaw.frameRadiusPx)))
          : defaults.theme.frameRadiusPx,
      headlineFont:
        typeof themeRaw.headlineFont === 'string' ? themeRaw.headlineFont.slice(0, 80) : undefined,
      bodyFont: typeof themeRaw.bodyFont === 'string' ? themeRaw.bodyFont.slice(0, 80) : undefined,
      editorialSerif:
        typeof themeRaw.editorialSerif === 'boolean' ? themeRaw.editorialSerif : undefined,
      headlineTransform:
        themeRaw.headlineTransform === 'uppercase' || themeRaw.headlineTransform === 'none'
          ? themeRaw.headlineTransform
          : undefined,
      chapterNumbers:
        typeof themeRaw.chapterNumbers === 'boolean' ? themeRaw.chapterNumbers : undefined,
      decorativeSvgAssetPath,
    },
    deviceLayout: {
      primaryDevice,
      featuredDevices: featuredDevices.length > 0 ? featuredDevices : ['desktop'],
      showDeviceFrames:
        typeof dlRaw.showDeviceFrames === 'boolean' ? dlRaw.showDeviceFrames : true,
      showViewportLabels:
        typeof dlRaw.showViewportLabels === 'boolean' ? dlRaw.showViewportLabels : true,
    },
    exportDefaults: {
      resolution:
        typeof edRaw.resolution === 'string' && edRaw.resolution in VIDEO_RESOLUTIONS
          ? (edRaw.resolution as VideoResolutionPresetId)
          : manifest.defaultResolution,
      fps:
        typeof edRaw.fps === 'number' && ALLOWED_FPS.has(edRaw.fps)
          ? (edRaw.fps as 24 | 30 | 60)
          : manifest.defaultFps,
      bitrateMbps:
        typeof edRaw.bitrateMbps === 'number' && Number.isFinite(edRaw.bitrateMbps)
          ? Math.max(4, Math.min(100, Math.round(edRaw.bitrateMbps)))
          : 20,
    },
  };
}

function validateAnimationConfig(
  raw: unknown,
  manifest: TemplateManifest,
  warnings: TemplateValidationIssue[]
): TemplateAnimationConfig {
  const defaults = normalizeDefaultAnimationConfig(manifest);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }

  const a = raw as Record<string, unknown>;
  const speed =
    typeof a.defaultMotionSpeed === 'string' &&
    ALLOWED_MOTION_SPEEDS.has(a.defaultMotionSpeed as MotionSpeedId)
      ? (a.defaultMotionSpeed as MotionSpeedId)
      : defaults.defaultMotionSpeed;

  const intensity =
    typeof a.defaultAnimationIntensity === 'string' &&
    ALLOWED_INTENSITIES.has(a.defaultAnimationIntensity as AnimationIntensity)
      ? (a.defaultAnimationIntensity as AnimationIntensity)
      : defaults.defaultAnimationIntensity;

  const typographyStyle =
    typeof a.defaultTypographyStyle === 'string' &&
    ALLOWED_TYPOGRAPHY_STYLES.has(a.defaultTypographyStyle as TypographyStyleId)
      ? (a.defaultTypographyStyle as TypographyStyleId)
      : defaults.defaultTypographyStyle;

  const springRaw = (
    a.springConfig && typeof a.springConfig === 'object' ? a.springConfig : {}
  ) as Record<string, unknown>;

  const transitionDurationSec =
    typeof a.transitionDurationSec === 'number' && Number.isFinite(a.transitionDurationSec)
      ? Math.max(0.15, Math.min(1.5, a.transitionDurationSec))
      : defaults.transitionDurationSec;

  if (a.defaultMotionSpeed && speed !== a.defaultMotionSpeed) {
    warnings.push({
      severity: 'warning',
      code: 'UNSUPPORTED_ANIMATION_FEATURE',
      field: 'animation.defaultMotionSpeed',
      message: `Unknown motionSpeed "${String(a.defaultMotionSpeed)}" fell back to "normal".`,
    });
  }

  return {
    schemaVersion: manifest.schemaVersion,
    templateId: manifest.templateId,
    defaultMotionSpeed: speed,
    defaultAnimationIntensity: intensity,
    defaultTypographyStyle: typographyStyle,
    springConfig: {
      damping:
        typeof springRaw.damping === 'number' && Number.isFinite(springRaw.damping)
          ? Math.max(8, Math.min(80, springRaw.damping))
          : 22,
      stiffness:
        typeof springRaw.stiffness === 'number' && Number.isFinite(springRaw.stiffness)
          ? Math.max(40, Math.min(300, springRaw.stiffness))
          : 120,
      mass:
        typeof springRaw.mass === 'number' && Number.isFinite(springRaw.mass)
          ? Math.max(0.4, Math.min(3, springRaw.mass))
          : 1,
    },
    transitionDurationSec,
    showDescriptionsByDefault:
      typeof a.showDescriptionsByDefault === 'boolean' ? a.showDescriptionsByDefault : true,
  };
}

export interface ValidatePackageOptions {
  existingTemplates?: Array<{ templateId: string; version: string }>;
  approvedRegistryIds?: string[];
}

/**
 * Parses and validates an untrusted MSTP package (.json or .zip).
 * Strictly enforces size/count limits, path traversal protection, file extension allowlists,
 * SVG sanitization, remote URL blocking for Type A, dependency allowlists, and static code scanning for Type B.
 */
export async function parseAndValidateMstpPackage(
  input: Blob | Uint8Array | string,
  fileName: string,
  options?: ValidatePackageOptions
): Promise<TemplateValidationReport> {
  const errors: TemplateValidationIssue[] = [];
  const warnings: TemplateValidationIssue[] = [];
  const securityFindings: SecurityScanFinding[] = [];
  const approvedRegistrySet = new Set(options?.approvedRegistryIds || []);

  const makeFailure = (): TemplateValidationReport => ({
    ok: false,
    errors,
    warnings,
    securityFindings,
    compatibility: {
      status: 'incompatible',
      appVersionCompatible: false,
      remotionVersionCompatible: false,
      schemaCompatible: false,
      dependenciesValid: false,
      renderer: {
        webRendererCompatible: false,
        recommendedRenderer: 'native-local-remotion',
        registeredInApp: false,
        summary: 'Package failed validation',
        notes: errors.map((e) => e.message),
      },
    },
    parsed: null,
    isDuplicateId: false,
  });

  // Determine raw byte size
  let rawBytes: Uint8Array;
  let textCandidate: string | null = null;
  if (typeof input === 'string') {
    textCandidate = input;
    rawBytes = new TextEncoder().encode(input);
  } else if (input instanceof Uint8Array) {
    rawBytes = input;
  } else {
    rawBytes = new Uint8Array(await input.arrayBuffer());
  }

  if (rawBytes.byteLength === 0) {
    errors.push({
      severity: 'error',
      code: 'INVALID_JSON',
      message: 'Selected template file is empty.',
    });
    return makeFailure();
  }

  if (rawBytes.byteLength > MSTP_SECURITY_LIMITS.MAX_PACKAGE_BYTES) {
    errors.push({
      severity: 'error',
      code: 'ARCHIVE_SIZE_LIMIT',
      message: `Template package (${(rawBytes.byteLength / (1024 * 1024)).toFixed(1)} MB) exceeds the ${MSTP_SECURITY_LIMITS.MAX_PACKAGE_BYTES / (1024 * 1024)} MB safety limit.`,
    });
    return makeFailure();
  }

  const isZipSignature =
    rawBytes.byteLength >= 4 &&
    rawBytes[0] === 0x50 &&
    rawBytes[1] === 0x4b &&
    (rawBytes[2] === 0x03 || rawBytes[2] === 0x05 || rawBytes[2] === 0x07);
  const lowerFileName = (fileName || '').toLowerCase();
  const treatAsZip = isZipSignature || lowerFileName.endsWith('.zip');

  let rawManifest: unknown = null;
  let rawTemplate: unknown = null;
  let rawStoryboard: unknown = null;
  let rawAnimation: unknown = null;
  let readmeMarkdown: string | undefined;
  let previewImageDataUrl: string | undefined;
  const assets: TemplateBinaryAsset[] = [];
  const sourceFiles: TemplateSourceFile[] = [];

  if (!treatAsZip) {
    // Parse single-file JSON MSTP bundle
    const jsonText = textCandidate ?? new TextDecoder().decode(rawBytes);
    let root: unknown;
    try {
      root = JSON.parse(jsonText);
    } catch (err) {
      errors.push({
        severity: 'error',
        code: 'INVALID_JSON',
        message: `Invalid JSON file: ${err instanceof Error ? err.message : 'parse error'}.`,
      });
      return makeFailure();
    }

    if (!root || typeof root !== 'object' || Array.isArray(root)) {
      errors.push({
        severity: 'error',
        code: 'MISSING_MANIFEST',
        message: 'JSON template package must contain a "manifest" object.',
      });
      return makeFailure();
    }

    const bundle = root as Record<string, unknown>;
    rawManifest = bundle.manifest;
    rawTemplate = bundle.template ?? bundle.templateConfig;
    rawStoryboard = bundle.storyboard;
    rawAnimation = bundle.animation ?? bundle.animationConfig;
    if (typeof bundle.readme === 'string') {
      readmeMarkdown = bundle.readme.slice(0, 30000);
    }

    if (!rawManifest) {
      errors.push({
        severity: 'error',
        code: 'MISSING_MANIFEST',
        message: 'Missing required "manifest" object in JSON template package.',
      });
      return makeFailure();
    }
  } else {
    // Parse ZIP archive safely via JSZip
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(rawBytes);
    } catch (err) {
      errors.push({
        severity: 'error',
        code: 'INVALID_JSON',
        message: `Unable to read ZIP template package: ${err instanceof Error ? err.message : 'corrupted archive'}.`,
      });
      return makeFailure();
    }

    const entries = Object.values(zip.files).filter((f) => !f.dir);
    if (entries.length === 0) {
      errors.push({
        severity: 'error',
        code: 'MISSING_MANIFEST',
        message: 'ZIP archive contains no files.',
      });
      return makeFailure();
    }

    if (entries.length > MSTP_SECURITY_LIMITS.MAX_FILE_COUNT) {
      errors.push({
        severity: 'error',
        code: 'ARCHIVE_SIZE_LIMIT',
        message: `ZIP archive contains ${entries.length} files, exceeding the ${MSTP_SECURITY_LIMITS.MAX_FILE_COUNT} file limit.`,
      });
      return makeFailure();
    }

    // Detect optional single top-level wrapper folder (e.g. "my-template/manifest.json")
    const rawPaths = entries.map((e) => e.name);
    for (const rawPath of rawPaths) {
      if (!isSafePackagePath(rawPath)) {
        errors.push({
          severity: 'error',
          code: 'PATH_TRAVERSAL',
          message: `Blocked unsafe path "${rawPath}" inside ZIP archive.`,
        });
        return makeFailure();
      }
    }

    const hasRootManifest = rawPaths.some((p) => p === 'manifest.json');
    let stripPrefix = '';
    if (!hasRootManifest) {
      const firstSegments = new Set(rawPaths.map((p) => p.split('/')[0]));
      if (firstSegments.size === 1) {
        const candidatePrefix = `${Array.from(firstSegments)[0]}/`;
        if (rawPaths.includes(`${candidatePrefix}manifest.json`)) {
          stripPrefix = candidatePrefix;
        }
      }
    }

    let totalUncompressed = 0;
    const normalizedEntries: Array<{ path: string; entry: JSZip.JSZipObject }> = [];

    for (const entry of entries) {
      const relPath = stripPrefix && entry.name.startsWith(stripPrefix)
        ? entry.name.slice(stripPrefix.length)
        : entry.name;
      if (!relPath || relPath.startsWith('__MACOSX/') || relPath.endsWith('.DS_Store')) {
        continue;
      }
      if (!isSafePackagePath(relPath)) {
        errors.push({
          severity: 'error',
          code: 'PATH_TRAVERSAL',
          message: `Blocked unsafe normalized path "${relPath}".`,
        });
        return makeFailure();
      }

      const ext = getFileExtension(relPath);
      const isCodeExt = ALLOWED_ADVANCED_CODE_EXTENSIONS.has(ext);
      const isStaticExt = ALLOWED_STATIC_EXTENSIONS.has(ext);

      if (!isStaticExt && !isCodeExt) {
        errors.push({
          severity: 'error',
          code: 'DISALLOWED_FILE_TYPE',
          message: `Disallowed file type "${relPath}" in template package. Executable scripts, HTML files, and shell files are blocked.`,
        });
        return makeFailure();
      }

      if (isCodeExt && !relPath.startsWith('src/')) {
        errors.push({
          severity: 'error',
          code: 'DISALLOWED_FILE_TYPE',
          message: `Source code file "${relPath}" is only permitted inside the "src/" folder of an Advanced Remotion (Type B) package.`,
        });
        return makeFailure();
      }

      normalizedEntries.push({ path: relPath, entry });
    }

    for (const { path, entry } of normalizedEntries) {
      const bytes = await entry.async('uint8array');
      if (bytes.byteLength > MSTP_SECURITY_LIMITS.MAX_SINGLE_FILE_BYTES) {
        errors.push({
          severity: 'error',
          code: 'ARCHIVE_SIZE_LIMIT',
          message: `File "${path}" (${(bytes.byteLength / (1024 * 1024)).toFixed(1)} MB) exceeds the 10 MB per-file limit.`,
        });
        return makeFailure();
      }
      totalUncompressed += bytes.byteLength;
      if (totalUncompressed > MSTP_SECURITY_LIMITS.MAX_UNCOMPRESSED_BYTES) {
        errors.push({
          severity: 'error',
          code: 'ARCHIVE_SIZE_LIMIT',
          message: `Total uncompressed package size exceeds the ${MSTP_SECURITY_LIMITS.MAX_UNCOMPRESSED_BYTES / (1024 * 1024)} MB safety limit.`,
        });
        return makeFailure();
      }
      if (
        totalUncompressed > MSTP_SECURITY_LIMITS.MIN_BYTES_FOR_RATIO_CHECK &&
        totalUncompressed / Math.max(1, rawBytes.byteLength) > MSTP_SECURITY_LIMITS.MAX_COMPRESSION_RATIO
      ) {
        errors.push({
          severity: 'error',
          code: 'ZIP_BOMB_DETECTED',
          message: 'Archive compression ratio exceeds safety threshold (potential zip bomb).',
        });
        return makeFailure();
      }

      const ext = getFileExtension(path);

      if (path === 'manifest.json') {
        try {
          rawManifest = JSON.parse(new TextDecoder().decode(bytes));
        } catch (err) {
          errors.push({
            severity: 'error',
            code: 'INVALID_JSON',
            message: `manifest.json is not valid JSON: ${err instanceof Error ? err.message : 'parse error'}.`,
          });
          return makeFailure();
        }
      } else if (path === 'template.json') {
        try {
          rawTemplate = JSON.parse(new TextDecoder().decode(bytes));
        } catch (err) {
          errors.push({
            severity: 'error',
            code: 'INVALID_TEMPLATE_CONFIG',
            message: `template.json is not valid JSON: ${err instanceof Error ? err.message : 'parse error'}.`,
          });
        }
      } else if (path === 'storyboard.json') {
        try {
          rawStoryboard = JSON.parse(new TextDecoder().decode(bytes));
        } catch (err) {
          errors.push({
            severity: 'error',
            code: 'INVALID_STORYBOARD',
            message: `storyboard.json is not valid JSON: ${err instanceof Error ? err.message : 'parse error'}.`,
          });
        }
      } else if (path === 'animation.json') {
        try {
          rawAnimation = JSON.parse(new TextDecoder().decode(bytes));
        } catch (err) {
          errors.push({
            severity: 'error',
            code: 'INVALID_ANIMATION_CONFIG',
            message: `animation.json is not valid JSON: ${err instanceof Error ? err.message : 'parse error'}.`,
          });
        }
      } else if (path.toLowerCase() === 'readme.md') {
        readmeMarkdown = new TextDecoder().decode(bytes).slice(0, 30000);
      } else if (path.startsWith('src/') && ALLOWED_ADVANCED_CODE_EXTENSIONS.has(ext)) {
        const code = new TextDecoder().decode(bytes);
        sourceFiles.push({
          path,
          content: code,
          sizeBytes: bytes.byteLength,
        });
      } else if (ext === '.svg') {
        const rawSvg = new TextDecoder().decode(bytes);
        const cleaned = sanitizeSvgMarkup(rawSvg);
        if (cleaned.modified) {
          warnings.push({
            severity: 'warning',
            code: 'UNSAFE_SVG_SANITIZED',
            message: `Sanitized SVG asset "${path}": ${cleaned.removedReasons.join('; ')}.`,
          });
        }
        const safeBytes = new TextEncoder().encode(cleaned.sanitized);
        const dataUrl = `data:image/svg+xml;base64,${uint8ArrayToBase64(safeBytes)}`;
        assets.push({
          path,
          mimeType: 'image/svg+xml',
          sizeBytes: safeBytes.byteLength,
          dataUrl,
          sanitized: cleaned.modified,
        });
      } else if (
        ext === '.png' ||
        ext === '.jpg' ||
        ext === '.jpeg' ||
        ext === '.webp' ||
        ext === '.woff2' ||
        ext === '.woff' ||
        ext === '.ttf' ||
        ext === '.otf' ||
        ext === '.mp3' ||
        ext === '.wav' ||
        ext === '.ogg'
      ) {
        const mimeType = getMimeTypeForExt(ext);
        const dataUrl = `data:${mimeType};base64,${uint8ArrayToBase64(bytes)}`;
        if (path === 'preview.png' || path === 'preview.jpg' || path === 'preview.webp') {
          previewImageDataUrl = dataUrl;
        }
        assets.push({
          path,
          mimeType,
          sizeBytes: bytes.byteLength,
          dataUrl,
        });
      }
    }

    if (!rawManifest) {
      errors.push({
        severity: 'error',
        code: 'MISSING_MANIFEST',
        message: 'ZIP archive is missing required root "manifest.json".',
      });
      return makeFailure();
    }
  }

  // Validate manifest fields
  const manifestCheck = validateManifestObject(rawManifest, errors, warnings);
  const manifest = manifestCheck.manifest;
  if (!manifest) {
    return makeFailure();
  }

  // Block source code inside Type A declarative packages
  if (manifest.templateType === 'declarative' && sourceFiles.length > 0) {
    errors.push({
      severity: 'error',
      code: 'DISALLOWED_FILE_TYPE',
      message: 'Declarative (Type A) templates cannot include executable TypeScript/TSX source files. Set templateType to "advanced-remotion" for developer-reviewed Type B packages.',
    });
  }

  // Block unauthorized remote URLs in declarative JSON configs
  if (manifest.templateType === 'declarative') {
    const remoteHits = [
      ...findUnauthorizedRemoteUrls(rawTemplate, 'template'),
      ...findUnauthorizedRemoteUrls(rawStoryboard, 'storyboard'),
      ...findUnauthorizedRemoteUrls(rawAnimation, 'animation'),
    ];
    if (remoteHits.length > 0) {
      errors.push({
        severity: 'error',
        code: 'REMOTE_URL_BLOCKED',
        message: `Unauthorized external URL(s) blocked in declarative template: ${remoteHits.slice(0, 3).join(', ')}. Bundle assets locally inside the MSTP ZIP instead.`,
      });
    }
  }

  // Validate declarative configs (always required for Type A; also used as fallback/metadata for Type B)
  const templateConfig = rawTemplate
    ? validateDeclarativeTemplateConfig(rawTemplate, manifest, errors)
    : manifest.templateType === 'declarative'
      ? (errors.push({
          severity: 'error',
          code: 'INVALID_TEMPLATE_CONFIG',
          message: 'Declarative template package is missing required template.json.',
        }),
        normalizeDefaultDeclarativeConfig(manifest))
      : normalizeDefaultDeclarativeConfig(manifest);

  const storyboard = rawStoryboard
    ? validateStoryboardObject(rawStoryboard, manifest, errors)
    : manifest.templateType === 'declarative'
      ? (errors.push({
          severity: 'error',
          code: 'INVALID_STORYBOARD',
          message: 'Declarative template package is missing required storyboard.json.',
        }),
        null)
      : {
          schemaVersion: manifest.schemaVersion,
          templateId: manifest.templateId,
          totalDurationSec: manifest.defaultDurationSec,
          scenes: [
            {
              id: 'scene-1',
              sceneNumber: 1,
              name: manifest.name,
              component: 'CinematicProjectIntro' as MotionComponentId,
              durationSec: manifest.defaultDurationSec,
              overlayTitle: '{{websiteName}}',
              overlaySubtitle: '{{websiteUrl}}',
              cameraMovement: 'dolly-in' as CameraMovementId,
              transition: 'cross-dissolve' as TransitionTypeId,
              easing: 'expo-out' as EasingCurveId,
              backgroundStyle: 'obsidian-grid' as SceneBackgroundStyle,
              sfxCue: 'none' as SfxCueId,
              emphasisNote: 'Advanced Remotion composition',
            },
          ],
        };

  const animationConfig = validateAnimationConfig(rawAnimation, manifest, warnings);

  // Type B Advanced Remotion verification & static security scan
  let sourceDigest: string | undefined;
  const registeredInApp =
    manifest.templateType === 'advanced-remotion' &&
    approvedRegistrySet.has(manifest.templateId);

  if (manifest.templateType === 'advanced-remotion') {
    if (sourceFiles.length === 0) {
      errors.push({
        severity: 'error',
        code: 'MISSING_COMPOSITION_ENTRY',
        message: 'Advanced Remotion (Type B) template must include source files inside "src/" (including manifest.compositionEntry).',
      });
    } else {
      const hasEntry = sourceFiles.some((f) => f.path === manifest.compositionEntry);
      if (!hasEntry) {
        errors.push({
          severity: 'error',
          code: 'MISSING_COMPOSITION_ENTRY',
          field: 'compositionEntry',
          message: `Declared compositionEntry "${manifest.compositionEntry}" was not found inside the package.`,
        });
      }

      for (const sf of sourceFiles) {
        const findings = scanAdvancedSourceCode(sf.path, sf.content);
        securityFindings.push(...findings);
      }

      const blockingSecurityFindings = securityFindings.filter((f) => f.severity === 'error');
      if (blockingSecurityFindings.length > 0) {
        errors.push({
          severity: 'error',
          code: 'UNSAFE_SOURCE_CODE',
          message: `Static security scan blocked ${blockingSecurityFindings.length} unsafe pattern(s) in source code (e.g. ${blockingSecurityFindings[0].code} in ${blockingSecurityFindings[0].filePath}).`,
        });
      }

      sourceDigest = await computeSourceFilesDigest(sourceFiles);
    }

    if (!registeredInApp) {
      warnings.push({
        severity: 'warning',
        code: 'ADVANCED_REVIEW_REQUIRED',
        message:
          'This Advanced Remotion (Type B) template contains custom TSX source code not yet registered in src/remotion/customRegistry.ts. Review the source code, approve it, and register it locally for full custom execution; safe declarative fallback preview remains available immediately.',
      });
    }
  }

  // Check duplicate ID against installed custom templates
  const existingMatch = (options?.existingTemplates || []).find(
    (t) => t.templateId === manifest.templateId
  );
  const isDuplicateId = Boolean(existingMatch);
  if (isDuplicateId && existingMatch) {
    warnings.push({
      severity: 'warning',
      code: 'DUPLICATE_TEMPLATE_ID',
      field: 'templateId',
      message: `Template ID "${manifest.templateId}" is already installed (v${existingMatch.version}). Installing will either update the existing template (preserving version history) or let you import it as a duplicate copy.`,
    });
  }

  // Resolve previewImage if declared in manifest
  if (!previewImageDataUrl && manifest.previewImage) {
    const matched = assets.find((a) => a.path === manifest.previewImage);
    if (matched) previewImageDataUrl = matched.dataUrl;
  }

  // Determine Renderer Compatibility
  const webRendererCompatible =
    manifest.templateType === 'declarative'
      ? manifest.rendererCompatibility?.webRenderer !== false
      : registeredInApp && manifest.rendererCompatibility?.webRenderer !== false;
  const rendererNotes: string[] = [];
  if (manifest.rendererCompatibility?.notes) {
    rendererNotes.push(manifest.rendererCompatibility.notes);
  }
  if (manifest.templateType === 'declarative') {
    rendererNotes.push('Uses verified Mockup Studio Remotion scenes — fully compatible with Remotion Browser Renderer (MP4/WebM) and Native Local Remotion.');
  } else if (registeredInApp) {
    rendererNotes.push('Developer-approved composition registered in src/remotion/customRegistry.ts — compatible with Remotion Live Player and Remotion Browser Renderer.');
  } else {
    rendererNotes.push('Custom TSX composition requires explicit developer review & local registration in src/remotion/customRegistry.ts before executing custom code (never eval-executed).');
  }

  const compatibility: TemplateCompatibilityReport = {
    status:
      errors.length > 0
        ? 'incompatible'
        : manifest.templateType === 'advanced-remotion' && !registeredInApp
          ? 'review-required'
          : warnings.length > 0
            ? 'compatible-with-warnings'
            : 'compatible',
    appVersionCompatible: manifestCheck.appVersionCompatible,
    remotionVersionCompatible: manifestCheck.remotionVersionCompatible,
    schemaCompatible: manifestCheck.schemaCompatible,
    dependenciesValid: manifestCheck.dependenciesValid,
    renderer: {
      webRendererCompatible,
      recommendedRenderer:
        manifest.rendererCompatibility?.nativeRemotionRecommended || !webRendererCompatible
          ? 'native-local-remotion'
          : 'remotion-browser',
      registeredInApp,
      summary: webRendererCompatible
        ? 'Remotion Web Renderer Compatible (1080p / 1440p / 4K MP4)'
        : 'Developer Registration or Native Local Remotion Recommended',
      notes: rendererNotes,
    },
  };

  if (errors.length > 0 || !storyboard) {
    return {
      ok: false,
      errors,
      warnings,
      securityFindings,
      compatibility,
      parsed: null,
      isDuplicateId,
      existingVersion: existingMatch?.version,
    };
  }

  return {
    ok: true,
    errors,
    warnings,
    securityFindings,
    compatibility,
    parsed: {
      manifest,
      templateConfig,
      storyboard,
      animationConfig,
      readmeMarkdown,
      previewImageDataUrl,
      assets,
      sourceFiles,
      packageFormat: treatAsZip ? 'zip' : 'json',
      packageSizeBytes: rawBytes.byteLength,
      sourceDigest,
    },
    isDuplicateId,
    existingVersion: existingMatch?.version,
  };
}
