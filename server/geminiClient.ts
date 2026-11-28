import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AiApiErrorDetail,
  AiApiTestClipResult,
  AiClipGenerationRecord,
  AiFullVideoJobStatus,
  AiProviderDiagnostics,
  CameraMovementId,
  CreativeDirectionConcept,
  CreativeGenerationMode,
  CreativeLevel,
  EasingCurveId,
  MotionComponentId,
  PresentationLanguage,
  RenderedVideoArtifact,
  SceneBackgroundStyle,
  ServerVideoProbeResult,
  SfxCueId,
  TransitionTypeId,
  VeoCapabilities,
  VideoFormat,
  VideoScene,
  VideoStylePresetId,
  WebsiteAnalysis,
} from '../src/types/video';
import { getFfmpegVersion, isFfmpegAvailable, probeAndValidateAnyVideoFile } from './videoRenderer';

export const OMNI_VIDEO_MODEL = 'gemini-omni-1.2-flash' as const;
export const OMNI_API_VERSION = 'v1beta' as const;
export const OMNI_INTERACTIONS_ENDPOINT = `https://generativelanguage.googleapis.com/${OMNI_API_VERSION}/interactions`;
export const OMNI_MODEL_INFO_ENDPOINT = `https://generativelanguage.googleapis.com/${OMNI_API_VERSION}/models/${OMNI_VIDEO_MODEL}`;
const STORYBOARD_MODEL = 'gemini-4-hydrogen';

function resolveInstalledGenAiSdkVersion(): string {
  try {
    const pkgPath = path.resolve(process.cwd(), 'node_modules/@google/genai/package.json');
    if (fs.existsSync(pkgPath)) {
      const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
      if (parsed.version) return parsed.version;
    }
  } catch {
    // Fallback below
  }
  return '3.6.1';
}

export const GENAI_SDK_VERSION = resolveInstalledGenAiSdkVersion();

const VEO_CLIPS_DIR = path.join(os.tmpdir(), 'mockup-studio-veo-clips');
const VEO_CLIP_TTL_MS = 90 * 60 * 1000;

interface StoredAiClipEntry {
  clipId: string;
  filePath: string;
  filename: string;
  createdAt: number;
  lastAccessedAt: number;
  mimeType: string;
  sizeBytes: number;
  probe?: ServerVideoProbeResult;
}

interface StoredJobClipSpec {
  clipIndex: number;
  sceneNumbers: number[];
  sceneTitle: string;
  prompt: string;
  durationSec: number;
  referenceImageDataUrls?: string[];
  useChainedPreviousInteraction?: boolean;
}

const veoClipRegistry = new Map<string, StoredAiClipEntry>();
const aiFullVideoJobs = new Map<string, AiFullVideoJobStatus>();
const aiJobClipSpecs = new Map<string, { projectSlug?: string; clips: StoredJobClipSpec[] }>();
const aiJobAbortFlags = new Map<string, boolean>();

let lastDiagnosticsState: {
  authStatus: AiProviderDiagnostics['authStatus'];
  accessStatus: AiProviderDiagnostics['accessStatus'];
  quotaStatus: string;
  modelMetadata: AiProviderDiagnostics['modelMetadata'];
  lastError: AiApiErrorDetail | null;
  checkedAt: number | null;
} = {
  authStatus: 'missing_key',
  accessStatus: 'unverified',
  quotaStatus: 'Not checked yet (run Verify API Access to inspect model access without video charges).',
  modelMetadata: null,
  lastError: null,
  checkedAt: null,
};

function ensureVeoDir(): void {
  if (!fs.existsSync(VEO_CLIPS_DIR)) {
    fs.mkdirSync(VEO_CLIPS_DIR, { recursive: true });
  }
}

function sanitizeSlug(raw?: string): string {
  const cleaned = (raw || 'ai-website-video')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'ai-website-video';
}

function pruneExpiredVeoClips(): void {
  const cutoff = Date.now() - VEO_CLIP_TTL_MS;
  for (const [id, entry] of veoClipRegistry.entries()) {
    if (Math.max(entry.createdAt, entry.lastAccessedAt) < cutoff) {
      fs.rmSync(entry.filePath, { force: true });
      veoClipRegistry.delete(id);
    }
  }
  for (const [jobId, job] of aiFullVideoJobs.entries()) {
    if (
      job.updatedAt < cutoff &&
      job.status !== 'queued' &&
      job.status !== 'generating' &&
      job.status !== 'assembling' &&
      job.status !== 'validating'
    ) {
      aiFullVideoJobs.delete(jobId);
      aiJobClipSpecs.delete(jobId);
      aiJobAbortFlags.delete(jobId);
    }
  }
}

function getApiKey(): string | null {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return key;
}

export function redactSecrets(raw: string): string {
  let out = raw || '';
  const apiKey = getApiKey();
  if (apiKey && apiKey.length >= 6) {
    out = out.split(apiKey).join('[REDACTED_KEY]');
  }
  out = out.replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED_KEY]');
  out = out.replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]');
  return out;
}

/**
 * Standard Gemini client for v1 text models (`gemini-4-hydrogen`).
 */
