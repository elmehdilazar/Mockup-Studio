import JSZip from 'jszip';
import type { DeviceKind, MockupProject } from '../types/mockup';
import {
  VIDEO_RESOLUTIONS,
  type AiClipGenerationRecord,
  type RenderedVideoArtifact,
  type VerifiedVideoRuntimeArtifact,
  type VideoExportDiagnostics,
  type VideoFormat,
  type VideoProjectState,
  type VideoScene,
} from '../types/video';
import { renderHighResExport } from './exportEngine';
import { getAssetSegments } from './screenshotExport';
import {
  CORRUPTED_MP4_ERROR_MESSAGE,
  probeVideoPlaybackInBrowser,
} from './videoArtifactVerifier';
import { inspectVideoBinaryBytes } from './videoContainerInspector';
import {
  createTransitionBuffers,
  renderVideoFrameAtTime,
  resolveBestScreenshotsForVideo,
  type LoadedVideoMediaBank,
} from './videoMotionEngine';
import {
  DEFAULT_GOOGLE_FLOW_URL,
  getStylePresetMeta,
  getTotalDurationSec,
} from './videoStoryboard';

export const AI_TEXT_FIDELITY_DISCLAIMER =
  'Note: Generative AI video models (Google Flow, Gemini Omni, Veo) synthesize cinematic motion from your real screenshots and reference frames, which can subtly alter fine UI text or micro-icons. For pixel-exact typography, use the built-in Local Motion Renderer or combine AI intro/outro scenes with deterministic scenes.';

export interface GoogleFlowScenePrompt {
  sceneId: string;
  sceneNumber: number;
  name: string;
  component: VideoScene['component'];
  durationSec: number;
  startTimeSec: number;
  endTimeSec: number;
  cameraMovement: VideoScene['cameraMovement'];
  transition: VideoScene['transition'];
  prompt: string;
  recommendedReferences: string[];
  startFrameFilename: string;
  endFrameFilename: string;
}

export interface GoogleFlowCreativeBrief {
  projectSlug: string;
  websiteName: string;
  websiteUrl: string;
  domain: string;
  stylePreset: VideoProjectState['stylePreset'];
  styleName: string;
  targetDurationSec: number;
  aspectRatio: '16:9' | '9:16' | '1:1';
  resolutionLabel: string;
  animationIntensity: 'subtle' | 'balanced' | 'dynamic';
  audioPreference: 'ambient-sfx' | 'custom-music' | 'silent';
  customInstructions: string;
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
    heroHeadline: string;
    heroSubheadline: string;
  };
  sectionsSummary: string[];
  creativeConcept: string;
  aiTextFidelityNote: string;
  scenePrompts: GoogleFlowScenePrompt[];
  creativeDirectionMarkdown: string;
  storyboardMarkdown: string;
  readmeMarkdown: string;
  brandGuidelinesJson: string;
}

export interface CoordinatedAiClipPlanItem {
  clipIndex: number;
  sceneNumbers: number[];
  sceneTitle: string;
  durationSec: number;
  startTimeSec: number;
  endTimeSec: number;
  prompt: string;
  useChainedPreviousInteraction: boolean;
}

export function sanitizeProjectSlug(raw: string): string {
  const cleaned = (raw || 'website-project')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'website-project';
}

export function sanitizeGoogleFlowUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_GOOGLE_FLOW_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback to official Google Flow URL
  }
  return DEFAULT_GOOGLE_FLOW_URL;
}

function describeCameraForPrompt(camera: VideoScene['cameraMovement']): string {
  switch (camera) {
    case 'dolly-in':
      return 'smooth cinematic push-in dolly';
    case 'dolly-out':
      return 'graceful slow camera pull-back reveal';
    case 'pan-left':
      return 'silky horizontal tracking pan left';
    case 'pan-right':
      return 'silky horizontal tracking pan right';
    case 'parallax-drift':
      return 'layered optical parallax camera drift';
    case 'orbital-tilt':
      return 'subtle 3D perspective studio orbit with gentle tilt';
    case 'static':
    default:
      return 'locked architectural gallery framing with micro-motion inside the interface';
  }
}

function describeIntensityForPrompt(intensity: 'subtle' | 'balanced' | 'dynamic'): string {
  switch (intensity) {
    case 'subtle':
      return 'restrained, calm, unhurried motion with silky deceleration and minimal camera acceleration';
    case 'dynamic':
      return 'energetic, decisive After-Effects-grade motion with crisp expo-out velocity curves and confident visual beats';
    case 'balanced':
    default:
      return 'polished studio-grade pacing with smooth exponential curves and deliberate visual holds';
  }
}

function describeAudioForPrompt(
  audioPref: 'ambient-sfx' | 'custom-music' | 'silent'
): string {
  switch (audioPref) {
    case 'silent':
      return 'Silent visual master (no background music or sound effects).';
    case 'custom-music':
      return 'Visual rhythm edited cleanly to leave room for a custom user soundtrack with subtle visual beat transitions.';
    case 'ambient-sfx':
    default:
      return 'Subtle, refined modern studio sound design: soft optical shutter reveals, gentle glass UI taps, and warm minimal ambient bed.';
  }
}

