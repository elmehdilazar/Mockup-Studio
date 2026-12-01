import JSZip from 'jszip';
import {
  ALL_CUSTOMIZABLE_PROPERTIES,
  ALLOWED_TEMPLATE_DEPENDENCIES,
  INSTALLED_REACT_VERSION,
  INSTALLED_REMOTION_VERSION,
  MOCKUP_STUDIO_APP_VERSION,
  MSTP_SCHEMA_VERSION,
} from '../types/customTemplate';
import {
  ALLOWED_BACKGROUNDS,
  ALLOWED_CAMERA_MOVEMENTS,
  ALLOWED_EASINGS,
  ALLOWED_MOTION_COMPONENTS,
  ALLOWED_SFX_CUES,
  ALLOWED_STYLE_PRESETS,
  ALLOWED_TRANSITIONS,
} from './templatePackageValidator';
import { SAMPLE_CUSTOM_TEMPLATES } from './sampleCustomTemplates';
import { VIDEO_RESOLUTIONS } from '../types/video';

export const AI_CREATOR_KIT_FILES = [
  'README.md',
  'AI-TEMPLATE-INSTRUCTIONS.md',
  'TEMPLATE-SPECIFICATION.md',
  'manifest.schema.json',
  'template.schema.json',
  'storyboard.schema.json',
  'types.ts',
  'supported-animations.json',
  'asset-bindings.json',
  'renderer-compatibility.md',
  'example-template.json',
  'example-advanced-template/manifest.json',
  'example-advanced-template/template.json',
  'example-advanced-template/storyboard.json',
  'example-advanced-template/animation.json',
  'example-advanced-template/src/Composition.tsx',
  'example-advanced-template/README.md',
] as const;

export function buildAiTemplateCreationPrompt(): string {
  const components = Array.from(ALLOWED_MOTION_COMPONENTS).join(', ');
  const transitions = Array.from(ALLOWED_TRANSITIONS).join(', ');
  const cameras = Array.from(ALLOWED_CAMERA_MOVEMENTS).join(', ');
  const backgrounds = Array.from(ALLOWED_BACKGROUNDS).join(', ');

  return `You are creating a custom Remotion video template for Mockup Studio (App v${MOCKUP_STUDIO_APP_VERSION}, React ${INSTALLED_REACT_VERSION}, Remotion ${INSTALLED_REMOTION_VERSION}) using the MSTP v${MSTP_SCHEMA_VERSION} package format.

CHOOSE FORMAT:
- Type A ("declarative"): Recommended for instant, zero-code import as a single .json file or .zip package. Uses Mockup Studio's verified Remotion motion components, themes, typography, storyboards, and optional sanitized SVG/font/audio assets. Works immediately in Remotion Player AND Remotion Browser Web Renderer (1080p/1440p/4K MP4).
- Type B ("advanced-remotion"): Full Remotion TSX source package (.zip with src/Composition.tsx) for genuinely custom animations beyond built-in scenes. Requires developer code review & registration in src/remotion/customRegistry.ts (never eval'd).

STRICT REQUIREMENTS:
1. Include valid manifest.json with: templateId (lowercase slug), name, author, version ("1.0.0"), schemaVersion ("${MSTP_SCHEMA_VERSION}"), description, category, templateType ("declarative" | "advanced-remotion"), compatibleAppVersions (">=${MOCKUP_STUDIO_APP_VERSION}"), compatibleRemotionVersions ("^4.0.0"), requiredAssets, dependencies (ONLY from: ${ALLOWED_TEMPLATE_DEPENDENCIES.join(', ')}), compositionEntry, supportedAspectRatios (["16:9","1:1","9:16"]), defaultDurationSec (5-180), defaultResolution ("1080p"), defaultFps (24|30|60), customizableProperties.
2. Bind ONLY to Universal Website Asset Bindings (websiteName, websiteUrl, brandLogo, brandColors, typography, desktopScreenshot, laptopScreenshot, tabletScreenshot, mobileScreenshot, fullPageScreenshots, screenshotSegments, heroSection, websitePageTitles, websiteSections, backgroundMusic, soundEffects, projectMetadata).
3. Use {{websiteName}} and {{websiteUrl}} placeholders in overlay text so the template works with ANY website project. NEVER hardcode client URLs or invent fictional website screenshots when an optional device capture is missing.
4. Security rules: NO eval(), NO new Function(), NO fetch/network calls, NO external http(s) asset URLs in declarative templates, NO <script> or inline event handlers in SVGs, NO access to localStorage/cookies/Firebase/OAuth.
5. For Type A declarative storyboards, use ONLY supported IDs:
   - Motion components: ${components}
   - Transitions: ${transitions}
   - Camera movements: ${cameras}
   - Backgrounds: ${backgrounds}
   - Easings: expo-out, cubic-in-out, quint-out, smooth-spring
   - SFX cues: none, subtle-whoosh, glass-tap, shutter-reveal, deep-swell, minimal-chime

DELIVERABLE:
Output a complete, ready-to-import MSTP JSON bundle ({ manifest, template, storyboard, animation, readme }) OR a complete MSTP ZIP folder structure with manifest.json, template.json, storyboard.json, animation.json, README.md, and optional assets/ or src/ files.`;
}