function createServerGeminiClient(): GoogleGenAI | null {
  const apiKey = getApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Dedicated Gemini Omni Interactions client explicitly pinned to `apiVersion: 'v1beta'`
 * so requests always target `https://generativelanguage.googleapis.com/v1beta/interactions`
 * instead of `@google/genai@3.x`'s default `/v1/interactions` (which returns 404 for `gemini-omni-1.2-flash`).
 */
export function createServerOmniInteractionsClient(): GoogleGenAI | null {
  const apiKey = getApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion: OMNI_API_VERSION,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function getVeoCapabilities(): Promise<VeoCapabilities> {
  const apiKeyConfigured = Boolean(getApiKey());
  const ffmpegAvailable = await isFfmpegAvailable();
  return {
    model: OMNI_VIDEO_MODEL,
    apiVersion: OMNI_API_VERSION,
    endpoint: OMNI_INTERACTIONS_ENDPOINT,
    sdkVersion: GENAI_SDK_VERSION,
    apiKeyConfigured,
    requiresPaidKey: true,
    ffmpegAvailable,
    supportedDurationsSec: [3, 4, 5, 6, 7, 8, 9, 10, 12, 15],
    supportedAspectRatios: ['16:9', '9:16'],
    supportedResolutions: ['720p', '1080p', '4k'],
    supportsInputImages: true,
    supportsMultiImageRefs: true,
    maxReferenceImages: 6,
    supportsChainedExtension: true,
    guidance: apiKeyConfigured
      ? `Gemini Omni (${OMNI_VIDEO_MODEL}) uses the official ${OMNI_API_VERSION} Interactions API (${OMNI_INTERACTIONS_ENDPOINT}). Separate Gemini API billing applies (not Google Flow subscription credits). Run "Test Video API" first to verify one 6s clip before generating a full 6-scene presentation.`
      : `No server-side GEMINI_API_KEY is configured in Settings > Secrets. Use "Google Flow — External Workflow" (ZIP package + import) or configure a billing-enabled GEMINI_API_KEY in Settings > Secrets for Gemini Omni API generation.`,
  };
}

const VALID_COMPONENTS = new Set<MotionComponentId>([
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

const VALID_CAMERAS = new Set<CameraMovementId>([
  'static',
  'dolly-in',
  'dolly-out',
  'pan-left',
  'pan-right',
  'parallax-drift',
  'orbital-tilt',
]);

const VALID_TRANSITIONS = new Set<TransitionTypeId>([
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

const VALID_BACKGROUNDS = new Set<SceneBackgroundStyle>([
  'dark-studio',
  'brand-gradient',
  'swiss-light',
  'obsidian-grid',
  'cinematic-glow',
]);

const VALID_SFX = new Set<SfxCueId>([
  'none',
  'subtle-whoosh',
  'glass-tap',
  'shutter-reveal',
  'deep-swell',
  'minimal-chime',
]);

const VALID_EASINGS = new Set<EasingCurveId>([
  'expo-out',
  'cubic-in-out',
  'quint-out',
  'smooth-spring',
]);

const VALID_STYLE_PRESETS = new Set<VideoStylePresetId>([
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
  'cinematic-responsive-morph-pro',
  'premium-showcase',
]);

export interface GeminiCreativeDirectorResult {
  scenes: VideoScene[];
  concept: CreativeDirectionConcept;
  recommendedStylePreset: VideoStylePresetId;
  source: 'gemini';
}

/**
 * Intelligent AI Creative Director powered by Gemini (`gemini-4-hydrogen`).
 * Analyzes the website's industry, brand identity, typography, palette, and real sections,
 * then outputs a strictly validated JSON Remotion creative direction + scene storyboard.
 * Never executes arbitrary AI code; every enum and numeric range is validated before return.
 */
export async function generateGeminiStoryboard(params: {
  analysis: WebsiteAnalysis;
  stylePreset: VideoStylePresetId;
  targetDurationSec: number;
  sceneCount?: number;
  customInstructions?: string;
  generationMode?: CreativeGenerationMode;
  creativeLevel?: CreativeLevel;
  creativeSeed?: number;
  language?: PresentationLanguage;
  previousComponents?: MotionComponentId[];
}): Promise<GeminiCreativeDirectorResult | null> {
  const ai = createServerGeminiClient();
  if (!ai) return null;

  const {
    analysis,
    stylePreset,
    targetDurationSec,
    sceneCount,
    customInstructions,
    generationMode = 'ai-director',
    creativeLevel = 'extra-creative',
    creativeSeed = Math.floor(Math.random() * 99999),
    language = 'en',
    previousComponents = [],
  } = params;

  const clampedTarget = Math.max(8, Math.min(120, Math.round(targetDurationSec)));
  const clampedCount =
    typeof sceneCount === 'number' && Number.isFinite(sceneCount)
      ? Math.max(4, Math.min(9, Math.round(sceneCount)))
      : clampedTarget >= 35
        ? 8
        : 6;

  const langGuidance =
    language === 'fr'
      ? 'Write overlayTitle and overlaySubtitle in polished editorial French.'
      : language === 'ar'
        ? 'Write overlayTitle and overlaySubtitle in refined modern Arabic (RTL-ready, concise).'
        : 'Write overlayTitle and overlaySubtitle in sharp, agency-grade English.';

  const modeDirective =
    generationMode === 'custom-prompt' && customInstructions?.trim()
      ? `MODE C (CUSTOM CREATIVE PROMPT): Faithfully translate the user's creative brief below into an original, visually extraordinary Remotion scene composition.\nUser Brief: "${customInstructions.trim().slice(0, 800)}"`
      : generationMode === 'creative-remix'
        ? `MODE D (CREATIVE REMIX — SEED #${creativeSeed}): Invent a GENUINELY DIFFERENT visual direction, opening hook, scene sequence, layout architecture, background mood, and transitions compared to the previous sequence [${previousComponents.join(', ') || 'standard'}]. Do NOT simply reuse the same component order.`
        : generationMode === 'ai-director'
          ? `MODE B (INTELLIGENT AI CREATIVE DIRECTOR — SEED #${creativeSeed}): Independently analyze this website's industry, audience, visual language, and structure, then select the strongest matching template style and compose a bespoke high-craft 8-beat or 6-beat motion design story.`
          : `MODE A (TEMPLATE DIRECTION): Tailor the "${stylePreset}" visual system specifically to this website's real sections and brand personality.`;

  const levelDirective =
    creativeLevel === 'minimal'
      ? 'CREATIVE LEVEL: MINIMAL — Quiet gallery restraint, generous whitespace, measured cuts, clean typography.'
      : creativeLevel === 'premium'
        ? 'CREATIVE LEVEL: PREMIUM — High-craft studio lighting, refined depth, structured storytelling, crisp transitions.'
        : 'CREATIVE LEVEL: EXTRA CREATIVE — Award-winning Awwwards/Behance motion direction combining kinetic typography hooks, exploded UI layers, bento grids, split-screen choreography, digital blueprint construction, and dynamic spatial reveals.';

  const prompt = `${modeDirective}
${levelDirective}
${langGuidance}

REAL WEBSITE INTELLIGENCE (DO NOT INVENT FAKE STATS, AWARDS, OR CLAIMS):
- Website Name: ${analysis.siteName}
- Domain: ${analysis.domain}
- Tagline: ${analysis.tagline || 'Not provided'}
- Hero Headline: ${analysis.typography.heroHeadline || analysis.title}
- Visual Tone: ${analysis.visualTone}
- Brand Colors: primary ${analysis.brandColors.primary}, secondary ${analysis.brandColors.secondary}, accent ${analysis.brandColors.accent}, background ${analysis.brandColors.background}
- Typography: headings "${analysis.typography.headingFont}", body "${analysis.typography.bodyFont}"
- Real Detected Sections (${analysis.sections.length}): ${analysis.sections.map((s) => `${s.kind}: ${s.title}`).join('; ') || 'Homepage hero & primary content'}
- Navigation Links: ${analysis.navLinks.slice(0, 8).join(', ') || 'None extracted'}
- Real CTAs: ${analysis.ctaButtons.slice(0, 5).join(', ') || 'None extracted'}
- Card / Feature Headings: ${analysis.cardTitles.slice(0, 6).join(', ') || 'None extracted'}
- Current Selected Template: ${stylePreset}
- Target Total Duration: ${clampedTarget} seconds
- Target Scene Count: ${clampedCount} scenes
${customInstructions && generationMode !== 'custom-prompt' ? `- Extra Creative Notes: ${customInstructions.slice(0, 500)}` : ''}

AVAILABLE MOTION COMPONENTS (choose diverse, visually distinct components—avoid repeating the same component back-to-back):
1. KineticTypographyHook — Bold staggered kinetic display opening with masked website teaser
2. BrandIdentityReveal — Brand palette spectrum, font system specimen, and live brand lockup
3. DigitalBlueprintReveal — Architectural blueprint grid + precision wireframe assembly into real UI
4. WebsiteBuildReveal — Modular layout container construction morphing into real homepage
5. HeroSectionReveal — Cinematic studio hero push-in with real headline callouts
6. ExplodedUiLayers — Real homepage sliced into separated floating UI layers (navbar, hero, content) that reassemble cleanly
7. SplitScreenEditorial — Coordinated dual-panel split-screen pairing editorial typography with scrolling site views
8. BentoGridShowcase — Dynamic modular bento mosaic combining desktop crop, mobile view, brand swatches & navigation
9. ParallaxFloatingCards — Multi-depth floating UI panels with layered parallax motion
10. CircularSpotlightReveal — Dramatic circular iris aperture reveal with sculpted studio lighting
11. WebsiteScroll — Seamless full-page multi-segment vertical scroll walkthrough
12. UIComponentHighlight — Magnified loupe spotlight on real navigation, cards, or CTAs
13. ImageMaskReveal — Geometric editorial aperture wipe showcasing key page imagery
14. TypographyAnimation — High-contrast typographic hierarchy & color system showcase
15. DeviceTransition — Smooth hardware handoff between Desktop, Laptop, Tablet, and Smartphone
16. ResponsiveShowcase — Side-by-side responsive breakpoint showcase across real device captures
17. CinematicProjectIntro — Refined studio opening slate with domain & brand accent
18. MultiDeviceFinalReveal — Iconic multi-device studio finale with project title & URL

AVAILABLE TRANSITIONS: cross-dissolve, cinematic-wipe, zoom-through, slide-push, editorial-curtain, blur-morph, diagonal-wipe, circular-iris, match-cut-zoom, split-reveal.
AVAILABLE BACKGROUNDS: dark-studio, brand-gradient, swiss-light, obsidian-grid, cinematic-glow.
AVAILABLE TEMPLATE PRESETS: minimal-editorial, apple-product, build-reveal, agency-portfolio, behance-case-study, cinematic-tech, cinematic-dark, luxury-brand, kinetic-typography, responsive-transform, digital-blueprint, corporate-clean, futuristic-tech, minimal-white-studio, dark-premium-studio, exploded-ui, creative-split-screen, bento-grid-showcase, brand-to-website, complete-creative-portfolio.

STORYTELLING RULES:
- Craft a compelling arc (opening hook -> brand identity / construction -> hero reveal -> pages/features & UI depth -> responsive proof -> multi-device finale).
- Ensure scene durations sum closely to ${clampedTarget} seconds.
- Use ONLY real facts from the website intelligence above. Never invent statistics, testimonials, or unverified claims.
- Every scene must feel purposely directed by a senior motion designer.`;

  try {
    const timeoutMs = 14000;
    const response = await Promise.race([
      ai.models.generateContent({
        model: STORYBOARD_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are an award-winning Creative Director and Senior Remotion Motion Designer (Awwwards/Behance/After Effects caliber). Return strictly valid JSON conforming to the provided schema. Never output JavaScript code.',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              concept: {
                type: Type.OBJECT,
                properties: {
                  industry: { type: Type.STRING },
                  targetAudience: { type: Type.STRING },
                  visualLanguage: { type: Type.STRING },
                  openingHook: { type: Type.STRING },
                  storytellingArc: { type: Type.STRING },
                  typographyDirection: { type: Type.STRING },
                  backgroundTreatment: { type: Type.STRING },
                  transitionLanguage: { type: Type.STRING },
                  pacingStrategy: { type: Type.STRING },
                  recommendedTemplateId: { type: Type.STRING },
                  reasoning: { type: Type.STRING },
                },
                required: [
                  'industry',
                  'visualLanguage',
                  'openingHook',
                  'storytellingArc',
                  'recommendedTemplateId',
                  'reasoning',
                ],
              },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    component: { type: Type.STRING },
                    durationSec: { type: Type.NUMBER },
                    websiteElements: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    cameraMovement: { type: Type.STRING },
                    easing: { type: Type.STRING },
                    animationDescription: { type: Type.STRING },
                    transition: { type: Type.STRING },
                    backgroundStyle: { type: Type.STRING },
                    overlayTitle: { type: Type.STRING },
                    overlaySubtitle: { type: Type.STRING },
                    sfxCue: { type: Type.STRING },
                    scrollStartPct: { type: Type.NUMBER },
                    scrollEndPct: { type: Type.NUMBER },
                  },
                  required: [
                    'name',
                    'component',
                    'durationSec',
                    'animationDescription',
                    'overlayTitle',
                  ],
                },
              },
            },
            required: ['concept', 'scenes'],
          },
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini Creative Director timed out')), timeoutMs)
      ),
    ]);

    const rawText = (response.text || '').trim();
    if (!rawText) return null;
    const parsed = JSON.parse(rawText) as {
      concept?: Record<string, unknown>;
      scenes?: Array<Record<string, unknown>>;
    };
    if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 3) return null;

    const rawRec = String(parsed.concept?.recommendedTemplateId || stylePreset);
    const recommendedStylePreset: VideoStylePresetId = VALID_STYLE_PRESETS.has(
      rawRec as VideoStylePresetId
    )
      ? (rawRec as VideoStylePresetId)
      : stylePreset;

    const isLightRecommended =
      recommendedStylePreset === 'minimal-editorial' ||
      recommendedStylePreset === 'minimal-white-studio';

    const concept: CreativeDirectionConcept = {
      industry: String(parsed.concept?.industry || 'Digital Product & Web Experience').slice(0, 80),
      targetAudience: String(
        parsed.concept?.targetAudience || 'Design-conscious visitors & decision makers'
      ).slice(0, 120),
      visualLanguage: String(
        parsed.concept?.visualLanguage || 'Precision studio motion with editorial framing'
      ).slice(0, 140),
      openingHook: String(
        parsed.concept?.openingHook || 'Kinetic display hook revealing the live interface'
      ).slice(0, 140),
      storytellingArc: String(
        parsed.concept?.storytellingArc ||
          'Hook → Brand Identity → Construction → Hero Reveal → UI Exploration → Responsive Finale'
      ).slice(0, 220),
      typographyDirection: String(
        parsed.concept?.typographyDirection ||
          `${analysis.typography.headingFont} hierarchy with crisp editorial tracking`
      ).slice(0, 120),
      backgroundTreatment: String(
        parsed.concept?.backgroundTreatment ||
          (isLightRecommended ? 'Warm daylight studio with hairline grid' : 'Sculpted obsidian studio with brand rim light')
      ).slice(0, 120),
      transitionLanguage: String(
        parsed.concept?.transitionLanguage || 'Diagonal wipes, optical curtains, and calibrated match cuts'
      ).slice(0, 120),
      pacingStrategy: String(
        parsed.concept?.pacingStrategy || 'Energetic opening hook, measured hero holds, decisive finale'
      ).slice(0, 120),
      recommendedTemplateId: recommendedStylePreset,
      reasoning: String(
        parsed.concept?.reasoning ||
          `Tailored motion choreography highlighting ${analysis.siteName}'s real layout structure, typography, and responsive craft.`
      ).slice(0, 280),
      generatedAt: Date.now(),
      mode: generationMode,
    };

    const normalized: VideoScene[] = parsed.scenes.slice(0, 9).map((item, idx) => {
      const comp = VALID_COMPONENTS.has(item.component as MotionComponentId)
        ? (item.component as MotionComponentId)
        : idx === 0
          ? 'KineticTypographyHook'
          : idx === parsed.scenes!.length - 1
            ? 'MultiDeviceFinalReveal'
            : 'HeroSectionReveal';
      const cam = VALID_CAMERAS.has(item.cameraMovement as CameraMovementId)
        ? (item.cameraMovement as CameraMovementId)
        : 'dolly-in';
      const trans = VALID_TRANSITIONS.has(item.transition as TransitionTypeId)
        ? (item.transition as TransitionTypeId)
        : 'diagonal-wipe';
      const bg = VALID_BACKGROUNDS.has(item.backgroundStyle as SceneBackgroundStyle)
        ? (item.backgroundStyle as SceneBackgroundStyle)
        : isLightRecommended
          ? 'swiss-light'
          : 'dark-studio';
      const sfx = VALID_SFX.has(item.sfxCue as SfxCueId)
        ? (item.sfxCue as SfxCueId)
        : 'subtle-whoosh';
      const easing = VALID_EASINGS.has(item.easing as EasingCurveId)
        ? (item.easing as EasingCurveId)
        : 'expo-out';

      const dur = Math.max(2, Math.min(18, Number(item.durationSec) || 5));

      return {
        id: `scene-${Date.now()}-${idx + 1}`,
        sceneNumber: idx + 1,
        name: String(item.name || `Scene ${idx + 1}`).slice(0, 60),
        component: comp,
        durationSec: Math.round(dur * 10) / 10,
        websiteElements: Array.isArray(item.websiteElements)
          ? item.websiteElements.map((e) => String(e)).slice(0, 6)
          : ['Captured Website Screenshot'],
        cameraMovement: cam,
        easing,
        animationDescription: String(
          item.animationDescription || 'Precision deterministic Remotion motion choreography.'
        ).slice(0, 240),
        transition: trans,
        backgroundStyle: bg,
        overlayTitle: String(item.overlayTitle || analysis.siteName).slice(0, 80),
        overlaySubtitle: String(item.overlaySubtitle || analysis.domain).slice(0, 120),
        sfxCue: sfx,
        renderEngine: 'deterministic',
        scrollStartPct:
          typeof item.scrollStartPct === 'number'
            ? Math.max(0, Math.min(1, item.scrollStartPct))
            : comp === 'WebsiteScroll'
              ? 0.06
              : 0,
        scrollEndPct:
          typeof item.scrollEndPct === 'number'
            ? Math.max(0, Math.min(1, item.scrollEndPct))
            : comp === 'WebsiteScroll'
              ? 0.94
              : 0.28,
      };
    });

    return {
      scenes: normalized,
      concept,
      recommendedStylePreset,
      source: 'gemini',
    };
  } catch (err) {
    console.warn(
      '[Gemini Creative Director] Falling back to deterministic engine:',
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

/**
 * Regenerates a single scene using Gemini (`gemini-4-hydrogen`) without rebuilding the entire timeline,
 * enforcing genuine component/camera/transition variation relative to the current scene.
 */
export async function regenerateSingleSceneWithGemini(params: {
  analysis: WebsiteAnalysis;
  scene: VideoScene;
  stylePreset: VideoStylePresetId;
  creativePrompt?: string;
  language?: PresentationLanguage;
}): Promise<VideoScene | null> {
  const ai = createServerGeminiClient();
  if (!ai) return null;

  const { analysis, scene, stylePreset, creativePrompt, language = 'en' } = params;
  const prompt = `Reimagine Scene ${scene.sceneNumber} ("${scene.name}") for website "${analysis.siteName}" (${analysis.domain}) in style "${stylePreset}".
Current component: ${scene.component}, camera: ${scene.cameraMovement}, transition: ${scene.transition}, background: ${scene.backgroundStyle}.
Pick a DIFFERENT motion component, camera movement, and transition so the scene feels genuinely refreshed while preserving ${scene.durationSec}s duration and staying 100% faithful to the real website.
${creativePrompt ? `User creative note: ${creativePrompt.slice(0, 300)}` : ''}
Language for overlayTitle/overlaySubtitle: ${language}.
Allowed components: KineticTypographyHook, BrandIdentityReveal, DigitalBlueprintReveal, WebsiteBuildReveal, HeroSectionReveal, ExplodedUiLayers, SplitScreenEditorial, BentoGridShowcase, ParallaxFloatingCards, CircularSpotlightReveal, WebsiteScroll, UIComponentHighlight, ImageMaskReveal, TypographyAnimation, DeviceTransition, ResponsiveShowcase, CinematicProjectIntro, MultiDeviceFinalReveal.
Allowed transitions: cross-dissolve, cinematic-wipe, zoom-through, slide-push, editorial-curtain, blur-morph, diagonal-wipe, circular-iris, match-cut-zoom, split-reveal.`;

  try {
    const response = await Promise.race([
      ai.models.generateContent({
        model: STORYBOARD_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a Senior Motion Designer refreshing one Remotion scene. Return valid JSON matching the schema.',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              component: { type: Type.STRING },
              cameraMovement: { type: Type.STRING },
              easing: { type: Type.STRING },
              animationDescription: { type: Type.STRING },
              transition: { type: Type.STRING },
              backgroundStyle: { type: Type.STRING },
              overlayTitle: { type: Type.STRING },
              overlaySubtitle: { type: Type.STRING },
              sfxCue: { type: Type.STRING },
            },
            required: ['name', 'component', 'animationDescription', 'overlayTitle'],
          },
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Single-scene AI refresh timed out')), 9000)
      ),
    ]);

    const rawText = (response.text || '').trim();
    if (!rawText) return null;
    const item = JSON.parse(rawText) as Record<string, unknown>;

    return {
      ...scene,
      name: String(item.name || scene.name).slice(0, 60),
      component: VALID_COMPONENTS.has(item.component as MotionComponentId)
        ? (item.component as MotionComponentId)
        : scene.component,
      cameraMovement: VALID_CAMERAS.has(item.cameraMovement as CameraMovementId)
        ? (item.cameraMovement as CameraMovementId)
        : scene.cameraMovement,
      easing: VALID_EASINGS.has(item.easing as EasingCurveId)
        ? (item.easing as EasingCurveId)
        : scene.easing,
      transition: VALID_TRANSITIONS.has(item.transition as TransitionTypeId)
        ? (item.transition as TransitionTypeId)
        : scene.transition,
      backgroundStyle: VALID_BACKGROUNDS.has(item.backgroundStyle as SceneBackgroundStyle)
        ? (item.backgroundStyle as SceneBackgroundStyle)
        : scene.backgroundStyle,
      sfxCue: VALID_SFX.has(item.sfxCue as SfxCueId)
        ? (item.sfxCue as SfxCueId)
        : scene.sfxCue,
      animationDescription: String(item.animationDescription || scene.animationDescription).slice(0, 240),
      overlayTitle: String(item.overlayTitle || scene.overlayTitle).slice(0, 80),
      overlaySubtitle: String(item.overlaySubtitle || scene.overlaySubtitle).slice(0, 120),
    };
  } catch {
    return null;
  }
}

export interface GenerateVeoClipInput {
  prompt: string;
  durationSec: number;
  aspectRatio: '16:9' | '9:16';
  resolution: '720p' | '1080p' | '4k';
  referenceImageDataUrl?: string;
  referenceImageDataUrls?: string[];
  store?: boolean;
  previousInteractionId?: string;
  projectSlug?: string;
  costApproved: boolean;
}

export interface ProviderTypedError extends Error {
  statusCode: number;
  code: string;
  troubleshooting: string;
  retryable: boolean;
  detail: AiApiErrorDetail;
}

function parseDataUrlImages(urls: string[]): Array<{ type: 'image'; mime_type: string; data: string }> {
  const parts: Array<{ type: 'image'; mime_type: string; data: string }> = [];
  for (const raw of urls.slice(0, 6)) {
    if (!raw || typeof raw !== 'string' || !raw.startsWith('data:image/')) continue;
    const commaIdx = raw.indexOf(',');
    if (commaIdx === -1) continue;
    const header = raw.slice(5, commaIdx);
    const mimeType = header.split(';')[0] || 'image/jpeg';
    const base64Data = raw.slice(commaIdx + 1);
    if (base64Data.length > 0 && base64Data.length < 15_000_000) {
      parts.push({
        type: 'image',
        mime_type: mimeType,
        data: base64Data,
      });
    }
  }
  return parts;
}

function extractNumericStatus(err: unknown): number | null {
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    for (const key of ['status', 'statusCode', 'httpStatus', 'code']) {
      const val = obj[key];
      if (typeof val === 'number' && val >= 400 && val <= 599) return val;
    }
    if (obj.response && typeof obj.response === 'object') {
      const status = (obj.response as Record<string, unknown>).status;
      if (typeof status === 'number' && status >= 400 && status <= 599) return status;
    }
    if (obj.error && typeof obj.error === 'object') {
      const code = (obj.error as Record<string, unknown>).code;
      if (typeof code === 'number' && code >= 400 && code <= 599) return code;
    }
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const match = msg.match(/\b(400|401|402|403|404|429|500|502|503|504)\b/);
  if (match) return Number(match[1]);
  if (/API_KEY_INVALID|INVALID_ARGUMENT/i.test(msg)) return 400;
  if (/UNAUTHENTICATED/i.test(msg)) return 401;
  if (/PAYMENT_REQUIRED|INSUFFICIENT_CREDITS/i.test(msg)) return 402;
  if (/PERMISSION_DENIED/i.test(msg)) return 403;
  if (/NOT_FOUND/i.test(msg)) return 404;
  if (/RESOURCE_EXHAUSTED|RATE_LIMIT/i.test(msg)) return 429;
  if (/UNAVAILABLE|INTERNAL/i.test(msg)) return 503;
  return null;
}

export function classifyProviderError(
  err: unknown,
  endpoint: string = OMNI_INTERACTIONS_ENDPOINT
): ProviderTypedError {
  const rawMessage = redactSecrets(err instanceof Error ? err.message : String(err ?? 'Unknown provider error'));
  const status = extractNumericStatus(err) ?? 502;
  const now = Date.now();

  let code = 'PROVIDER_API_ERROR';
  let message = rawMessage;
  let troubleshooting = 'Inspect Provider Diagnostics and retry after resolving the underlying error.';
  let retryable = false;

  if (status === 400) {
    if (/API_KEY_INVALID/i.test(rawMessage)) {
      code = 'API_KEY_INVALID';
      message = `400 Invalid Gemini API Key: ${rawMessage}`;
      troubleshooting =
        'Your server-side GEMINI_API_KEY was rejected as invalid. Select or update a valid billing-enabled key in Settings > Secrets.';
    } else {
      code = 'INVALID_REQUEST';
      message = `400 Invalid request or unsupported parameters: ${rawMessage}`;
      troubleshooting =
        'Check clip duration (3s–10s with start/end frames, 3s–15s standalone), resolution (720p/1080p/4k), aspect ratio (16:9 or 9:16), and reference image count (max 6). Do not retry without fixing the request parameters.';
    }
    retryable = false;
  } else if (status === 401) {
    code = 'UNAUTHORIZED';
    message = `401 Invalid authentication: ${rawMessage}`;
    troubleshooting =
      'The server-side GEMINI_API_KEY failed authentication. Verify your API key in Settings > Secrets.';
    retryable = false;
  } else if (status === 402) {
    code = 'INSUFFICIENT_CREDITS';
    message = `402 Insufficient prepaid credits: ${rawMessage}`;
    troubleshooting =
      'Your Google AI / Cloud account has insufficient prepaid credits or billing balance for Gemini Omni video generation. Add credits or switch to Google Flow — External Workflow.';
    retryable = false;
  } else if (status === 403) {
    code = 'PERMISSION_DENIED';
    message = `403 Missing permissions or access: ${rawMessage}`;
    troubleshooting =
      'Your Google Cloud project or API key does not have permission or paid billing enabled for gemini-omni-1.2-flash. Check API key restrictions and billing tier in Settings > Secrets, or use Google Flow — External Workflow (Gemini API uses separate billing, not Google Flow subscription credits).';
    retryable = false;
  } else if (status === 404) {
    code = 'MODEL_OR_ENDPOINT_NOT_FOUND';
    message = `404 Model or endpoint unavailable (${OMNI_VIDEO_MODEL} on ${OMNI_API_VERSION}): ${rawMessage}`;
    troubleshooting =
      `Verified request targeted ${endpoint} (${OMNI_API_VERSION}). If 404 persists, your Google Cloud project or region may not yet have access enabled for ${OMNI_VIDEO_MODEL} on the v1beta Interactions API. Run "Verify API Access" or use Google Flow — External Workflow.`;
    retryable = false;
  } else if (status === 429) {
    code = 'RATE_LIMIT_OR_QUOTA_EXCEEDED';
    message = `429 Rate limit or quota exceeded: ${rawMessage}`;
    troubleshooting =
      'Your API key hit a rate limit or free-tier quota wall (gemini-omni-1.2-flash requires a paid billing tier). Wait for quota reset, select a billing-enabled API key in Settings > Secrets, or use Google Flow — External Workflow.';
    retryable = false;
  } else if (status === 500 || status === 502 || status === 503 || status === 504) {
    code = 'PROVIDER_TEMPORARY_FAILURE';
    message = `${status} Temporary Google provider service error: ${rawMessage}`;
    troubleshooting =
      'Google Gemini Omni returned a temporary server error or timed out. Wait a moment and retry this individual clip (your previously completed clips are preserved).';
    retryable = true;
  } else {
    code = 'PROVIDER_API_ERROR';
    message = rawMessage;
    troubleshooting =
      'Check network connectivity and run "Verify API Access" in Provider Diagnostics.';
    retryable = /timeout|ECONNRESET|ETIMEDOUT|fetch failed/i.test(rawMessage);
  }

  const detail: AiApiErrorDetail = {
    statusCode: status,
    code,
    message,
    troubleshooting,
    retryable,
    endpoint,
    apiVersion: OMNI_API_VERSION,
    timestamp: now,
  };

  const typed = new Error(message) as ProviderTypedError;
  typed.statusCode = status;
  typed.code = code;
  typed.troubleshooting = troubleshooting;
  typed.retryable = retryable;
  typed.detail = detail;
  return typed;
}

function recordDiagnosticError(detail: AiApiErrorDetail): void {
  lastDiagnosticsState.lastError = detail;
  if (detail.statusCode === 401 || detail.code === 'API_KEY_INVALID') {
    lastDiagnosticsState.authStatus = 'invalid_key';
    lastDiagnosticsState.accessStatus = 'restricted';
  } else if (detail.statusCode === 403) {
    lastDiagnosticsState.authStatus = 'permission_denied';
    lastDiagnosticsState.accessStatus = 'restricted';
  } else if (detail.statusCode === 404) {
    lastDiagnosticsState.accessStatus = 'not_found';
  } else if (detail.statusCode === 429) {
    lastDiagnosticsState.accessStatus = 'rate_limited';
    lastDiagnosticsState.quotaStatus = 'Quota or rate limit exceeded (HTTP 429).';
  } else if (detail.statusCode === 402) {
    lastDiagnosticsState.quotaStatus = 'Insufficient prepaid credits (HTTP 402).';
  }
}

export async function getProviderDiagnosticsSnapshot(): Promise<AiProviderDiagnostics> {
  const apiKeyConfigured = Boolean(getApiKey());
  const ffmpegAvailable = await isFfmpegAvailable();
  const authStatus: AiProviderDiagnostics['authStatus'] = !apiKeyConfigured
    ? 'missing_key'
    : lastDiagnosticsState.authStatus === 'missing_key'
      ? 'configured_unverified'
      : lastDiagnosticsState.authStatus;

  return {
    provider: 'Google Gemini Omni — Automatic API Generation (Interactions API)',
    model: OMNI_VIDEO_MODEL,
    apiVersion: OMNI_API_VERSION,
    endpoint: OMNI_INTERACTIONS_ENDPOINT,
    modelInfoEndpoint: OMNI_MODEL_INFO_ENDPOINT,
    sdkVersion: `@google/genai ${GENAI_SDK_VERSION}`,
    authStatus,
    accessStatus: apiKeyConfigured ? lastDiagnosticsState.accessStatus : 'unverified',
    quotaStatus: apiKeyConfigured
      ? lastDiagnosticsState.quotaStatus
      : 'No server-side GEMINI_API_KEY configured in Settings > Secrets.',
    billingNote:
      'Gemini Omni API uses separate Google AI / Cloud API billing tied to your server-side GEMINI_API_KEY — it does NOT consume Google Flow subscription credits.',
    ffmpegAvailable,
    supportedDurationsSec: [3, 4, 5, 6, 7, 8, 9, 10, 12, 15],
    supportedAspectRatios: ['16:9', '9:16'],
    supportedResolutions: ['720p', '1080p', '4k'],
    supportsImageToVideo: true,
    modelMetadata: lastDiagnosticsState.modelMetadata,
    lastError: lastDiagnosticsState.lastError,
    checkedAt: lastDiagnosticsState.checkedAt,
  };
}

/**
 * Non-paid pre-flight check against `GET https://generativelanguage.googleapis.com/v1beta/models/gemini-omni-1.2-flash`.
 * Verifies API key validity and v1beta model visibility WITHOUT incurring video generation charges.
 */
export async function verifyGeminiOmniAccess(): Promise<AiProviderDiagnostics> {
  const apiKey = getApiKey();
  const ffmpegAvailable = await isFfmpegAvailable();
  const now = Date.now();

  if (!apiKey) {
    lastDiagnosticsState = {
      authStatus: 'missing_key',
      accessStatus: 'unverified',
      quotaStatus: 'No GEMINI_API_KEY configured on the server (Settings > Secrets).',
      modelMetadata: null,
      lastError: {
        statusCode: 401,
        code: 'MISSING_API_KEY',
        message: 'Server-side GEMINI_API_KEY is not configured.',
        troubleshooting:
          'Add a billing-enabled GEMINI_API_KEY in AI Studio Settings > Secrets, or use Google Flow — External Workflow.',
        retryable: false,
        endpoint: OMNI_MODEL_INFO_ENDPOINT,
        apiVersion: OMNI_API_VERSION,
        timestamp: now,
      },
      checkedAt: now,
    };
    return getProviderDiagnosticsSnapshot();
  }

  try {
    const res = await fetch(OMNI_MODEL_INFO_ENDPOINT, {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey,
        Accept: 'application/json',
        'User-Agent': 'aistudio-build',
      },
    });

    const rateRemaining =
      res.headers.get('x-ratelimit-remaining') || res.headers.get('x-goog-quota-remaining');
    const rateLimit = res.headers.get('x-ratelimit-limit');

    let bodyJson: Record<string, unknown> | null = null;
    try {
      bodyJson = (await res.json()) as Record<string, unknown>;
    } catch {
      bodyJson = null;
    }

    if (res.ok && bodyJson) {
      const methods = Array.isArray(bodyJson.supportedGenerationMethods)
        ? bodyJson.supportedGenerationMethods.map((m) => String(m))
        : undefined;
      lastDiagnosticsState = {
        authStatus: 'authenticated',
        accessStatus: 'accessible',
        quotaStatus: rateRemaining
          ? `Rate-limit remaining: ${rateRemaining}${rateLimit ? ` / ${rateLimit}` : ''}. Paid billing tier required for video generation.`
          : 'API key valid & model visible on v1beta. Google does not expose credit balance via metadata endpoint; run "Test Video API" (1 short 6s clip) to verify paid video generation quota.',
        modelMetadata: {
          name: typeof bodyJson.name === 'string' ? bodyJson.name : `models/${OMNI_VIDEO_MODEL}`,
          displayName: typeof bodyJson.displayName === 'string' ? bodyJson.displayName : OMNI_VIDEO_MODEL,
          version: typeof bodyJson.version === 'string' ? bodyJson.version : OMNI_API_VERSION,
          description: typeof bodyJson.description === 'string' ? bodyJson.description : undefined,
          supportedGenerationMethods: methods,
        },
        lastError: null,
        checkedAt: now,
      };
      return {
        ...(await getProviderDiagnosticsSnapshot()),
        ffmpegAvailable,
      };
    }

    const errPayload = bodyJson?.error as Record<string, unknown> | undefined;
    const providerMsg =
      (typeof errPayload?.message === 'string' && errPayload.message) ||
      `HTTP ${res.status} ${res.statusText}`;

    const syntheticErr = Object.assign(new Error(providerMsg), { status: res.status });
    const classified = classifyProviderError(syntheticErr, OMNI_MODEL_INFO_ENDPOINT);

    lastDiagnosticsState = {
      authStatus:
        res.status === 401 || classified.code === 'API_KEY_INVALID'
          ? 'invalid_key'
          : res.status === 403
            ? 'permission_denied'
            : 'authenticated',
      accessStatus:
        res.status === 404
          ? 'not_found'
          : res.status === 429
            ? 'rate_limited'
            : res.status === 403 || res.status === 401
              ? 'restricted'
              : 'error',
      quotaStatus:
        res.status === 429
          ? 'Quota or rate limit exceeded (HTTP 429).'
          : res.status === 402
            ? 'Insufficient prepaid credits (HTTP 402).'
            : `Metadata probe returned HTTP ${res.status}.`,
      modelMetadata: null,
      lastError: classified.detail,
      checkedAt: now,
    };

    return getProviderDiagnosticsSnapshot();
  } catch (err) {
    const classified = classifyProviderError(err, OMNI_MODEL_INFO_ENDPOINT);
    lastDiagnosticsState = {
      authStatus: 'configured_unverified',
      accessStatus: 'error',
      quotaStatus: 'Unable to reach Google Gemini v1beta endpoint.',
      modelMetadata: null,
      lastError: classified.detail,
      checkedAt: now,
    };
    return getProviderDiagnosticsSnapshot();
  }
}

export interface ExtractedVideoPart {
  data?: string;
  uri?: string;
  mime_type?: string;
}

/**
 * Defensively extracts the generated video block from an Interactions API response,
 * supporting both the SDK convenience getter `interaction.output_video` and raw
 * `interaction.steps[].content` / `interaction.outputs[]` video blocks.
 */
export function extractVideoPartFromInteraction(interaction: unknown): ExtractedVideoPart | null {
  if (!interaction || typeof interaction !== 'object') return null;
  const obj = interaction as Record<string, unknown>;

  const direct = obj.output_video as ExtractedVideoPart | null | undefined;
  if (direct && (direct.data || direct.uri)) {
    return {
      data: typeof direct.data === 'string' ? direct.data : undefined,
      uri: typeof direct.uri === 'string' ? direct.uri : undefined,
      mime_type: typeof direct.mime_type === 'string' ? direct.mime_type : 'video/mp4',
    };
  }

  // Fallback 1: scan `interaction.steps` from last to first for a `model_output` video content block
  if (Array.isArray(obj.steps)) {
    for (let i = obj.steps.length - 1; i >= 0; i--) {
      const step = obj.steps[i] as Record<string, unknown> | null;
      if (!step || !Array.isArray(step.content)) continue;
      for (let j = step.content.length - 1; j >= 0; j--) {
        const part = step.content[j] as Record<string, unknown> | null;
        if (part && part.type === 'video' && (typeof part.data === 'string' || typeof part.uri === 'string')) {
          return {
            data: typeof part.data === 'string' ? part.data : undefined,
            uri: typeof part.uri === 'string' ? part.uri : undefined,
            mime_type: typeof part.mime_type === 'string' ? part.mime_type : 'video/mp4',
          };
        }
      }
    }
  }

  // Fallback 2: scan `interaction.outputs` array (raw REST schema variant)
  if (Array.isArray(obj.outputs)) {
    for (let i = obj.outputs.length - 1; i >= 0; i--) {
      const part = obj.outputs[i] as Record<string, unknown> | null;
      if (part && part.type === 'video' && (typeof part.data === 'string' || typeof part.uri === 'string')) {
        return {
          data: typeof part.data === 'string' ? part.data : undefined,
          uri: typeof part.uri === 'string' ? part.uri : undefined,
          mime_type: typeof part.mime_type === 'string' ? part.mime_type : 'video/mp4',
        };
      }
    }
  }

  return null;
}

/**
 * Generates a cinematic AI video clip using Google Gemini Omni (`gemini-omni-1.2-flash`)
 * explicitly pinned to the official `v1beta` Interactions API
 * (`https://generativelanguage.googleapis.com/v1beta/interactions`).
 * Preserves original provider MP4 bytes verbatim (zero re-encoding) and validates
 * size, MIME type, duration, resolution, and 3-point frame playability via `ffprobe`/FFmpeg.
 */
export async function generateVeoClip(
  input: GenerateVeoClipInput
): Promise<{
  clipId: string;
  clipUrl: string;
  interactionId?: string;
  mimeType: string;
  sizeBytes: number;
  probe: ServerVideoProbeResult;
  model: string;
  apiVersion: string;
  endpoint: string;
}> {
  if (!input.costApproved) {
    const err = Object.assign(
      new Error('Explicit user cost approval is required before submitting a paid Gemini Omni video request.'),
      { status: 400 }
    );
    const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
    classified.code = 'COST_APPROVAL_REQUIRED';
    throw classified;
  }

  const ai = createServerOmniInteractionsClient();
  if (!ai) {
    const err = Object.assign(
      new Error('No server-side GEMINI_API_KEY is configured in Settings > Secrets.'),
      { status: 401 }
    );
    const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
    classified.code = 'PAID_KEY_REQUIRED';
    recordDiagnosticError(classified.detail);
    throw classified;
  }

  const prompt = (input.prompt || '').trim();
  if (prompt.length < 8) {
    const err = Object.assign(
      new Error('Please provide a descriptive scene prompt (at least 8 characters).'),
      { status: 400 }
    );
    const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
    classified.code = 'INVALID_PROMPT';
    throw classified;
  }

  const combinedImageUrls = [
    ...(Array.isArray(input.referenceImageDataUrls) ? input.referenceImageDataUrls : []),
    ...(input.referenceImageDataUrl ? [input.referenceImageDataUrl] : []),
  ];
  const imageParts = parseDataUrlImages(combinedImageUrls);

  // Respect gemini-omni-1.2-flash duration limits:
  // - 3s..10s when using 2-frame interpolation or chained extension (`previous_interaction_id`)
  // - 3s..15s standalone
  const maxAllowedDuration =
    Boolean(input.previousInteractionId) || imageParts.length === 2 ? 10 : 15;
  const clampedDuration = Math.max(
    3,
    Math.min(maxAllowedDuration, Math.round(input.durationSec || 6))
  );

  const aspectRatio: '16:9' | '9:16' = input.aspectRatio === '9:16' ? '9:16' : '16:9';
  const resolution: '720p' | '1080p' | '4k' =
    input.resolution === '4k' ? '4k' : input.resolution === '1080p' ? '1080p' : '720p';

  const interactionInput: string | Array<Record<string, string>> =
    imageParts.length > 0
      ? [...imageParts, { type: 'text', text: prompt }]
      : prompt;

  const requestPayload: Record<string, unknown> = {
    model: OMNI_VIDEO_MODEL,
    api_version: OMNI_API_VERSION,
    input: interactionInput,
    background: false,
    store: input.store === true,
    stream: false,
    response_format: {
      type: 'video',
      aspect_ratio: aspectRatio,
      duration: `${clampedDuration}s`,
      resolution,
    },
  };

  if (input.previousInteractionId) {
    requestPayload.previous_interaction_id = input.previousInteractionId;
  }

  try {
    const interactionsApi = (ai as unknown as {
      interactions: {
        create: (
          req: Record<string, unknown>,
          opts?: Record<string, unknown>
        ) => Promise<Record<string, unknown>>;
      };
    }).interactions;

    let interaction: Record<string, unknown>;
    try {
      interaction = await interactionsApi.create(requestPayload, { timeout: 300000 });
    } catch (firstErr) {
      // Never retry permanent config/auth/billing/not-found/quota errors (400/401/402/403/404/429).
      // Only drop `previous_interaction_id` when the error specifically complains about chaining.
      const firstStatus = extractNumericStatus(firstErr);
      const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      const isChainSpecificIssue =
        Boolean(input.previousInteractionId) &&
        firstStatus === 400 &&
        /previous_interaction_id|interaction.*not found|cannot chain/i.test(firstMsg);

      if (isChainSpecificIssue) {
        const fallbackPayload = { ...requestPayload };
        delete fallbackPayload.previous_interaction_id;
        interaction = await interactionsApi.create(fallbackPayload, { timeout: 300000 });
      } else {
        throw firstErr;
      }
    }

    const videoPart = extractVideoPartFromInteraction(interaction);
    if (!videoPart || (!videoPart.data && !videoPart.uri)) {
      throw Object.assign(
        new Error(
          `Gemini Omni (${OMNI_VIDEO_MODEL} via ${OMNI_API_VERSION}) completed without returning video data or URI in the interaction response.`
        ),
        { status: 502 }
      );
    }

    ensureVeoDir();
    pruneExpiredVeoClips();

    const clipId = crypto.randomUUID();
    const mimeType = videoPart.mime_type || 'video/mp4';
    const format: VideoFormat = mimeType.includes('webm') ? 'webm' : 'mp4';
    const slug = sanitizeSlug(input.projectSlug || 'ai-video');
    const filename = `${slug}-clip-${clipId.slice(0, 8)}.${format}`;
    const filePath = path.resolve(VEO_CLIPS_DIR, `${clipId}.${format}`);
    if (!filePath.startsWith(VEO_CLIPS_DIR + path.sep)) {
      throw new Error('Invalid clip storage path.');
    }

    let buf: Buffer;
    if (videoPart.data) {
      const cleanedB64 = videoPart.data.replace(/^data:video\/[a-z0-9.+-]+;base64,/i, '').trim();
      buf = Buffer.from(cleanedB64, 'base64');
    } else if (videoPart.uri) {
      const apiKey = getApiKey();
      let dlRes = await fetch(videoPart.uri, {
        headers: apiKey ? { 'x-goog-api-key': apiKey } : undefined,
      });
      if (!dlRes.ok && apiKey && (dlRes.status === 401 || dlRes.status === 403)) {
        const sep = videoPart.uri.includes('?') ? '&' : '?';
        dlRes = await fetch(`${videoPart.uri}${sep}key=${encodeURIComponent(apiKey)}`);
      }
      if (!dlRes.ok) {
        throw Object.assign(
          new Error(`Failed to download provider video artifact (HTTP ${dlRes.status}).`),
          { status: dlRes.status }
        );
      }
      buf = Buffer.from(await dlRes.arrayBuffer());
    } else {
      throw new Error('Provider returned no video payload.');
    }

    if (buf.length < 2048) {
      throw Object.assign(
        new Error(`Provider returned an unexpectedly small video payload (${buf.length} bytes).`),
        { status: 502 }
      );
    }

    fs.writeFileSync(filePath, buf);

    // Validate original provider video bytes on disk WITHOUT re-encoding
    const probe = await probeAndValidateAnyVideoFile(filePath, format);
    if (!probe.valid) {
      fs.rmSync(filePath, { force: true });
      throw Object.assign(
        new Error(
          `Provider returned an invalid or corrupted video file: ${probe.validationNotes?.join('; ') || 'failed ffprobe validation'}`
        ),
        { status: 502 }
      );
    }

    const now = Date.now();
    veoClipRegistry.set(clipId, {
      clipId,
      filePath,
      filename,
      createdAt: now,
      lastAccessedAt: now,
      mimeType,
      sizeBytes: buf.length,
      probe,
    });

    // Mark provider diagnostics healthy after a real validated generation
    lastDiagnosticsState.authStatus = 'authenticated';
    lastDiagnosticsState.accessStatus = 'accessible';
    lastDiagnosticsState.lastError = null;
    lastDiagnosticsState.checkedAt = now;

    return {
      clipId,
      clipUrl: `/api/video/ai/clip/${clipId}`,
      interactionId: typeof interaction?.id === 'string' ? interaction.id : undefined,
      mimeType,
      sizeBytes: buf.length,
      probe,
      model: OMNI_VIDEO_MODEL,
      apiVersion: OMNI_API_VERSION,
      endpoint: OMNI_INTERACTIONS_ENDPOINT,
    };
  } catch (err) {
    const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
    recordDiagnosticError(classified.detail);
    throw classified;
  }
}

/**
 * Runs a single low-cost verification clip (`6s`, `720p`, `16:9`, 1 reference image)
 * against `gemini-omni-1.2-flash` on `v1beta` before enabling full 6-scene generation.
 */
export async function runGeminiOmniTestClip(input: {
  prompt?: string;
  referenceImageDataUrl?: string;
  projectSlug?: string;
  costApproved: boolean;
}): Promise<AiApiTestClipResult> {
  const safePrompt =
    (input.prompt || '').trim() ||
    'Smooth cinematic website interface reveal with clean studio lighting, gentle camera push-in, crisp typography, and refined depth of field.';

  const result = await generateVeoClip({
    prompt: safePrompt,
    durationSec: 6,
    aspectRatio: '16:9',
    resolution: '720p',
    referenceImageDataUrl: input.referenceImageDataUrl,
    store: false,
    projectSlug: `${input.projectSlug || 'website'}-api-test`,
    costApproved: input.costApproved,
  });

  return {
    clipId: result.clipId,
    clipUrl: result.clipUrl,
    interactionId: result.interactionId,
    mimeType: result.mimeType,
    sizeBytes: result.sizeBytes,
    probe: result.probe,
    model: result.model,
    apiVersion: result.apiVersion,
    endpoint: result.endpoint,
    durationSec: 6,
    resolution: '720p',
    aspectRatio: '16:9',
    testedAt: Date.now(),
  };
}

export function getAiVideoClipFile(clipId: string): {
  filePath: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  probe?: ServerVideoProbeResult;
} | null {
  pruneExpiredVeoClips();
  if (!/^[a-f0-9-]{36}$/i.test(clipId)) return null;
  const entry = veoClipRegistry.get(clipId);
  if (!entry) return null;
  const resolved = path.resolve(entry.filePath);
  if (!resolved.startsWith(VEO_CLIPS_DIR + path.sep) || !fs.existsSync(resolved)) {
    return null;
  }
  const stat = fs.statSync(resolved);
  if (stat.size <= 0) return null;
  entry.lastAccessedAt = Date.now();
  return {
    filePath: resolved,
    filename: entry.filename,
    mimeType: entry.mimeType,
    sizeBytes: stat.size,
    probe: entry.probe,
  };
}

// Backward-compatible alias used by /api/video/veo/clip/:clipId
export function getVeoClipFile(clipId: string): { filePath: string; mimeType: string } | null {
  const entry = getAiVideoClipFile(clipId);
  if (!entry) return null;
  return { filePath: entry.filePath, mimeType: entry.mimeType };
}

function runFfmpegCommand(args: string[]): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', args, { shell: false, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString('utf8')).slice(-3000);
    });
    proc.on('error', (err) => resolve({ code: -1, stderr: err.message }));
    proc.on('close', (code) => resolve({ code, stderr }));
  });
}