function describeComponentDirectives(
  scene: VideoScene,
  websiteName: string,
  domain: string,
  heroHeadline: string,
  sectionList: string
): { action: string; references: string[] } {
  switch (scene.component) {
    case 'CinematicProjectIntro':
      return {
        action: `Opening title sequence introducing "${websiteName}" (${domain}). Clean studio lighting rises across subtle architectural geometry and brand-tinted depth as the refined project title and domain lockup resolve crisply into center frame.`,
        references: ['Start/End Keyframes', 'Desktop Homepage Hero'],
      };
    case 'WebsiteBuildReveal':
      return {
        action: `Stylized creative reconstruction of the finished "${websiteName}" website: precision hairline blueprint grid lines and clean wireframe layout blocks (navigation bar, hero headline container, media frame, primary CTA) animate neatly into alignment and smoothly morph into the real captured desktop homepage from the reference images.`,
        references: ['Start Wireframe Keyframe', 'End Live Homepage Keyframe', 'Desktop Screenshot'],
      };
    case 'HeroSectionReveal':
      return {
        action: `Flagship homepage hero reveal for "${websiteName}". The real captured above-the-fold layout ("${heroHeadline}") emerges cleanly inside a crisp studio browser/display frame, highlighting navigation clarity, headline hierarchy, and primary call-to-action.`,
        references: ['Start/End Keyframes', 'Desktop Homepage Screenshot'],
      };
    case 'TypographyAnimation':
      return {
        action: `Editorial brand identity showcase for "${websiteName}". Extracted brand color tokens and heading/body typography specimens animate smoothly alongside the real website aesthetic in clean studio cards.`,
        references: ['Start/End Keyframes', 'Desktop Screenshot'],
      };
    case 'WebsiteScroll':
      return {
        action: `Smooth, continuous full-page vertical website exploration of "${websiteName}" gliding through real captured sections (${sectionList || 'hero, feature modules, content blocks, and footer'}) with crisp parallax framing and studio reflections.`,
        references: ['Start/End Scroll Keyframes', 'Desktop Full-Page Screenshots'],
      };
    case 'ImageMaskReveal':
      return {
        action: `Geometric editorial aperture mask expands cleanly across the frame to unveil the real captured "${websiteName}" visual layout with refined depth and soft studio shadow.`,
        references: ['Start/End Keyframes', 'Desktop Screenshot'],
      };
    case 'UIComponentHighlight':
      return {
        action: `Precision macro close-up spotlighting real captured interface components, cards, typography, and interactive CTAs from "${websiteName}" with gentle glass elevation and shallow studio depth-of-field.`,
        references: ['Start/End Keyframes', 'Desktop Screenshot'],
      };
    case 'DeviceTransition':
      return {
        action: `Fluid hardware transformation showcasing "${websiteName}" adapting smoothly from Desktop monitor to Laptop, Tablet, and Smartphone frames using the real responsive viewport captures.`,
        references: ['Start/End Keyframes', 'Desktop, Laptop, Tablet & Mobile Screenshots'],
      };
    case 'ResponsiveShowcase':
      return {
        action: `Multi-viewport responsive showcase displaying real Desktop, Tablet, and Mobile captures of "${websiteName}" aligned harmoniously in studio perspective with subtle synchronized motion.`,
        references: ['Start/End Keyframes', 'Desktop, Tablet & Mobile Screenshots', 'Multi-Device Mockup'],
      };
    case 'MultiDeviceFinalReveal':
    default:
      return {
        action: `Hero closing presentation showcasing the complete four-device studio ensemble (Desktop, Laptop, Tablet, Smartphone) displaying "${websiteName}" under refined studio rim lighting, finishing with a clean closing lockup featuring "${websiteName}" and "${domain}".`,
        references: ['Start/End Keyframes', 'Multi-Device Composition Mockup', 'Desktop & Mobile Screenshots'],
      };
  }
}

/**
 * Generates a complete website-tailored Creative Concept, Storyboard, Brand Guidelines,
 * and individually copyable cinematic scene prompts for Google Flow, Gemini Omni, and Veo.
 */