function buildManifestSchemaJson(): Record<string, unknown> {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://mockup-studio.local/schemas/mstp/v1/manifest.schema.json',
    title: 'Mockup Studio Template Package (MSTP) Manifest',
    type: 'object',
    required: [
      'templateId',
      'name',
      'author',
      'version',
      'schemaVersion',
      'description',
      'category',
      'templateType',
      'compatibleAppVersions',
      'compatibleRemotionVersions',
      'requiredAssets',
      'dependencies',
      'compositionEntry',
      'supportedAspectRatios',
      'defaultDurationSec',
      'defaultResolution',
      'defaultFps',
      'customizableProperties',
    ],
    properties: {
      templateId: { type: 'string', pattern: '^[a-z0-9][a-z0-9-_]{2,63}$' },
      name: { type: 'string', minLength: 2, maxLength: 80 },
      author: { type: 'string', minLength: 1, maxLength: 80 },
      version: { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+' },
      schemaVersion: { type: 'string', const: MSTP_SCHEMA_VERSION },
      description: { type: 'string', minLength: 4, maxLength: 600 },
      category: {
        type: 'string',
        enum: [
          'cinematic',
          'editorial',
          'creative-agency',
          'technology',
          'luxury',
          'corporate',
          'architecture',
          'minimal',
          'responsive-design',
        ],
      },
      templateType: { type: 'string', enum: ['declarative', 'advanced-remotion'] },
      compatibleAppVersions: { type: 'string', examples: [`>=${MOCKUP_STUDIO_APP_VERSION}`] },
      compatibleRemotionVersions: { type: 'string', examples: ['^4.0.0'] },
      requiredAssets: { type: 'array' },
      dependencies: {
        type: 'array',
        items: { type: 'string', enum: [...ALLOWED_TEMPLATE_DEPENDENCIES] },
      },
      compositionEntry: { type: 'string' },
      supportedAspectRatios: {
        type: 'array',
        minItems: 1,
        items: { type: 'string', enum: ['16:9', '9:16', '1:1'] },
      },
      defaultDurationSec: { type: 'number', minimum: 5, maximum: 180 },
      defaultResolution: { type: 'string', enum: Object.keys(VIDEO_RESOLUTIONS) },
      defaultFps: { type: 'integer', enum: [24, 30, 60] },
      customizableProperties: {
        type: 'array',
        items: { type: 'string', enum: [...ALL_CUSTOMIZABLE_PROPERTIES] },
      },
    },
  };
}