/**
 * Assembles 1 or more validated AI video clips on the server:
 * - Single clip: zero re-encoding — returns the exact validated original provider MP4 bytes directly.
 * - Multi-clip: only runs when FFmpeg is verified available; attempts lossless stream-copy concat
 *   first (`-c copy -movflags +faststart`), falling back to normalized H.264 `yuv420p` only when
 *   clip streams differ. Always validates final output via `probeAndValidateAnyVideoFile`.
 */
export async function assembleAiClipsOnServer(params: {
  clipIds: string[];
  projectSlug?: string;
  aspectRatio?: '16:9' | '9:16';
  resolution?: '720p' | '1080p' | '4k';
  engineLabel?: string;
}): Promise<{
  artifact: RenderedVideoArtifact;
  assemblyMode: 'single-clip-passthrough' | 'lossless-concat' | 'normalized-h264';
}> {
  const resolvedEntries: StoredAiClipEntry[] = [];
  for (const id of params.clipIds) {
    const entry = veoClipRegistry.get(id);
    if (!entry || !fs.existsSync(entry.filePath)) {
      throw new Error(`AI video clip ${id} is missing or expired.`);
    }
    resolvedEntries.push(entry);
  }
  if (resolvedEntries.length === 0) {
    throw new Error('No validated AI video clips provided for assembly.');
  }

  const slug = sanitizeSlug(params.projectSlug || 'ai-website-presentation');
  const engineLabel = params.engineLabel || `Google Gemini Omni (${OMNI_VIDEO_MODEL} · ${OMNI_API_VERSION})`;

  // Single clip: ZERO re-encoding — return original validated provider bytes directly!
  if (resolvedEntries.length === 1) {
    const single = resolvedEntries[0];
    const probe = single.probe || (await probeAndValidateAnyVideoFile(single.filePath, 'mp4'));
    if (!probe.valid) {
      throw new Error(
        `Provider MP4 failed validation: ${probe.validationNotes?.join('; ') || 'corrupted stream'}`
      );
    }
    single.filename = `${slug}-ai-video.mp4`;
    single.lastAccessedAt = Date.now();

    return {
      assemblyMode: 'single-clip-passthrough',
      artifact: {
        jobId: single.clipId,
        downloadUrl: `/api/video/ai/clip/${single.clipId}`,
        filename: single.filename,
        format: 'mp4',
        width: probe.width,
        height: probe.height,
        fps: probe.fps,
        durationSec: probe.durationSec,
        fileSizeBytes: single.sizeBytes,
        codec: `${probe.videoCodec.toUpperCase()} (Original Provider Stream)`,
        renderedAt: Date.now(),
        renderer: `${engineLabel} (Direct Provider MP4 — Zero Re-Encoding)`,
        ffmpegVersion: 'N/A (Direct Provider Passthrough)',
        exitCode: 0,
        frameCount: probe.frameCount,
        probe,
      },
    };
  }

  const ffmpegOk = await isFfmpegAvailable();
  if (!ffmpegOk) {
    throw new Error(
      'No verified video assembly engine (FFmpeg) is available on this server to combine multiple clips. Download individual clip MP4s or export the All-Clips ZIP instead.'
    );
  }

  // Multi-clip assembly
  ensureVeoDir();
  const assembledId = crypto.randomUUID();
  const listPath = path.resolve(VEO_CLIPS_DIR, `${assembledId}-concat.txt`);
  const outPath = path.resolve(VEO_CLIPS_DIR, `${assembledId}.mp4`);
  if (!outPath.startsWith(VEO_CLIPS_DIR + path.sep)) {
    throw new Error('Invalid assembled video path.');
  }

  const concatManifest = resolvedEntries
    .map((entry) => `file '${entry.filePath.replace(/'/g, "'\\''")}'`)
    .join('\n');
  fs.writeFileSync(listPath, concatManifest, 'utf8');

  let assemblyMode: 'lossless-concat' | 'normalized-h264' = 'lossless-concat';
  let ffmpegStderr = '';

  try {
    // 1. Try lossless stream-copy concat first (no re-encoding!)
    const lossless = await runFfmpegCommand([
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listPath,
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      outPath,
    ]);
    ffmpegStderr = lossless.stderr;

    let probe: ServerVideoProbeResult | null = null;
    if (lossless.code === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 2048) {
      probe = await probeAndValidateAnyVideoFile(outPath, 'mp4');
    }

    // 2. Fallback to clean normalized H.264 yuv420p concat only if stream-copy failed
    if (!probe || !probe.valid) {
      assemblyMode = 'normalized-h264';
      fs.rmSync(outPath, { force: true });

      const firstProbe = resolvedEntries[0].probe;
      const targetW = firstProbe?.width || (params.aspectRatio === '9:16' ? 720 : 1280);
      const targetH = firstProbe?.height || (params.aspectRatio === '9:16' ? 1280 : 720);
      const evenW = targetW % 2 === 0 ? targetW : targetW - 1;
      const evenH = targetH % 2 === 0 ? targetH : targetH - 1;

      const normalized = await runFfmpegCommand([
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listPath,
        '-vf',
        `scale=${evenW}:${evenH}:force_original_aspect_ratio=decrease,pad=${evenW}:${evenH}:(ow-iw)/2:(oh-ih)/2:color=black,fps=30`,
        '-c:v',
        'libx264',
        '-profile:v',
        'high',
        '-level:v',
        '4.2',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'veryfast',
        '-crf',
        '18',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        outPath,
      ]);
      ffmpegStderr = normalized.stderr;

      if (normalized.code !== 0 || !fs.existsSync(outPath)) {
        throw new Error(
          `Failed to assemble AI video clips with FFmpeg: ${normalized.stderr || 'unknown FFmpeg error'}`
        );
      }

      probe = await probeAndValidateAnyVideoFile(outPath, 'mp4');
      if (!probe.valid) {
        fs.rmSync(outPath, { force: true });
        throw new Error(
          `Assembled AI MP4 failed validation: ${probe.validationNotes?.join('; ') || 'corrupt output'}`
        );
      }
    }

    const stat = fs.statSync(outPath);
    const filename = `${slug}-ai-full-video.mp4`;
    const now = Date.now();
    veoClipRegistry.set(assembledId, {
      clipId: assembledId,
      filePath: outPath,
      filename,
      createdAt: now,
      lastAccessedAt: now,
      mimeType: 'video/mp4',
      sizeBytes: stat.size,
      probe,
    });

    const ffmpegVersion = await getFfmpegVersion();

    return {
      assemblyMode,
      artifact: {
        jobId: assembledId,
        downloadUrl: `/api/video/ai/clip/${assembledId}`,
        filename,
        format: 'mp4',
        width: probe.width,
        height: probe.height,
        fps: probe.fps,
        durationSec: probe.durationSec,
        fileSizeBytes: stat.size,
        codec:
          assemblyMode === 'lossless-concat'
            ? `${probe.videoCodec.toUpperCase()} (Lossless Concat)`
            : 'H.264 (libx264)',
        renderedAt: now,
        renderer:
          assemblyMode === 'lossless-concat'
            ? `${engineLabel} + Lossless FFmpeg Concat`
            : `${engineLabel} + Normalized H.264 Assembly`,
        ffmpegVersion,
        exitCode: 0,
        frameCount: probe.frameCount,
        probe,
        stderrTail: ffmpegStderr,
      },
    };
  } finally {
    fs.rmSync(listPath, { force: true });
  }
}