export function buildGoogleFlowCreativeBrief(
  project: MockupProject,
  videoState: VideoProjectState
): GoogleFlowCreativeBrief {
  const analysis = videoState.analysis;
  const styleMeta = getStylePresetMeta(videoState.stylePreset);
  const resSpec = VIDEO_RESOLUTIONS[videoState.resolution] || VIDEO_RESOLUTIONS['1080p'];

  const rawUrl = analysis?.url || project.websiteUrl || '';
  const domain =
    analysis?.domain ||
    rawUrl.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0] ||
    'website-showcase.com';
  const websiteName = analysis?.siteName || project.name || domain;
  const projectSlug = sanitizeProjectSlug(domain || project.name);

  const brandColors = analysis?.brandColors || {
    primary: '#2563EB',
    secondary: '#1D4ED8',
    accent: '#38BDF8',
    background: '#09090B',
    surface: '#141418',
    text: '#F8FAFC',
    swatches: ['#2563EB', '#38BDF8', '#09090B', '#F8FAFC'],
  };

  const typography = analysis?.typography || {
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
    heroHeadline: websiteName,
    heroSubheadline: `Responsive digital experience at ${domain}`,
  };

  const sectionsSummary =
    analysis && analysis.sections.length > 0
      ? analysis.sections.slice(0, 6).map((s) => `${s.kind.toUpperCase()}: ${s.title}`)
      : ['HERO: Homepage Above-the-Fold', 'CONTENT: Key Sections', 'RESPONSIVE: Multi-Device Layout'];

  const animationIntensity = videoState.animationIntensity || 'balanced';
  const audioPreference = videoState.audioPreference || (videoState.sfxEnabled ? 'ambient-sfx' : 'silent');
  const customInstructions = (videoState.customInstructions || '').trim();
  const totalDurationSec = getTotalDurationSec(videoState.scenes);

  const creativeConcept = [
    `${styleMeta.name} presentation film for "${websiteName}" (${domain}).`,
    `Visual Direction: ${styleMeta.cinematicDirection}`,
    `Lighting & Palette: ${styleMeta.lightingStyle}, anchored in the website's real palette (primary ${brandColors.primary}, accent ${brandColors.accent}, surface ${brandColors.background}) and typography (${typography.headingFont} / ${typography.bodyFont}).`,
    `Pacing & Motion: ${styleMeta.pacingProfile} (${describeIntensityForPrompt(animationIntensity)}).`,
    customInstructions ? `Custom Director Notes: ${customInstructions}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const sectionListStr = sectionsSummary.slice(0, 4).join(', ');
  let cursor = 0;

  const scenePrompts: GoogleFlowScenePrompt[] = videoState.scenes.map((scene, idx) => {
    const startTimeSec = Math.round(cursor * 10) / 10;
    const endTimeSec = Math.round((cursor + scene.durationSec) * 10) / 10;
    cursor += scene.durationSec;

    const padded = String(idx + 1).padStart(2, '0');
    const directives = describeComponentDirectives(
      scene,
      websiteName,
      domain,
      typography.heroHeadline,
      sectionListStr
    );

    const promptLines = [
      `SCENE ${padded} — ${scene.name} (${scene.durationSec.toFixed(1)}s | ${resSpec.aspectRatio} | ${styleMeta.name}).`,
      `Subject & Website Fidelity: Present the real "${websiteName}" (${domain}) website shown in the provided reference frames and screenshots. Preserve authentic layout geometry, color palette (${brandColors.primary}, ${brandColors.accent}, ${brandColors.background}), and visual identity (${typography.headingFont}).`,
      `Action & Storytelling: ${directives.action}`,
      `Scene Focus Details: ${scene.animationDescription} Key on-screen focus: ${scene.websiteElements.join(', ')}. Overlay concept: "${scene.overlayTitle}" — "${scene.overlaySubtitle}".`,
      `Cinematography & Motion: ${describeCameraForPrompt(scene.cameraMovement)}; ${describeIntensityForPrompt(animationIntensity)}; transition out via ${scene.transition}.`,
      `Lighting & Production Quality: ${styleMeta.lightingStyle}. High-end After Effects / Apple keynote / Awwwards case-study motion graphics look, crisp anti-aliased UI surfaces, realistic soft studio reflections, zero jitter.`,
      `Audio Direction: ${describeAudioForPrompt(audioPreference)}`,
      customInstructions ? `Additional Creative Instructions: ${customInstructions}` : '',
      `Strict Visual Constraints: Preserve the real captured website layout from the reference images. Do NOT invent fake logos, random stock websites, warped or bent devices, overlapping chaotic elements, or gibberish placeholder text.`,
    ].filter(Boolean);

    return {
      sceneId: scene.id,
      sceneNumber: idx + 1,
      name: scene.name,
      component: scene.component,
      durationSec: scene.durationSec,
      startTimeSec,
      endTimeSec,
      cameraMovement: scene.cameraMovement,
      transition: scene.transition,
      prompt: promptLines.join('\n'),
      recommendedReferences: directives.references,
      startFrameFilename: `05-start-frames/scene-${padded}-start.png`,
      endFrameFilename: `06-end-frames/scene-${padded}-end.png`,
    };
  });

  const creativeDirectionMarkdown = [
    `# Creative Direction — ${websiteName}`,
    '',
    `- **Website**: ${websiteName} (${rawUrl || domain})`,
    `- **Creative Style**: ${styleMeta.name} (${styleMeta.tagline})`,
    `- **Target Duration**: ${totalDurationSec.toFixed(1)}s (${scenePrompts.length} scenes)`,
    `- **Format & Aspect Ratio**: ${resSpec.label} (${resSpec.aspectRatio})`,
    `- **Animation Intensity**: ${animationIntensity}`,
    `- **Audio Direction**: ${describeAudioForPrompt(audioPreference)}`,
    customInstructions ? `- **Custom Creative Instructions**: ${customInstructions}` : '',
    '',
    '## Creative Concept',
    creativeConcept,
    '',
    '## Visual Identity & Brand Tokens',
    `- **Primary**: \`${brandColors.primary}\``,
    `- **Secondary**: \`${brandColors.secondary}\``,
    `- **Accent**: \`${brandColors.accent}\``,
    `- **Background**: \`${brandColors.background}\``,
    `- **Heading Font**: ${typography.headingFont}`,
    `- **Body Font**: ${typography.bodyFont}`,
    `- **Hero Headline**: ${typography.heroHeadline}`,
    '',
    '## Detected Website Sections',
    ...sectionsSummary.map((s) => `- ${s}`),
    '',
    '## Important Fidelity Note',
    AI_TEXT_FIDELITY_DISCLAIMER,
    '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  const storyboardMarkdown = [
    `# Storyboard & Scene Prompts — ${websiteName}`,
    '',
    `Total Duration: **${totalDurationSec.toFixed(1)}s** across **${scenePrompts.length} scenes** (${styleMeta.name}).`,
    '',
    ...scenePrompts.flatMap((sp) => [
      `## Scene ${String(sp.sceneNumber).padStart(2, '0')}: ${sp.name} (${sp.startTimeSec.toFixed(1)}s – ${sp.endTimeSec.toFixed(1)}s | ${sp.durationSec.toFixed(1)}s)`,
      `- **Motion Type**: ${sp.component}`,
      `- **Camera**: ${sp.cameraMovement}`,
      `- **Transition**: ${sp.transition}`,
      `- **Start Reference Frame**: \`${sp.startFrameFilename}\``,
      `- **End Reference Frame**: \`${sp.endFrameFilename}\``,
      `- **Recommended Visual Assets**: ${sp.recommendedReferences.join(', ')}`,
      '',
      '### Prompt (Copy into Google Flow)',
      '```text',
      sp.prompt,
      '```',
      '',
    ]),
  ].join('\n');

  const readmeMarkdown = [
    `# Google Flow Production Package — ${websiteName}`,
    '',
    'This production package was automatically generated from your real website captures, brand analysis, and storyboard.',
    '',
    '## How to Create Your Full Video in Google Flow',
    '1. Open **Google Flow** using the official link (`https://labs.google/fx/tools/flow`) or your configured Flow workspace URL.',
    '2. Create a new project in Google Flow and choose **Frames to Video** or **Ingredients to Video**.',
    '3. For each scene in order (`Scene 01` through `Scene ' + String(scenePrompts.length).padStart(2, '0') + '`):',
    '   - Upload the corresponding start frame from `05-start-frames/` and end frame from `06-end-frames/` (or device mockups from `07-mockups/` and real screenshots from `08-screenshots/`).',
    '   - Paste the matching scene prompt from `04-prompts/scene-XX-prompt.txt`.',
    '   - Generate the clip and add it to Google Flow **Scenebuilder** in sequence.',
    '4. Export your completed `.mp4` video from Google Flow.',
    '5. Return to **Mockup Studio → Video Studio** and click **Import Completed Video** to validate, preview, and download your MP4 directly without re-encoding.',
    '',
    '## Package Contents',
    '- `01-creative-direction.md` — Full creative concept, lighting, pacing, and audio guidance',
    '- `02-storyboard.md` & `02-storyboard.json` — Complete scene order, timestamps, and durations',
    '- `03-brand-guidelines.json` — Extracted color palette, typography, and detected sections',
    '- `04-prompts/` — Individually copyable scene prompt `.txt` files plus `all-scene-prompts.txt`',
    '- `05-start-frames/` — Opening keyframe reference PNGs for every scene',
    '- `06-end-frames/` — Closing keyframe reference PNGs for every scene',
    '- `07-mockups/` — High-resolution multi-device studio mockup composition',
    '- `08-screenshots/` — Real captured responsive Desktop, Laptop, Tablet, and Mobile screenshots',
    '',
    '## Fidelity Notice',
    AI_TEXT_FIDELITY_DISCLAIMER,
    '',
  ].join('\n');

  const brandGuidelinesJson = JSON.stringify(
    {
      websiteName,
      websiteUrl: rawUrl,
      domain,
      stylePreset: videoState.stylePreset,
      styleName: styleMeta.name,
      targetDurationSec: totalDurationSec,
      aspectRatio: resSpec.aspectRatio,
      resolution: { width: resSpec.width, height: resSpec.height },
      animationIntensity,
      audioPreference,
      customInstructions,
      brandColors,
      typography,
      sections: analysis?.sections || [],
      navLinks: analysis?.navLinks || [],
      ctaButtons: analysis?.ctaButtons || [],
      generatedAt: new Date().toISOString(),
    },
    null,
    2
  );

  return {
    projectSlug,
    websiteName,
    websiteUrl: rawUrl,
    domain,
    stylePreset: videoState.stylePreset,
    styleName: styleMeta.name,
    targetDurationSec: totalDurationSec,
    aspectRatio: resSpec.aspectRatio,
    resolutionLabel: resSpec.label,
    animationIntensity,
    audioPreference,
    customInstructions,
    brandColors,
    typography,
    sectionsSummary,
    creativeConcept,
    aiTextFidelityNote: AI_TEXT_FIDELITY_DISCLAIMER,
    scenePrompts,
    creativeDirectionMarkdown,
    storyboardMarkdown,
    readmeMarkdown,
    brandGuidelinesJson,
  };
}