function buildTemplateSchemaJson(): Record<string, unknown> {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'MSTP Declarative Template Configuration (template.json)',
    type: 'object',
    required: ['schemaVersion', 'templateId', 'creativeDirection', 'theme', 'deviceLayout', 'exportDefaults'],
    properties: {
      schemaVersion: { type: 'string', const: MSTP_SCHEMA_VERSION },
      templateId: { type: 'string' },
      creativeDirection: {
        type: 'object',
        properties: {
          conceptName: { type: 'string' },
          visualTone: { type: 'string' },
          pacingProfile: { type: 'string' },
          recommendedIndustry: { type: 'string' },
          animationStyleLabel: { type: 'string' },
        },
      },
      theme: {
        type: 'object',
        properties: {
          baseStylePreset: { type: 'string', enum: Array.from(ALLOWED_STYLE_PRESETS) },
          isLightTheme: { type: 'boolean' },
          bgBase: { type: 'string' },
          bgSecondary: { type: 'string' },
          surfaceColor: { type: 'string' },
          borderColor: { type: 'string' },
          textPrimary: { type: 'string' },
          textMuted: { type: 'string' },
          accentColor: { type: 'string' },
          secondaryAccentColor: { type: 'string' },
          showBlueprintGrid: { type: 'boolean' },
          showEditorialRules: { type: 'boolean' },
          showRadialGlow: { type: 'boolean' },
          frameStyle: {
            type: 'string',
            enum: ['browser-dark', 'browser-light', 'frameless-shadow', 'metallic-bezel', 'architectural-wire'],
          },
          frameRadiusPx: { type: 'number', minimum: 0, maximum: 36 },
          headlineFont: { type: 'string' },
          bodyFont: { type: 'string' },
          editorialSerif: { type: 'boolean' },
          headlineTransform: { type: 'string', enum: ['none', 'uppercase'] },
          chapterNumbers: { type: 'boolean' },
          decorativeSvgAssetPath: { type: 'string' },
        },
      },
      deviceLayout: {
        type: 'object',
        properties: {
          primaryDevice: { type: 'string', enum: ['desktop', 'laptop', 'tablet', 'smartphone'] },
          featuredDevices: { type: 'array', items: { type: 'string' } },
          showDeviceFrames: { type: 'boolean' },
          showViewportLabels: { type: 'boolean' },
        },
      },
      exportDefaults: {
        type: 'object',
        properties: {
          resolution: { type: 'string', enum: Object.keys(VIDEO_RESOLUTIONS) },
          fps: { type: 'integer', enum: [24, 30, 60] },
          bitrateMbps: { type: 'number', minimum: 4, maximum: 100 },
        },
      },
    },
  };
}

function buildStoryboardSchemaJson(): Record<string, unknown> {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'MSTP Storyboard Definition (storyboard.json)',
    type: 'object',
    required: ['schemaVersion', 'templateId', 'totalDurationSec', 'scenes'],
    properties: {
      schemaVersion: { type: 'string', const: MSTP_SCHEMA_VERSION },
      templateId: { type: 'string' },
      totalDurationSec: { type: 'number', minimum: 5, maximum: 180 },
      scenes: {
        type: 'array',
        minItems: 1,
        maxItems: 24,
        items: {
          type: 'object',
          required: ['id', 'sceneNumber', 'name', 'component', 'durationSec', 'cameraMovement', 'transition', 'easing', 'backgroundStyle'],
          properties: {
            id: { type: 'string' },
            sceneNumber: { type: 'integer', minimum: 1 },
            name: { type: 'string' },
            component: { type: 'string', enum: Array.from(ALLOWED_MOTION_COMPONENTS) },
            durationSec: { type: 'number', minimum: 1, maximum: 45 },
            overlayTitle: { type: 'string' },
            overlaySubtitle: { type: 'string' },
            deviceFocus: { type: 'string', enum: ['desktop', 'laptop', 'tablet', 'smartphone'] },
            cameraMovement: { type: 'string', enum: Array.from(ALLOWED_CAMERA_MOVEMENTS) },
            transition: { type: 'string', enum: Array.from(ALLOWED_TRANSITIONS) },
            easing: { type: 'string', enum: Array.from(ALLOWED_EASINGS) },
            backgroundStyle: { type: 'string', enum: Array.from(ALLOWED_BACKGROUNDS) },
            sfxCue: { type: 'string', enum: Array.from(ALLOWED_SFX_CUES) },
            emphasisNote: { type: 'string' },
          },
        },
      },
    },
  };
}