export interface StartFullAiVideoJobInput {
  engine: 'gemini-omni' | 'google-veo';
  aspectRatio: '16:9' | '9:16';
  resolution: '720p' | '1080p' | '4k';
  targetDurationSec: number;
  projectSlug?: string;
  costApproved: boolean;
  clips: Array<{
    clipIndex: number;
    sceneNumbers: number[];
    sceneTitle: string;
    prompt: string;
    durationSec: number;
    referenceImageDataUrls?: string[];
    useChainedPreviousInteraction?: boolean;
  }>;
}

/**
 * Starts a coordinated multi-scene AI video generation job using `gemini-omni-1.2-flash`
 * on the official `v1beta` Interactions API.
 * - Preserves all successful clips if another scene fails
 * - Immediately stops on permanent configuration/auth/billing/404 errors (no pointless retries)
 * - Supports individual failed scene retries via `retryAiJobClip`
 * - Only assembles a combined MP4 if a verified FFmpeg engine is available
 */
export function startFullAiVideoJob(input: StartFullAiVideoJobInput): AiFullVideoJobStatus {
  if (!input.costApproved) {
    const classified = classifyProviderError(
      Object.assign(
        new Error('Explicit user confirmation is required before running paid Gemini Omni video generation.'),
        { status: 400 }
      ),
      OMNI_INTERACTIONS_ENDPOINT
    );
    classified.code = 'COST_APPROVAL_REQUIRED';
    throw classified;
  }

  if (!getApiKey()) {
    const classified = classifyProviderError(
      Object.assign(
        new Error('No billing-enabled GEMINI_API_KEY is configured in Settings > Secrets.'),
        { status: 401 }
      ),
      OMNI_INTERACTIONS_ENDPOINT
    );
    classified.code = 'PAID_KEY_REQUIRED';
    recordDiagnosticError(classified.detail);
    throw classified;
  }

  if (!Array.isArray(input.clips) || input.clips.length === 0 || input.clips.length > 12) {
    const classified = classifyProviderError(
      Object.assign(new Error('AI full-video job requires between 1 and 12 planned clips.'), { status: 400 }),
      OMNI_INTERACTIONS_ENDPOINT
    );
    classified.code = 'INVALID_CLIPS';
    throw classified;
  }

  pruneExpiredVeoClips();

  const jobId = crypto.randomUUID();
  const now = Date.now();
  const aspectRatio: '16:9' | '9:16' = input.aspectRatio === '9:16' ? '9:16' : '16:9';
  const resolution: '720p' | '1080p' | '4k' =
    input.resolution === '4k' ? '4k' : input.resolution === '1080p' ? '1080p' : '720p';

  const storedSpecs: StoredJobClipSpec[] = input.clips.map((c, idx) => ({
    clipIndex: idx,
    sceneNumbers: Array.isArray(c.sceneNumbers) ? c.sceneNumbers : [idx + 1],
    sceneTitle: String(c.sceneTitle || `Scene ${idx + 1}`).slice(0, 120),
    prompt: String(c.prompt || '').slice(0, 4000),
    durationSec: Math.max(3, Math.min(10, Math.round(Number(c.durationSec) || 6))),
    referenceImageDataUrls: Array.isArray(c.referenceImageDataUrls)
      ? c.referenceImageDataUrls.slice(0, 6)
      : undefined,
    useChainedPreviousInteraction: c.useChainedPreviousInteraction === true,
  }));

  const clipRecords: AiClipGenerationRecord[] = storedSpecs.map((spec) => ({
    clipIndex: spec.clipIndex,
    sceneNumbers: spec.sceneNumbers,
    sceneTitle: spec.sceneTitle,
    prompt: spec.prompt,
    durationSec: spec.durationSec,
    status: 'queued',
  }));

  const job: AiFullVideoJobStatus = {
    jobId,
    engine: input.engine === 'google-veo' ? 'google-veo' : 'gemini-omni',
    model: OMNI_VIDEO_MODEL,
    apiVersion: OMNI_API_VERSION,
    endpoint: OMNI_INTERACTIONS_ENDPOINT,
    status: 'generating',
    aspectRatio,
    resolution,
    targetDurationSec: Math.max(3, Math.min(90, Math.round(Number(input.targetDurationSec) || 30))),
    clips: clipRecords,
    finalArtifact: null,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };

  aiFullVideoJobs.set(jobId, job);
  aiJobClipSpecs.set(jobId, { projectSlug: input.projectSlug, clips: storedSpecs });
  aiJobAbortFlags.set(jobId, false);

  void (async () => {
    const ffmpegAvailable = await isFfmpegAvailable();
    job.ffmpegAvailable = ffmpegAvailable;
    let lastInteractionId: string | undefined;
    let haltedOnPermanentError = false;

    try {
      for (let i = 0; i < storedSpecs.length; i++) {
        if (aiJobAbortFlags.get(jobId)) {
          job.status = 'aborted';
          job.error = 'Generation cancelled by user.';
          job.updatedAt = Date.now();
          return;
        }

        const spec = storedSpecs[i];
        const rec = job.clips[i];
        rec.status = 'generating';
        rec.startedAt = Date.now();
        rec.error = undefined;
        rec.errorStatusCode = undefined;
        rec.errorCode = undefined;
        rec.troubleshooting = undefined;
        job.updatedAt = Date.now();

        try {
          const result = await generateVeoClip({
            prompt: spec.prompt,
            durationSec: rec.durationSec,
            aspectRatio,
            resolution,
            referenceImageDataUrls: spec.referenceImageDataUrls,
            store: true,
            previousInteractionId:
              spec.useChainedPreviousInteraction && lastInteractionId
                ? lastInteractionId
                : undefined,
            projectSlug: `${input.projectSlug || 'website'}-scene-${String(i + 1).padStart(2, '0')}`,
            costApproved: true,
          });

          rec.status = 'completed';
          rec.clipId = result.clipId;
          rec.clipUrl = result.clipUrl;
          rec.interactionId = result.interactionId;
          rec.mimeType = result.mimeType;
          rec.sizeBytes = result.sizeBytes;
          rec.probe = result.probe;
          rec.completedAt = Date.now();
          job.updatedAt = Date.now();

          if (result.interactionId) {
            lastInteractionId = result.interactionId;
          }
        } catch (clipErr) {
          const classified = classifyProviderError(clipErr, OMNI_INTERACTIONS_ENDPOINT);
          rec.status = 'failed';
          rec.error = classified.message;
          rec.errorStatusCode = classified.statusCode;
          rec.errorCode = classified.code;
          rec.troubleshooting = classified.troubleshooting;
          rec.retryable = classified.retryable;
          rec.completedAt = Date.now();
          job.lastError = classified.detail;
          job.updatedAt = Date.now();

          // Stop immediately on permanent account/config/billing/model errors (400/401/402/403/404/429)
          // so we do NOT waste requests or spam identical errors on remaining clips.
          if (!classified.retryable) {
            haltedOnPermanentError = true;
            break;
          }
          // On transient 500/503 error on a single clip, preserve completed clips and continue remaining scenes
        }
      }

      if (aiJobAbortFlags.get(jobId)) {
        job.status = 'aborted';
        job.error = 'Generation cancelled by user.';
        job.updatedAt = Date.now();
        return;
      }

      const completedClips = job.clips.filter((c) => c.status === 'completed' && c.clipId);
      const failedClips = job.clips.filter((c) => c.status === 'failed');

      if (completedClips.length === 0) {
        const firstFail = failedClips[0];
        job.status = 'failed';
        job.error = firstFail
          ? `Clip ${firstFail.clipIndex + 1}/${job.clips.length} (${firstFail.sceneTitle}) failed: ${firstFail.error}`
          : 'No AI video clips completed.';
        job.updatedAt = Date.now();
        return;
      }

      if (failedClips.length > 0 || haltedOnPermanentError) {
        job.status = 'partial';
        job.error = `${completedClips.length}/${job.clips.length} clip${completedClips.length === 1 ? '' : 's'} completed; ${failedClips.length} failed. Successful clips are preserved—retry failed scenes or download individual clips/ZIP.`;
        job.updatedAt = Date.now();
        return;
      }

      // All clips succeeded — assemble only when FFmpeg is verified available (or 1 clip passthrough)
      const completedIds = completedClips.map((c) => c.clipId as string);
      if (completedIds.length === 1 || ffmpegAvailable) {
        job.status = 'assembling';
        job.updatedAt = Date.now();

        const assembled = await assembleAiClipsOnServer({
          clipIds: completedIds,
          projectSlug: input.projectSlug,
          aspectRatio,
          resolution,
          engineLabel: `Google Gemini Omni (${OMNI_VIDEO_MODEL} · ${OMNI_API_VERSION})`,
        });

        job.finalArtifact = assembled.artifact;
        job.assemblyMode = assembled.assemblyMode;
      }

      job.status = 'completed';
      job.error = undefined;
      job.updatedAt = Date.now();
    } catch (err) {
      const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
      const completedClips = job.clips.filter((c) => c.status === 'completed' && c.clipId);
      job.status = completedClips.length > 0 ? 'partial' : 'failed';
      job.error = classified.message;
      job.lastError = classified.detail;
      job.updatedAt = Date.now();
    }
  })();

  return job;
}