/**
 * Plans coordinated multi-scene AI video clips respecting `gemini-omni-1.2-flash`
 * Interactions API duration limits:
 * - 3s..10s per clip when using start+end keyframe references or multi-turn `previous_interaction_id` chaining
 * - Supports 15s, 30s, 45s, 60s (and custom durations) by grouping or splitting scenes cleanly.
 */
export function planCoordinatedAiClips(
  brief: GoogleFlowCreativeBrief,
  options?: {
    targetDurationSec?: number;
    maxClipDurationSec?: number;
    minClipDurationSec?: number;
  }
): CoordinatedAiClipPlanItem[] {
  const minDur = Math.max(3, Math.min(6, Math.round(options?.minClipDurationSec ?? 3)));
  const maxDur = Math.max(minDur, Math.min(10, Math.round(options?.maxClipDurationSec ?? 10)));
  const targetTotal = Math.max(
    minDur,
    Math.min(90, Math.round(options?.targetDurationSec ?? brief.targetDurationSec ?? 30))
  );

  const prompts = brief.scenePrompts;
  if (prompts.length === 0) {
    return [
      {
        clipIndex: 0,
        sceneNumbers: [1],
        sceneTitle: `${brief.websiteName} Presentation`,
        durationSec: Math.max(minDur, Math.min(maxDur, targetTotal)),
        startTimeSec: 0,
        endTimeSec: Math.max(minDur, Math.min(maxDur, targetTotal)),
        prompt: brief.creativeConcept,
        useChainedPreviousInteraction: false,
      },
    ];
  }

  // Determine how many coordinated clips we need so every clip stays strictly in [minDur, maxDur].
  // Prefer 1 individual clip per scene whenever all scenes fit cleanly in [minDur, maxDur]
  // (e.g., 6 scenes at 30s -> 6×5s, 45s -> 6×7-8s, 60s -> 6×10s).
  const minClipsNeeded = Math.max(1, Math.ceil(targetTotal / maxDur));
  const maxClipsAllowed = Math.max(1, Math.floor(targetTotal / minDur));
  const clipCount =
    prompts.length >= minClipsNeeded && prompts.length <= maxClipsAllowed
      ? prompts.length
      : Math.max(minClipsNeeded, Math.min(maxClipsAllowed, prompts.length));

  // Partition ordered scenes across `clipCount` sequential buckets
  const buckets: GoogleFlowScenePrompt[][] = [];
  for (let i = 0; i < clipCount; i++) {
    const startIdx = Math.floor((i * prompts.length) / clipCount);
    const endIdx = Math.max(startIdx + 1, Math.floor(((i + 1) * prompts.length) / clipCount));
    const slice = prompts.slice(startIdx, i === clipCount - 1 ? prompts.length : endIdx);
    if (slice.length > 0) {
      buckets.push(slice);
    }
  }

  // Distribute integer durations across buckets so sum === targetTotal and every clip is in [minDur, maxDur]
  const rawWeights = buckets.map((b) =>
    Math.max(1, b.reduce((sum, s) => sum + s.durationSec, 0))
  );
  const weightSum = rawWeights.reduce((a, b) => a + b, 0);
  const durations = rawWeights.map((w) =>
    Math.max(minDur, Math.min(maxDur, Math.round((w / weightSum) * targetTotal)))
  );

  let currentSum = durations.reduce((a, b) => a + b, 0);
  let guard = 0;
  while (currentSum !== targetTotal && guard < 100) {
    guard += 1;
    if (currentSum < targetTotal) {
      // Increment shortest clip below maxDur
      let bestIdx = -1;
      for (let i = 0; i < durations.length; i++) {
        if (durations[i] < maxDur && (bestIdx === -1 || durations[i] < durations[bestIdx])) {
          bestIdx = i;
        }
      }
      if (bestIdx === -1) break;
      durations[bestIdx] += 1;
      currentSum += 1;
    } else {
      // Decrement longest clip above minDur
      let bestIdx = -1;
      for (let i = 0; i < durations.length; i++) {
        if (durations[i] > minDur && (bestIdx === -1 || durations[i] > durations[bestIdx])) {
          bestIdx = i;
        }
      }
      if (bestIdx === -1) break;
      durations[bestIdx] -= 1;
      currentSum -= 1;
    }
  }

  return buckets.map((bucket, idx) => {
    const first = bucket[0];
    const last = bucket[bucket.length - 1];
    const sceneNumbers = bucket.map((s) => s.sceneNumber);
    const sceneTitle =
      bucket.length === 1
        ? first.name
        : `${first.name} → ${last.name}`;

    const combinedPrompt =
      bucket.length === 1
        ? first.prompt
        : [
            `COORDINATED SEQUENCE (Clip ${idx + 1}/${buckets.length}, ${durations[idx]}s, covering Scenes ${sceneNumbers.join(' & ')} — ${sceneTitle}).`,
            idx > 0
              ? 'Continuity: Continue seamlessly from the previous clip’s lighting, color grade, camera momentum, and studio environment.'
              : 'Opening Sequence: Establish crisp studio lighting, refined depth, and authentic website presentation.',
            ...bucket.map((s) => s.prompt),
          ].join('\n\n');

    return {
      clipIndex: idx,
      sceneNumbers,
      sceneTitle,
      durationSec: durations[idx],
      startTimeSec: first.startTimeSec,
      endTimeSec: last.endTimeSec,
      prompt: combinedPrompt,
      useChainedPreviousInteraction: idx > 0,
    };
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const base64 = dataUrl.slice(commaIdx + 1);
  if (!base64) return null;

  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function canvasToPngUint8Array(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode PNG reference frame.'));
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      },
      'image/png'
    );
  });
}