function buildSupportedAnimationsJson(): Record<string, unknown> {
  return {
    appVersion: MOCKUP_STUDIO_APP_VERSION,
    schemaVersion: MSTP_SCHEMA_VERSION,
    installedPackages: {
      react: INSTALLED_REACT_VERSION,
      remotion: INSTALLED_REMOTION_VERSION,
      '@remotion/player': INSTALLED_REMOTION_VERSION,
      '@remotion/transitions': INSTALLED_REMOTION_VERSION,
      '@remotion/web-renderer': INSTALLED_REMOTION_VERSION,
      'lucide-react': '0.546.0',
    },
    allowedTemplateDependencies: [...ALLOWED_TEMPLATE_DEPENDENCIES],
    motionComponents: Array.from(ALLOWED_MOTION_COMPONENTS),
    cameraMovements: Array.from(ALLOWED_CAMERA_MOVEMENTS),
    transitions: Array.from(ALLOWED_TRANSITIONS),
    easings: Array.from(ALLOWED_EASINGS),
    backgroundStyles: Array.from(ALLOWED_BACKGROUNDS),
    sfxCues: Array.from(ALLOWED_SFX_CUES),
    baseStylePresets: Array.from(ALLOWED_STYLE_PRESETS),
    resolutions: VIDEO_RESOLUTIONS,
    customizableProperties: [...ALL_CUSTOMIZABLE_PROPERTIES],
  };
}

function buildAssetBindingsJson(): Record<string, unknown> {
  return {
    interfaceName: 'UniversalTemplateAssetBindings',
    note: 'Mockup Studio automatically binds these properties from ANY selected website project. Missing optional device screenshots remain null — NEVER replace missing screenshots with fictional website UI.',
    placeholdersInDeclarativeText: ['{{websiteName}}', '{{websiteUrl}}'],
    bindings: {
      websiteName: { type: 'string', required: true, description: 'Project or website display title' },
      websiteUrl: { type: 'string', required: false, description: 'Public website URL' },
      brandLogo: { type: 'string | null', required: false, description: 'Favicon or uploaded brand logo data URL' },
      brandColors: { type: 'object', required: false, description: '{ primary, secondary, accent, background, surface, text, swatches[] }' },
      typography: { type: 'object', required: false, description: '{ headingFont, bodyFont, style }' },
      desktopScreenshot: { type: 'UniversalScreenshotBinding | null', required: true, description: 'Desktop capture (1920x1080) with ordered full-page segments' },
      laptopScreenshot: { type: 'UniversalScreenshotBinding | null', required: false, description: 'Laptop capture (1440x900)' },
      tabletScreenshot: { type: 'UniversalScreenshotBinding | null', required: false, description: 'Tablet capture (768x1024)' },
      mobileScreenshot: { type: 'UniversalScreenshotBinding | null', required: false, description: 'Smartphone capture (390x844)' },
      fullPageScreenshots: { type: 'Record<DeviceKind, UniversalScreenshotBinding>', required: false, description: 'All devices that have tall full-page captures' },
      screenshotSegments: { type: 'Record<DeviceKind, ScreenshotSegment[]>', required: false, description: 'Ordered vertical capture strips (<=4000px each)' },
      heroSection: { type: 'object', required: false, description: '{ headline, subheadline, tagline, screenshotDataUrl }' },
      websitePageTitles: { type: 'string[]', required: false, description: 'Detected page & section titles' },
      websiteSections: { type: 'Array<{ name, summary, scrollRatio }>', required: false, description: 'Structured website section map' },
      creativeReferenceImages: { type: 'string[]', required: false, description: 'Array of available real captured viewport images' },
      backgroundMusic: { type: 'object', required: false, description: '{ url, name, volume }' },
      soundEffects: { type: 'object', required: false, description: '{ enabled, accentIntensity }' },
      projectMetadata: { type: 'object', required: true, description: '{ projectId, projectName, domain, capturedDevices[], language }' },
    },
  };
}