/**
 * Retries a single failed clip inside an existing job while preserving all other completed clips.
 */
export async function retryAiJobClip(params: {
  jobId: string;
  clipIndex: number;
  costApproved: boolean;
}): Promise<AiFullVideoJobStatus> {
  if (!params.costApproved) {
    const classified = classifyProviderError(
      Object.assign(new Error('Explicit user cost approval is required to retry a paid AI video clip.'), {
        status: 400,
      }),
      OMNI_INTERACTIONS_ENDPOINT
    );
    classified.code = 'COST_APPROVAL_REQUIRED';
    throw classified;
  }

  const job = getFullAiVideoJob(params.jobId);
  const specBundle = aiJobClipSpecs.get(params.jobId);
  if (!job || !specBundle) {
    const err = Object.assign(new Error('AI video job not found or expired.'), { status: 404 });
    throw classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
  }

  const rec = job.clips[params.clipIndex];
  const spec = specBundle.clips[params.clipIndex];
  if (!rec || !spec) {
    const err = Object.assign(new Error(`Invalid clip index ${params.clipIndex}.`), { status: 400 });
    throw classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
  }

  // Find previous completed clip's interaction ID (if chaining)
  let prevInteractionId: string | undefined;
  if (spec.useChainedPreviousInteraction && params.clipIndex > 0) {
    for (let i = params.clipIndex - 1; i >= 0; i--) {
      if (job.clips[i]?.status === 'completed' && job.clips[i]?.interactionId) {
        prevInteractionId = job.clips[i].interactionId;
        break;
      }
    }
  }

  rec.status = 'generating';
  rec.error = undefined;
  rec.errorStatusCode = undefined;
  rec.errorCode = undefined;
  rec.troubleshooting = undefined;
  rec.startedAt = Date.now();
  job.updatedAt = Date.now();

  try {
    const result = await generateVeoClip({
      prompt: spec.prompt,
      durationSec: rec.durationSec,
      aspectRatio: job.aspectRatio,
      resolution: job.resolution,
      referenceImageDataUrls: spec.referenceImageDataUrls,
      store: true,
      previousInteractionId: prevInteractionId,
      projectSlug: `${specBundle.projectSlug || 'website'}-scene-${String(params.clipIndex + 1).padStart(2, '0')}`,
      costApproved: true,
    });

    rec.status = 'completed';
    rec.clipId = result.clipId;
    rec.clipUrl = result.clipUrl;
    rec.interactionId = result.interactionId;
    rec.mimeType = result.mimeType;
    rec.sizeBytes = result.sizeBytes;
    rec.probe = result.probe;
    rec.completedAt = Date.now();
    job.lastError = null;

    const remainingIncomplete = job.clips.filter((c) => c.status !== 'completed');
    if (remainingIncomplete.length === 0) {
      const ffmpegAvailable = await isFfmpegAvailable();
      job.ffmpegAvailable = ffmpegAvailable;
      const completedIds = job.clips.map((c) => c.clipId).filter((id): id is string => Boolean(id));
      if (completedIds.length === 1 || ffmpegAvailable) {
        const assembled = await assembleAiClipsOnServer({
          clipIds: completedIds,
          projectSlug: specBundle.projectSlug,
          aspectRatio: job.aspectRatio,
          resolution: job.resolution,
          engineLabel: `Google Gemini Omni (${OMNI_VIDEO_MODEL} · ${OMNI_API_VERSION})`,
        });
        job.finalArtifact = assembled.artifact;
        job.assemblyMode = assembled.assemblyMode;
      }
      job.status = 'completed';
      job.error = undefined;
    } else {
      const completedCount = job.clips.filter((c) => c.status === 'completed').length;
      job.status = completedCount > 0 ? 'partial' : 'failed';
      job.error = `${completedCount}/${job.clips.length} clips completed. Retry remaining clips or download completed clips.`;
    }
    job.updatedAt = Date.now();
    return job;
  } catch (err) {
    const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
    rec.status = 'failed';
    rec.error = classified.message;
    rec.errorStatusCode = classified.statusCode;
    rec.errorCode = classified.code;
    rec.troubleshooting = classified.troubleshooting;
    rec.retryable = classified.retryable;
    rec.completedAt = Date.now();
    job.lastError = classified.detail;
    const completedCount = job.clips.filter((c) => c.status === 'completed').length;
    job.status = completedCount > 0 ? 'partial' : 'failed';
    job.error = `Retry for Clip ${params.clipIndex + 1} (${rec.sceneTitle}) failed: ${classified.message}`;
    job.updatedAt = Date.now();
    throw classified;
  }
}

export function getFullAiVideoJob(jobId: string): AiFullVideoJobStatus | null {
  pruneExpiredVeoClips();
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) return null;
  return aiFullVideoJobs.get(jobId) || null;
}

export function abortFullAiVideoJob(jobId: string): boolean {
  if (!/^[a-f0-9-]{36}$/i.test(jobId)) return false;
  if (!aiFullVideoJobs.has(jobId)) return false;
  aiJobAbortFlags.set(jobId, true);
  const job = aiFullVideoJobs.get(jobId);
  if (job && (job.status === 'queued' || job.status === 'generating' || job.status === 'assembling')) {
    const completedCount = job.clips.filter((c) => c.status === 'completed').length;
    job.status = completedCount > 0 ? 'partial' : 'aborted';
    job.error =
      completedCount > 0
        ? `Generation stopped by user. ${completedCount} completed clip${completedCount === 1 ? '' : 's'} preserved.`
        : 'Generation cancelled by user.';
    job.updatedAt = Date.now();
  }
  return true;
}