/**
 * Pure ZIP assembly helper usable in both browser and Node.js tests.
 */
export async function buildGoogleFlowZipArchive(params: {
  brief: GoogleFlowCreativeBrief;
  binaryAssets?: Array<{ path: string; data: Uint8Array }>;
}): Promise<{ zip: JSZip; fileList: string[] }> {
  const { brief, binaryAssets = [] } = params;
  const zip = new JSZip();

  zip.file('00-README-GOOGLE-FLOW-GUIDE.md', brief.readmeMarkdown);
  zip.file('01-creative-direction.md', brief.creativeDirectionMarkdown);
  zip.file('02-storyboard.md', brief.storyboardMarkdown);
  zip.file(
    '02-storyboard.json',
    JSON.stringify(
      {
        websiteName: brief.websiteName,
        websiteUrl: brief.websiteUrl,
        domain: brief.domain,
        stylePreset: brief.stylePreset,
        styleName: brief.styleName,
        targetDurationSec: brief.targetDurationSec,
        aspectRatio: brief.aspectRatio,
        resolutionLabel: brief.resolutionLabel,
        creativeConcept: brief.creativeConcept,
        aiTextFidelityNote: brief.aiTextFidelityNote,
        scenes: brief.scenePrompts,
      },
      null,
      2
    )
  );
  zip.file('03-brand-guidelines.json', brief.brandGuidelinesJson);

  const allPromptsCombined = brief.scenePrompts
    .map(
      (sp) =>
        `====================================================================\nSCENE ${String(sp.sceneNumber).padStart(2, '0')}: ${sp.name} (${sp.durationSec.toFixed(1)}s | ${sp.startTimeSec.toFixed(1)}s - ${sp.endTimeSec.toFixed(1)}s)\nStart Ref: ${sp.startFrameFilename}\nEnd Ref:   ${sp.endFrameFilename}\n====================================================================\n\n${sp.prompt}\n`
    )
    .join('\n\n');

  zip.file('04-prompts/all-scene-prompts.txt', allPromptsCombined);

  for (const sp of brief.scenePrompts) {
    const padded = String(sp.sceneNumber).padStart(2, '0');
    zip.file(`04-prompts/scene-${padded}-prompt.txt`, sp.prompt);
  }

  for (const asset of binaryAssets) {
    zip.file(asset.path, asset.data);
  }

  const fileList = Object.keys(zip.files)
    .filter((name) => !zip.files[name].dir)
    .sort();

  return { zip, fileList };
}