function buildTypesTsFile(): string {
  return `// Mockup Studio MSTP v${MSTP_SCHEMA_VERSION} Public Template Types
// Installed Stack: React ${INSTALLED_REACT_VERSION} | Remotion ${INSTALLED_REMOTION_VERSION}

export type DeviceKind = 'desktop' | 'laptop' | 'tablet' | 'smartphone';

export interface ScreenshotSegment {
  partNumber: number;
  totalParts: number;
  dataUrl: string;
  width: number;
  height: number;
  offsetY: number;
}

export interface UniversalScreenshotBinding {
  device: DeviceKind;
  width: number;
  height: number;
  totalHeight: number;
  viewport: { width: number; height: number };
  isFullPage: boolean;
  primaryDataUrl: string;
  segments: ScreenshotSegment[];
}

export interface UniversalTemplateAssetBindings {
  websiteName: string;
  websiteUrl: string;
  brandLogo: string | null;
  brandColors: {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
    surface: string;
    text: string;
    swatches: string[];
  };
  typography: {
    headingFont: string;
    bodyFont: string;
    style: 'auto' | 'swiss-grotesk' | 'editorial-serif' | 'tech-mono' | 'bold-display';
  };
  desktopScreenshot: UniversalScreenshotBinding | null;
  laptopScreenshot: UniversalScreenshotBinding | null;
  tabletScreenshot: UniversalScreenshotBinding | null;
  mobileScreenshot: UniversalScreenshotBinding | null;
  fullPageScreenshots: Partial<Record<DeviceKind, UniversalScreenshotBinding>>;
  screenshotSegments: Partial<Record<DeviceKind, ScreenshotSegment[]>>;
  heroSection: {
    headline: string;
    subheadline: string;
    tagline: string;
    screenshotDataUrl: string | null;
  };
  websitePageTitles: string[];
  websiteSections: Array<{ name: string; summary: string; scrollRatio: number }>;
  creativeReferenceImages: string[];
  backgroundMusic: { url: string | null; name: string | null; volume: number };
  soundEffects: { enabled: boolean; accentIntensity: number };
  projectMetadata: {
    projectId: string;
    projectName: string;
    domain: string;
    capturedDevices: DeviceKind[];
    language: 'en' | 'fr' | 'ar';
  };
}

export interface ApprovedAdvancedTemplateProps {
  bindings: UniversalTemplateAssetBindings;
  customTemplate: {
    templateId: string;
    name: string;
    version: string;
    theme: Record<string, unknown>;
    customization: Record<string, unknown>;
  };
}
`;
}

function buildRendererCompatibilityMd(): string {
  return `# Remotion Renderer Compatibility Guide

Mockup Studio runs **Remotion ${INSTALLED_REMOTION_VERSION}** with **React ${INSTALLED_REACT_VERSION}**.

## 1. Remotion Browser Web Renderer (\`@remotion/web-renderer\`)
Used directly in Mockup Studio for client-side high-bitrate MP4 (H.264) and WebM (VP9) export at 720p, 1080p, 1440p, and 4K (24 / 30 / 60 FPS).

### Always Compatible
- All **Type A (Declarative)** MSTP templates.
- **Type B (Advanced Remotion)** templates registered in \`src/remotion/customRegistry.ts\` that use pure deterministic React DOM/SVG/CSS transforms, \`useCurrentFrame()\`, \`useVideoConfig()\`, \`spring()\`, \`interpolate()\`, \`<Img>\`, and \`<Audio>\`.

### Avoid for Browser Web Renderer
- External unbundled network fonts/images (CORS taint breaks WebCodecs frame capture — bundle local assets inside the MSTP ZIP instead).
- \`Math.random()\` or \`Date.now()\` inside render functions (breaks deterministic frame rendering — use \`random(seed)\` from \`remotion\`).
- Heavy WebGL/Three.js shaders that require hardware GPU contexts unavailable in browser software canvases (mark \`rendererCompatibility.nativeRemotionRecommended: true\` if required).

## 2. Native Local Remotion CLI Rendering
If you build an ultra-complex Type B template that requires native Chromium/FFmpeg rendering, set:
\`\`\`json
"rendererCompatibility": {
  "webRenderer": false,
  "nativeRemotionRecommended": true,
  "notes": "Uses heavy filter effects recommended for native Remotion CLI rendering."
}
\`\`\`
Mockup Studio will clearly surface this badge in the Template Gallery and Import Wizard.
`;
}