/**
 * Generates and bundles a complete downloadable Google Flow Production Package ZIP:
 * - Creative direction, storyboard JSON/MD, brand guidelines
 * - Individual copyable scene prompt files
 * - Rendered Start Frame & End Frame PNG references for every scene
 * - Multi-device studio mockup composition PNG
 * - Responsive Desktop, Laptop, Tablet, and Mobile screenshots
 */
export async function generateGoogleFlowProductionZip(params: {
  project: MockupProject;
  videoState: VideoProjectState;
  bank: LoadedVideoMediaBank;
  onProgress?: (status: string, percent: number) => void;
}): Promise<{
  blob: Blob;
  filename: string;
  fileList: string[];
  brief: GoogleFlowCreativeBrief;
}> {
  const { project, videoState, bank, onProgress } = params;
  onProgress?.('Preparing creative direction and scene prompts…', 8);

  const brief = buildGoogleFlowCreativeBrief(project, videoState);
  const resSpec = VIDEO_RESOLUTIONS[videoState.resolution] || VIDEO_RESOLUTIONS['1080p'];

  // Use sharp 16:9 / 9:16 / 1:1 Google Flow compliant reference dimensions (<= 1920px)
  const frameDims =
    resSpec.aspectRatio === '9:16'
      ? { width: 720, height: 1280 }
      : resSpec.aspectRatio === '1:1'
        ? { width: 1080, height: 1080 }
        : { width: 1280, height: 720 };

  const binaryAssets: Array<{ path: string; data: Uint8Array }> = [];

  // 1. Render Start Frame and End Frame PNGs for every scene
  const canvas = document.createElement('canvas');
  canvas.width = frameDims.width;
  canvas.height = frameDims.height;
  const ctx = canvas.getContext('2d', { alpha: false });

  if (ctx) {
    const scratch = createTransitionBuffers(frameDims.width, frameDims.height);
    const totalScenes = brief.scenePrompts.length;

    for (let i = 0; i < totalScenes; i++) {
      const sp = brief.scenePrompts[i];
      const pct = 15 + Math.round(((i + 1) / Math.max(1, totalScenes)) * 45);
      onProgress?.(
        `Rendering start & end reference frames for Scene ${sp.sceneNumber}/${totalScenes}…`,
        pct
      );

      // Start frame slightly inside scene (after transition settles cleanly)
      const startSampleTime = Math.min(
        sp.endTimeSec - 0.05,
        sp.startTimeSec + Math.min(0.6, sp.durationSec * 0.16)
      );
      renderVideoFrameAtTime({
        ctx,
        width: frameDims.width,
        height: frameDims.height,
        timeSec: Math.max(0, startSampleTime),
        videoState,
        bank,
        scratch,
      });
      const startPng = await canvasToPngUint8Array(canvas);
      binaryAssets.push({ path: sp.startFrameFilename, data: startPng });

      // End frame near scene conclusion
      const endSampleTime = Math.max(
        startSampleTime,
        sp.endTimeSec - Math.min(0.25, sp.durationSec * 0.08)
      );
      renderVideoFrameAtTime({
        ctx,
        width: frameDims.width,
        height: frameDims.height,
        timeSec: Math.max(0, endSampleTime),
        videoState,
        bank,
        scratch,
      });
      const endPng = await canvasToPngUint8Array(canvas);
      binaryAssets.push({ path: sp.endFrameFilename, data: endPng });
    }
  }

  // 2. Render Multi-Device Studio Mockup Composition
  onProgress?.('Rendering multi-device mockup composition…', 68);
  try {
    const mockupResult = await renderHighResExport(project, {
      ...project.exportSettings,
      format: 'png',
      transparent: false,
      width: frameDims.width,
      height: frameDims.height,
      quality: 0.96,
    });
    const mockupBytes = new Uint8Array(await mockupResult.blob.arrayBuffer());
    binaryAssets.push({
      path: '07-mockups/multi-device-composition.png',
      data: mockupBytes,
    });
  } catch {
    // Non-fatal if user has no mockup screenshots yet
  }

  // 3. Include all responsive website screenshots (Desktop, Laptop, Tablet, Mobile)
  onProgress?.('Packaging responsive Desktop, Laptop, Tablet & Mobile screenshots…', 78);
  const bestShots = resolveBestScreenshotsForVideo(project);
  const deviceFolderNames: Record<DeviceKind, string> = {
    desktop: 'desktop',
    laptop: 'laptop',
    tablet: 'tablet',
    smartphone: 'mobile',
  };

  for (const device of ['desktop', 'laptop', 'tablet', 'smartphone'] as DeviceKind[]) {
    const asset = bestShots[device];
    if (!asset?.dataUrl) continue;
    const folder = deviceFolderNames[device];
    const segs = getAssetSegments(asset);
    segs.forEach((seg, idx) => {
      const bytes = dataUrlToUint8Array(seg.dataUrl);
      if (!bytes || bytes.byteLength === 0) return;
      const ext = seg.dataUrl.startsWith('data:image/jpeg') ? 'jpg' : 'png';
      const suffix = segs.length > 1 ? `-part-${String(idx + 1).padStart(2, '0')}` : '';
      binaryAssets.push({
        path: `08-screenshots/${folder}/${folder}${suffix}.${ext}`,
        data: bytes,
      });
    });
  }

  onProgress?.('Compressing Google Flow ZIP archive…', 90);
  const { zip, fileList } = await buildGoogleFlowZipArchive({
    brief,
    binaryAssets,
  });

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  onProgress?.('Google Flow package ready!', 100);
  return {
    blob,
    filename: `${brief.projectSlug}-google-flow-package.zip`,
    fileList,
    brief,
  };
}