function buildAiInstructionsMd(): string {
  return `# AI Template Creator Instructions (Claude · Codex · Gemini · Antigravity)

Use this Creator Kit to generate portable **MSTP (Mockup Studio Template Package)** templates that import cleanly into Mockup Studio and work with ANY captured website project.

## Which Template Format Should You Create?

### Option 1: Type A — Declarative Template (\`templateType: "declarative"\`)
- **Best for**: Instant import (\`.json\` or \`.zip\`), zero developer registration required, guaranteed 100% Remotion Browser Web Renderer MP4 compatibility.
- **How it works**: Defines creative direction, theme palette, typography, device framing, animation profile, and ordered scenes mapped onto Mockup Studio's 18 built-in Remotion motion components (listed in \`supported-animations.json\`).
- **Assets**: Optional local sanitized SVG graphics, fonts, preview PNG, or audio files bundled inside the ZIP.

### Option 2: Type B — Advanced Remotion Template (\`templateType: "advanced-remotion"\`)
- **Best for**: Entirely new custom Remotion motion graphics, bespoke SVG/canvas choreography, custom multi-act transitions, or unique layouts not covered by the 18 built-in scenes.
- **Security & Review Workflow**: Mockup Studio NEVER uses \`eval()\` or \`new Function()\`. Type B packages are statically security-scanned on import, inspected by a developer, explicitly approved, and registered in \`src/remotion/customRegistry.ts\`.
- **Allowed Imports**: ONLY \`${ALLOWED_TEMPLATE_DEPENDENCIES.join('\`, \`')}\` and relative imports within \`src/\`.

## Golden Rules
1. Always validate against \`manifest.schema.json\`, \`template.schema.json\`, and \`storyboard.schema.json\`.
2. Always bind website visuals via \`UniversalTemplateAssetBindings\` (\`asset-bindings.json\`) — NEVER hardcode a specific website or invent fake screenshots when a device capture is \`null\`.
3. Never include external \`http://\` or \`https://\` asset URLs in declarative templates, and never include \`<script>\` tags or event handlers in SVGs.
4. Keep animations 100% deterministic from \`useCurrentFrame()\` and \`useVideoConfig()\`.
`;
}

function buildTemplateSpecMd(): string {
  return `# Mockup Studio Template Package (MSTP) Specification v${MSTP_SCHEMA_VERSION}

## Package Folder Structure (ZIP)
\`\`\`text
my-template.mstp.zip
├── manifest.json          (required)
├── template.json          (required for Type A; recommended for Type B)
├── storyboard.json        (required for Type A; recommended fallback for Type B)
├── animation.json         (optional; defaults applied if omitted)
├── preview.png            (optional; static thumbnail preview)
├── README.md              (optional; template documentation)
├── assets/                (optional; sanitized .svg, .png, .webp, .jpg)
├── fonts/                 (optional; .woff2, .woff, .ttf, .otf)
├── audio/                 (optional; .mp3, .wav, .ogg)
└── src/                   (required ONLY for Type B advanced-remotion)
    └── Composition.tsx
\`\`\`

## Single-File JSON Bundle (Type A Declarative)
\`\`\`json
{
  "manifest": { ... },
  "template": { ... },
  "storyboard": { ... },
  "animation": { ... },
  "readme": "# Optional Markdown"
}
\`\`\`

## Security Limits Enforced on Import
- Max archive size: **25 MB** compressed / **40 MB** uncompressed
- Max single file size: **10 MB**
- Max files per archive: **120**
- Path traversal (\`..\`, leading \`/\`, backslashes) is strictly blocked
- Disallowed extensions (\`.js\`, \`.mjs\`, \`.html\`, \`.sh\`, \`.exe\`, etc.) are blocked
- SVGs are automatically sanitized (scripts, event handlers, foreignObject, and external URIs stripped)
- Type B source files are statically scanned and require explicit developer approval + registration
`;
}