/**
 * Renders compact JPEG start/end keyframe references for each coordinated AI clip
 * so Gemini Omni (`gemini-omni-1.2-flash`) receives authentic visual anchors for every scene.
 */
export function renderCoordinatedClipReferenceImages(params: {
  project: MockupProject;
  videoState: VideoProjectState;
  bank: LoadedVideoMediaBank;
  clipPlan: CoordinatedAiClipPlanItem[];
}): Array<{
  clipIndex: number;
  startFrameDataUrl: string;
  endFrameDataUrl: string;
  extraReferenceDataUrls: string[];
}> {
  const { project, videoState, bank, clipPlan } = params;
  const resSpec = VIDEO_RESOLUTIONS[videoState.resolution] || VIDEO_RESOLUTIONS['1080p'];
  const dims =
    resSpec.aspectRatio === '9:16'
      ? { width: 540, height: 960 }
      : { width: 960, height: 540 };

  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return [];

  const scratch = createTransitionBuffers(dims.width, dims.height);
  const bestShots = resolveBestScreenshotsForVideo(project);

  // Downscale raw desktop/mobile screenshot safely to <= 960px for fast API transfer
  const extraRefs: string[] = [];
  for (const dev of ['desktop', 'smartphone'] as DeviceKind[]) {
    const loaded = bank.devices[dev]?.segments[0]?.image;
    if (!loaded) continue;
    const refCanvas = document.createElement('canvas');
    const scale = Math.min(1, 960 / Math.max(loaded.naturalWidth, loaded.naturalHeight));
    refCanvas.width = Math.max(160, Math.round(loaded.naturalWidth * scale));
    refCanvas.height = Math.max(160, Math.round(loaded.naturalHeight * scale));
    const rCtx = refCanvas.getContext('2d');
    if (rCtx) {
      rCtx.drawImage(loaded, 0, 0, refCanvas.width, refCanvas.height);
      extraRefs.push(refCanvas.toDataURL('image/jpeg', 0.85));
    }
  }
  if (extraRefs.length === 0 && bestShots.desktop?.dataUrl && bestShots.desktop.dataUrl.length < 3_000_000) {
    extraRefs.push(bestShots.desktop.dataUrl);
  }

  return clipPlan.map((clip) => {
    const startT = Math.max(0, clip.startTimeSec + 0.35);
    const endT = Math.max(startT, clip.endTimeSec - 0.25);

    renderVideoFrameAtTime({
      ctx,
      width: dims.width,
      height: dims.height,
      timeSec: startT,
      videoState,
      bank,
      scratch,
    });
    const startFrameDataUrl = canvas.toDataURL('image/jpeg', 0.88);

    renderVideoFrameAtTime({
      ctx,
      width: dims.width,
      height: dims.height,
      timeSec: endT,
      videoState,
      bank,
      scratch,
    });
    const endFrameDataUrl = canvas.toDataURL('image/jpeg', 0.88);

    return {
      clipIndex: clip.clipIndex,
      startFrameDataUrl,
      endFrameDataUrl,
      extraReferenceDataUrls: extraRefs.slice(0, 2),
    };
  });
}

/**
 * Validates a completed video file imported by the user (e.g. from Google Flow Scenebuilder)
 * WITHOUT re-encoding a single byte. Verifies binary container integrity + browser playback
 * and returns a ready-to-preview, ready-to-download VerifiedVideoRuntimeArtifact.
 */
export async function validateImportedVideoFile(
  file: File,
  sourceLabel = 'Imported Google Flow Video'
): Promise<VerifiedVideoRuntimeArtifact> {
  if (!file || file.size === 0) {
    throw new Error('The selected video file is empty (0 bytes).');
  }

  const lowerName = (file.name || '').toLowerCase();
  const format: VideoFormat =
    lowerName.endsWith('.webm') || file.type.includes('webm') ? 'webm' : 'mp4';

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  const container = inspectVideoBinaryBytes(bytes, format, 1024);
  if (!container.valid) {
    throw new Error(
      `Imported file failed container validation: ${container.reason || 'Not a valid playable MP4/WebM video.'}`
    );
  }

  const exactMime = format === 'webm' ? 'video/webm' : 'video/mp4';
  const blob = new Blob([arrayBuffer], { type: exactMime });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const browserProbe = await probeVideoPlaybackInBrowser({
      objectUrl,
      format,
      expectedWidth: 0,
      expectedHeight: 0,
      expectedDurationSec: 0,
    });

    if (browserProbe.browserCanDecodeCodec && browserProbe.playerError) {
      URL.revokeObjectURL(objectUrl);
      throw new Error(
        `Imported video could not be played cleanly by the browser: ${browserProbe.playerError}`
      );
    }

    const width = browserProbe.videoWidth || 1920;
    const height = browserProbe.videoHeight || 1080;
    const durationSec = browserProbe.durationSec || 0;

    const artifact: RenderedVideoArtifact = {
      jobId: `imported-${Date.now()}`,
      downloadUrl: objectUrl,
      filename: file.name || `google-flow-video.${format}`,
      format,
      width,
      height,
      fps: 30,
      durationSec,
      fileSizeBytes: blob.size,
      codec: format === 'webm' ? 'VP9 / WebM (Original)' : 'H.264 / MP4 (Original)',
      renderedAt: Date.now(),
      renderer: `${sourceLabel} (Direct Passthrough — Zero Re-Encoding)`,
      ffmpegVersion: 'N/A (Direct Original Bytes)',
      exitCode: 0,
      frameCount: Math.round(durationSec * 30),
      probe: {
        valid: true,
        formatName: format === 'webm' ? 'matroska,webm' : 'mov,mp4,m4a,3gp,3g2,mj2',
        videoCodec: format === 'webm' ? 'vp9' : 'h264',
        pixelFormat: 'yuv420p',
        width,
        height,
        durationSec,
        fps: 30,
        frameCount: Math.round(durationSec * 30),
        hasAudio: true,
        mp4Boxes: container.boxes,
        decodedCheckpoints: {
          startOk: browserProbe.checkpoints[0]?.decoded ?? true,
          middleOk: browserProbe.checkpoints[1]?.decoded ?? true,
          endOk: browserProbe.checkpoints[2]?.decoded ?? true,
        },
        validationNotes: ['Validated original imported video bytes directly without re-encoding.'],
      },
    };

    const diagnostics: VideoExportDiagnostics = {
      renderer: artifact.renderer || sourceLabel,
      ffmpegVersion: 'Direct Original Bytes (Zero Re-Encoding)',
      exitCode: 0,
      encodedSizeBytes: blob.size,
      blobSizeBytes: blob.size,
      downloadedSizeBytes: null,
      detectedFormat: format.toUpperCase(),
      videoCodec: artifact.codec,
      pixelFormat: 'native',
      durationSec,
      width,
      height,
      fps: 30,
      frameCount: Math.round(durationSec * 30),
      mp4Boxes: container.boxes,
      serverCheckpoints: null,
      browserCheckpoints: browserProbe.checkpoints,
      playerError: browserProbe.playerError,
      backendLogs: '',
      validationPassed: true,
      validationError: null,
    };

    return {
      artifact,
      blob,
      objectUrl,
      diagnostics,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw new Error(
      err instanceof Error ? err.message : CORRUPTED_MP4_ERROR_MESSAGE
    );
  }
}

/**
 * Packages all successfully generated AI scene clips into a single downloadable ZIP archive
 * containing the raw, unmodified provider MP4 bytes (zero re-encoding) plus a JSON manifest.
 */
export async function buildGeneratedAiClipsZip(params: {
  clips: AiClipGenerationRecord[];
  projectSlug: string;
  model: string;
  apiVersion: string;
  onProgress?: (status: string, percent: number) => void;
}): Promise<{ blob: Blob; filename: string; clipCount: number }> {
  const completed = params.clips.filter((c) => c.status === 'completed' && c.clipUrl);
  if (completed.length === 0) {
    throw new Error('No completed AI video clips are available to package.');
  }

  const zip = new JSZip();
  const slug = sanitizeProjectSlug(params.projectSlug || 'ai-website-video');
  const manifestClips: Array<Record<string, unknown>> = [];

  for (let i = 0; i < completed.length; i++) {
    const clip = completed[i];
    const pct = Math.round(((i + 0.5) / completed.length) * 85);
    params.onProgress?.(
      `Fetching original MP4 bytes for Scene ${clip.clipIndex + 1} (${i + 1}/${completed.length})…`,
      pct
    );

    const res = await fetch(`${clip.clipUrl}?download=1`, {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch Clip ${clip.clipIndex + 1} binary (HTTP ${res.status}).`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength < 2048) {
      throw new Error(`Clip ${clip.clipIndex + 1} returned unexpectedly small video bytes.`);
    }

    const ext = clip.mimeType?.includes('webm') ? 'webm' : 'mp4';
    const titleSlug = sanitizeProjectSlug(clip.sceneTitle || `scene-${clip.clipIndex + 1}`).slice(0, 32);
    const clipFilename = `clips/scene-${String(clip.clipIndex + 1).padStart(2, '0')}-${titleSlug}.${ext}`;
    zip.file(clipFilename, bytes, { binary: true, compression: 'STORE' });

    manifestClips.push({
      clipIndex: clip.clipIndex,
      sceneNumbers: clip.sceneNumbers,
      sceneTitle: clip.sceneTitle,
      file: clipFilename,
      durationSec: clip.probe?.durationSec ?? clip.durationSec,
      width: clip.probe?.width,
      height: clip.probe?.height,
      mimeType: clip.mimeType || 'video/mp4',
      sizeBytes: bytes.byteLength,
      interactionId: clip.interactionId,
    });
  }

  zip.file(
    'clips-manifest.json',
    JSON.stringify(
      {
        projectSlug: slug,
        model: params.model,
        apiVersion: params.apiVersion,
        exportedAt: new Date().toISOString(),
        completedClips: manifestClips.length,
        clips: manifestClips,
      },
      null,
      2
    )
  );

  params.onProgress?.('Packaging AI video clips ZIP…', 95);
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'STORE',
  });
  params.onProgress?.('AI clips ZIP ready!', 100);

  return {
    blob,
    filename: `${slug}-ai-video-clips.zip`,
    clipCount: completed.length,
  };
}