/**
 * Generates the complete downloadable AI Template Creator Kit ZIP reflecting the exact installed Mockup Studio architecture.
 */
export async function generateAiTemplateCreatorKitZip(): Promise<{
  fileName: string;
  mimeType: string;
  blob: Blob;
  bytes: Uint8Array;
  fileList: string[];
}> {
  const swiss = SAMPLE_CUSTOM_TEMPLATES[0];
  const arch = SAMPLE_CUSTOM_TEMPLATES[2];

  const zip = new JSZip();

  zip.file(
    'README.md',
    `# Mockup Studio — AI Template Creator Kit (MSTP v${MSTP_SCHEMA_VERSION})\n\nGive this folder (or paste \`AI-TEMPLATE-INSTRUCTIONS.md\` + \`supported-animations.json\` + \`example-template.json\`) to **Claude, Codex, Gemini, or Antigravity** to design brand-new Remotion video templates for Mockup Studio.\n\n## Included Files\n${AI_CREATOR_KIT_FILES.map((f) => `- \`${f}\``).join('\n')}\n`
  );
  zip.file('AI-TEMPLATE-INSTRUCTIONS.md', buildAiInstructionsMd());
  zip.file('TEMPLATE-SPECIFICATION.md', buildTemplateSpecMd());
  zip.file('manifest.schema.json', JSON.stringify(buildManifestSchemaJson(), null, 2));
  zip.file('template.schema.json', JSON.stringify(buildTemplateSchemaJson(), null, 2));
  zip.file('storyboard.schema.json', JSON.stringify(buildStoryboardSchemaJson(), null, 2));
  zip.file('types.ts', buildTypesTsFile());
  zip.file('supported-animations.json', JSON.stringify(buildSupportedAnimationsJson(), null, 2));
  zip.file('asset-bindings.json', JSON.stringify(buildAssetBindingsJson(), null, 2));
  zip.file('renderer-compatibility.md', buildRendererCompatibilityMd());

  // Real working Type A declarative example JSON
  zip.file(
    'example-template.json',
    JSON.stringify(
      {
        manifest: swiss.manifest,
        template: swiss.templateConfig,
        storyboard: swiss.storyboard,
        animation: swiss.animationConfig,
        readme: swiss.readmeMarkdown,
      },
      null,
      2
    )
  );

  // Real working Type B advanced Remotion example package
  zip.file('example-advanced-template/manifest.json', JSON.stringify(arch.manifest, null, 2));
  zip.file('example-advanced-template/template.json', JSON.stringify(arch.templateConfig, null, 2));
  zip.file('example-advanced-template/storyboard.json', JSON.stringify(arch.storyboard, null, 2));
  zip.file('example-advanced-template/animation.json', JSON.stringify(arch.animationConfig, null, 2));
  zip.file('example-advanced-template/README.md', arch.readmeMarkdown);
  for (const sf of arch.sourceFiles || []) {
    zip.file(`example-advanced-template/${sf.path}`, sf.content);
  }

  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  const fileList = Object.keys(zip.files).filter((k) => !zip.files[k].dir);

  return {
    fileName: `mockup-studio-ai-template-creator-kit-v${MSTP_SCHEMA_VERSION}.zip`,
    mimeType: 'application/zip',
    blob: new Blob([bytes.slice().buffer], { type: 'application/zip' }),
    bytes,
    fileList,
  };
}
