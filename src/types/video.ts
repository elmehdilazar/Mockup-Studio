import type { DeviceKind } from './mockup';

export type VideoGenerationEngine =
  | 'google-flow'
  | 'gemini-omni'
  | 'google-veo'
  | 'local-renderer';

export type VideoRenderEngineId =
  | 'remotion-browser'
  | 'remotion-server'
  | 'legacy-ffmpeg';

export type PresentationLanguage = 'en' | 'fr' | 'ar';

export type AnimationIntensity = 'subtle' | 'balanced' | 'dynamic';
export type AudioPreference = 'ambient-sfx' | 'custom-music' | 'silent';
export type AiVideoModelId = 'gemini-omni-1.2-flash';

export type VideoStylePresetId =
  | 'build-reveal'
  | 'agency-portfolio'
  | 'apple-product'
  | 'behance-case-study'
  | 'minimal-editorial'
  | 'cinematic-dark'
  | 'cinematic-tech'
  | 'corporate-clean'
  | 'responsive-transform'
  | 'luxury-brand'
  | 'premium-showcase'
  | 'kinetic-typography'
  | 'digital-blueprint'
  | 'futuristic-tech'
  | 'minimal-white-studio'
  | 'dark-premium-studio'
  | 'exploded-ui'
  | 'creative-split-screen'
  | 'bento-grid-showcase'
  | 'brand-to-website'
  | 'complete-creative-portfolio'
  | 'cinematic-responsive-morph-pro';

export type TemplateCategoryId =
  | 'all'
  | 'favorites'
  | 'cinematic'
  | 'editorial'
  | 'corporate'
  | 'luxury'
  | 'technology'
  | 'creative-agency'
  | 'architecture'
  | 'minimal'
  | 'responsive-design';

export type CreativeGenerationMode =
  | 'template'
  | 'ai-director'
  | 'custom-prompt'
  | 'creative-remix';

export type CreativeLevel = 'minimal' | 'premium' | 'extra-creative';

export type TypographyStyleId = 'auto' | 'swiss-grotesk' | 'editorial-serif' | 'tech-mono' | 'bold-display';
export type MotionSpeedId = 'slow' | 'normal' | 'snappy';
export type SceneComplexityId = 'clean' | 'layered' | 'cinematic';
export type DeviceCompositionId = 'auto' | 'desktop-focus' | 'multi-device' | 'mobile-first' | 'frameless-ui';

export type MotionComponentId =
  | 'CinematicProjectIntro'
  | 'WebsiteBuildReveal'
  | 'HeroSectionReveal'
  | 'TypographyAnimation'
  | 'WebsiteScroll'
  | 'ImageMaskReveal'
  | 'DeviceTransition'
  | 'ResponsiveShowcase'
  | 'UIComponentHighlight'
  | 'MultiDeviceFinalReveal'
  | 'KineticTypographyHook'
  | 'BrandIdentityReveal'
  | 'ExplodedUiLayers'
  | 'SplitScreenEditorial'
  | 'BentoGridShowcase'
  | 'DigitalBlueprintReveal'
  | 'ParallaxFloatingCards'
  | 'CircularSpotlightReveal';

export type CameraMovementId =
  | 'static'
  | 'dolly-in'
  | 'dolly-out'
  | 'pan-left'
  | 'pan-right'
  | 'parallax-drift'
  | 'orbital-tilt';

export type TransitionTypeId =
  | 'cross-dissolve'
  | 'cinematic-wipe'
  | 'zoom-through'
  | 'slide-push'
  | 'editorial-curtain'
  | 'blur-morph'
  | 'diagonal-wipe'
  | 'circular-iris'
  | 'match-cut-zoom'
  | 'split-reveal';

export type EasingCurveId = 'expo-out' | 'cubic-in-out' | 'quint-out' | 'smooth-spring';

export type SceneBackgroundStyle =
  | 'dark-studio'
  | 'brand-gradient'
  | 'swiss-light'
  | 'obsidian-grid'
  | 'cinematic-glow';

export type SfxCueId =
  | 'none'
  | 'subtle-whoosh'
  | 'glass-tap'
  | 'shutter-reveal'
  | 'deep-swell'
  | 'minimal-chime';

export type SceneRenderEngine = 'deterministic' | 'veo';

export type VideoResolutionPresetId =
  | '720p'
  | '1080p'
  | '1440p'
  | 'vertical-1080'
  | 'square-1080'
  | '4k';
export type VideoFormat = 'mp4' | 'webm';
export type VideoCreationMode = 'auto' | 'manual';

export type VideoQualityPresetId =
  | 'fast-preview'
  | 'original-reference'
  | 'standard-hd'
  | 'professional-hd'
  | 'ultra-hd'
  | 'premium-4k'
  | 'custom';

export type RemotionQualityString = 'very-low' | 'low' | 'medium' | 'high' | 'very-high';
export type HardwareAccelerationPreference = 'no-preference' | 'prefer-hardware' | 'prefer-software';

export interface VideoQualityPresetSpec {
  id: VideoQualityPresetId;
  label: string;
  shortLabel: string;
  resolution: VideoResolutionPresetId;
  width: number;
  height: number;
  fps: 24 | 30 | 60;
  videoBitrateBps: number;
  audioBitrateBps: number;
  scale: 1 | 2;
  description: string;
  isDefault?: boolean;
}

export const VIDEO_QUALITY_PRESETS: Record<Exclude<VideoQualityPresetId, 'custom'>, VideoQualityPresetSpec> = {
  'fast-preview': {
    id: 'fast-preview',
    label: 'Fast Preview · 720p @ 30fps (5 Mbps)',
    shortLabel: 'Fast Preview',
    resolution: '720p',
    width: 1280,
    height: 720,
    fps: 30,
    videoBitrateBps: 5_000_000,
    audioBitrateBps: 128_000,
    scale: 1,
    description: 'Rapid draft export for quick motion & timing review',
  },
  'original-reference': {
    id: 'original-reference',
    label: 'Original Reference · 1080p @ 60fps (5 Mbps)',
    shortLabel: 'Original Ref',
    resolution: '1080p',
    width: 1920,
    height: 1080,
    fps: 60,
    videoBitrateBps: 5_000_000,
    audioBitrateBps: 192_000,
    scale: 1,
    description: 'Exact storyboard reference spec (1080p 60fps, ~5 Mbps)',
  },
  'standard-hd': {
    id: 'standard-hd',
    label: 'Standard HD · 1080p @ 30fps (12 Mbps)',
    shortLabel: 'Standard HD',
    resolution: '1080p',
    width: 1920,
    height: 1080,
    fps: 30,
    videoBitrateBps: 12_000_000,
    audioBitrateBps: 192_000,
    scale: 1,
    description: 'Clean Full HD delivery for web embeds and social sharing',
  },
  'professional-hd': {
    id: 'professional-hd',
    label: 'Professional Full HD · 1080p @ 60fps (20 Mbps)',
    shortLabel: 'Pro Full HD',
    resolution: '1080p',
    width: 1920,
    height: 1080,
    fps: 60,
    videoBitrateBps: 20_000_000,
    audioBitrateBps: 256_000,
    scale: 1,
    description: 'Default high-clarity 60fps agency master preserving razor-sharp UI typography',
    isDefault: true,
  },
  'ultra-hd': {
    id: 'ultra-hd',
    label: 'Ultra Quality · 1440p @ 60fps (35 Mbps)',
    shortLabel: 'Ultra 1440p',
    resolution: '1440p',
    width: 2560,
    height: 1440,
    fps: 60,
    videoBitrateBps: 35_000_000,
    audioBitrateBps: 256_000,
    scale: 1,
    description: '60fps QHD master for Retina displays, Behance & client pitches',
  },
  'premium-4k': {
    id: 'premium-4k',
    label: 'Premium 4K · 2160p @ 30fps (60 Mbps)',
    shortLabel: 'Premium 4K',
    resolution: '4k',
    width: 3840,
    height: 2160,
    fps: 30,
    videoBitrateBps: 60_000_000,
    audioBitrateBps: 320_000,
    scale: 1,
    description: 'Native 4K UHD agency presentation master (requires high-res captures)',
  },
};

export interface VideoExportConfig {
  qualityPreset: VideoQualityPresetId;
  bitrateMode: 'numeric' | 'remotion-preset';
  videoBitrateBps: number; // e.g. 20_000_000
  remotionQualityPreset: RemotionQualityString;
  audioBitrateBps: number; // e.g. 256_000
  exportScale: 1 | 2;
  hardwareAcceleration: HardwareAccelerationPreference;
  keyframeIntervalSec: number;
  customWidth?: number;
  customHeight?: number;
}

export const DEFAULT_VIDEO_EXPORT_CONFIG: VideoExportConfig = {
  qualityPreset: 'professional-hd',
  bitrateMode: 'numeric',
  videoBitrateBps: 20_000_000,
  remotionQualityPreset: 'very-high',
  audioBitrateBps: 256_000,
  exportScale: 1,
  hardwareAcceleration: 'no-preference',
  keyframeIntervalSec: 2,
};

export interface CreativeDirectionConcept {
  industry: string;
  targetAudience: string;
  visualLanguage: string;
  openingHook: string;
  storytellingArc: string;
  typographyDirection: string;
  backgroundTreatment: string;
  transitionLanguage: string;
  pacingStrategy: string;
  recommendedTemplateId: VideoStylePresetId;
  reasoning: string;
  generatedAt: number;
  mode: CreativeGenerationMode;
}

export interface SoundDesignConfig {
  enabled: boolean;
  includeSynthAccents: boolean;
  accentIntensity: number; // 0..1
  fadeInSec: number;
  fadeOutSec: number;
  musicVolume: number; // 0..1
  silentExport: boolean;
}

export type MorphProBackdropMode = 'dark-studio' | 'light-studio' | 'brand-gradient';
export type MorphProDurationPreset = 15 | 30 | 45.1 | 60;

export interface MorphProConfig {
  // Visual settings
  useAutoBrandColors: boolean;
  customAccentColor: string;
  backdropMode: MorphProBackdropMode;
  showGrid: boolean;
  particleIntensity: number; // 0..1
  glowIntensity: number; // 0..1
  typographyStyle: TypographyStyleId;
  // Animation settings
  motionIntensity: number; // 0.5..1.5
  cameraMovement: number; // 0..1.5
  parallaxIntensity: number; // 0..1.5
  deviceMorphSpeed: number; // 0.6..1.6
  scrollSpeed: number; // 0.6..1.5
  sectionPauseWeight: number; // 0..1
  scanLineColor: string; // '' = auto brand accent
  transitionOverlapSec: number; // 0.25..0.8
  introDurationScale: number; // 0.7..1.4
  finaleDurationScale: number; // 0.7..1.4
  // Content settings
  brandNameOverride: string;
  taglineOverride: string;
  supportingTextOverride: string;
  introPanelStyle: 'three-crops' | 'hero-focus';
  enabledDevices: DeviceKind[];
  showSectionDescriptions: boolean;
  durationPreset: MorphProDurationPreset;
}

export const DEFAULT_MORPH_PRO_CONFIG: MorphProConfig = {
  useAutoBrandColors: true,
  customAccentColor: '#38BDF8',
  backdropMode: 'brand-gradient',
  showGrid: true,
  particleIntensity: 0.65,
  glowIntensity: 0.75,
  typographyStyle: 'auto',
  motionIntensity: 1.0,
  cameraMovement: 1.0,
  parallaxIntensity: 1.0,
  deviceMorphSpeed: 1.0,
  scrollSpeed: 1.0,
  sectionPauseWeight: 0.65,
  scanLineColor: '',
  transitionOverlapSec: 0.5,
  introDurationScale: 1.0,
  finaleDurationScale: 1.0,
  brandNameOverride: '',
  taglineOverride: '',
  supportingTextOverride: '',
  introPanelStyle: 'three-crops',
  enabledDevices: ['desktop', 'laptop', 'tablet', 'smartphone'],
  showSectionDescriptions: true,
  durationPreset: 45.1,
};

export interface VideoResolutionSpec {
  id: VideoResolutionPresetId;
  label: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  width: number;
  height: number;
  description: string;
}

export const VIDEO_RESOLUTIONS: Record<VideoResolutionPresetId, VideoResolutionSpec> = {
  '720p': {
    id: '720p',
    label: '1280 × 720 (16:9 HD Fast)',
    aspectRatio: '16:9',
    width: 1280,
    height: 720,
    description: 'Fast widescreen HD preview & web-optimized share',
  },
  '1080p': {
    id: '1080p',
    label: '1920 × 1080 (16:9 Full HD)',
    aspectRatio: '16:9',
    width: 1920,
    height: 1080,
    description: 'Standard widescreen presentation & portfolio reel',
  },
  '1440p': {
    id: '1440p',
    label: '2560 × 1440 (16:9 Ultra HD)',
    aspectRatio: '16:9',
    width: 2560,
    height: 1440,
    description: 'Retina QHD master for ultra-crisp interface showcases',
  },
  'vertical-1080': {
    id: 'vertical-1080',
    label: '1080 × 1920 (9:16 Vertical)',
    aspectRatio: '9:16',
    width: 1080,
    height: 1920,
    description: 'Reels, TikTok & mobile-first vertical showcase',
  },
  'square-1080': {
    id: 'square-1080',
    label: '1080 × 1080 (1:1 Square)',
    aspectRatio: '1:1',
    width: 1080,
    height: 1080,
    description: 'Social feeds, Dribbble & Behance square cards',
  },
  '4k': {
    id: '4k',
    label: '3840 × 2160 (4K UHD)',
    aspectRatio: '16:9',
    width: 3840,
    height: 2160,
    description: 'Ultra-sharp 4K agency master render',
  },
};

export interface AnalyzedSection {
  id: string;
  kind: 'nav' | 'hero' | 'features' | 'cards' | 'gallery' | 'cta' | 'footer' | 'content';
  title: string;
  summary: string;
  y: number;
  height: number;
  yPct: number; // 0..1 normalized vertical position in document
  heightPct: number;
  elementCount: number;
}

export interface AnalyzedBrandColors {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
  swatches: string[];
}

export interface AnalyzedTypography {
  headingFont: string;
  bodyFont: string;
  heroHeadline: string;
  heroSubheadline: string;
}

export interface WebsiteAnalysis {
  url: string;
  domain: string;
  siteName: string;
  title: string;
  tagline: string;
  logoText: string;
  logoImageUrl?: string;
  logoBlobKey?: string;
  logoDriveFileId?: string;
  brandColors: AnalyzedBrandColors;
  typography: AnalyzedTypography;
  navLinks: string[];
  ctaButtons: string[];
  sections: AnalyzedSection[];
  cardTitles: string[];
  galleryImageCount: number;
  hasFooter: boolean;
  documentHeight: number;
  viewportWidth: number;
  visualTone: 'dark-tech' | 'editorial-light' | 'vibrant-brand' | 'corporate-clean';
  recommendedStyle: VideoStylePresetId;
  extractionQuality: 'full-semantic' | 'partial-semantic' | 'screenshot-only';
  extractionNote?: string;
  analyzedAt: number;
}

export interface VideoScene {
  id: string;
  sceneNumber: number;
  name: string;
  component: MotionComponentId;
  durationSec: number;
  websiteElements: string[];
  cameraMovement: CameraMovementId;
  easing: EasingCurveId;
  animationDescription: string;
  transition: TransitionTypeId;
  backgroundStyle: SceneBackgroundStyle;
  overlayTitle: string;
  overlaySubtitle: string;
  sfxCue: SfxCueId;
  renderEngine: SceneRenderEngine;
  deviceFocus?: DeviceKind;
  scrollStartPct?: number; // 0..1
  scrollEndPct?: number; // 0..1
  highlightFocus?: {
    label: string;
    xPct: number;
    yPct: number;
    widthPct: number;
    heightPct: number;
  };
  veoPrompt?: string;
  veoClipUrl?: string;
  veoStatus?: 'idle' | 'generating' | 'ready' | 'error';
  veoError?: string;
}

export interface VideoAudioTrack {
  audioId: string;
  filename: string;
  sizeBytes: number;
  volume: number; // 0..1
  dataUrl?: string;
  audioBlobKey?: string;
  audioDriveFileId?: string;
}

export type VideoExportStage =
  | 'idle'
  | 'preparing'
  | 'loading-assets'
  | 'rendering-frames'
  | 'encoding'
  | 'finalizing'
  | 'validating'
  | 'ready'
  | 'failed';

export interface ServerVideoProbeResult {
  valid: boolean;
  formatName: string;
  videoCodec: string;
  pixelFormat: string;
  width: number;
  height: number;
  durationSec: number;
  fps: number;
  frameCount: number;
  hasAudio: boolean;
  audioCodec?: string;
  mp4Boxes: string[];
  decodedCheckpoints: {
    startOk: boolean;
    middleOk: boolean;
    endOk: boolean;
  };
  validationNotes?: string[];
}

export interface RenderedVideoArtifact {
  jobId: string;
  downloadUrl: string;
  filename: string;
  format: VideoFormat;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  fileSizeBytes: number;
  codec: string;
  renderedAt: number;
  renderer?: string;
  ffmpegVersion?: string;
  exitCode?: number;
  frameCount?: number;
  probe?: ServerVideoProbeResult;
  stderrTail?: string;
}

export interface ClientVideoDecodeCheckpoint {
  label: 'start' | 'middle' | 'end';
  timeSec: number;
  decoded: boolean;
  nonBlack: boolean;
  avgLuma: number;
}

export interface VideoExportDiagnostics {
  renderer: string;
  ffmpegVersion: string;
  exitCode: number | null;
  encodedSizeBytes: number;
  blobSizeBytes: number;
  downloadedSizeBytes: number | null;
  detectedFormat: string;
  videoCodec: string;
  pixelFormat: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  frameCount: number;
  mp4Boxes: string[];
  serverCheckpoints: { startOk: boolean; middleOk: boolean; endOk: boolean } | null;
  browserCheckpoints: ClientVideoDecodeCheckpoint[];
  playerError: string | null;
  backendLogs: string;
  validationPassed: boolean;
  validationError: string | null;
}

export interface VerifiedVideoRuntimeArtifact {
  artifact: RenderedVideoArtifact;
  blob: Blob;
  objectUrl: string;
  diagnostics: VideoExportDiagnostics;
}

export interface AiApiErrorDetail {
  statusCode: number;
  code: string;
  message: string;
  troubleshooting: string;
  retryable: boolean;
  endpoint?: string;
  apiVersion?: string;
  timestamp: number;
}

export interface AiProviderDiagnostics {
  provider: string;
  model: string;
  apiVersion: string;
  endpoint: string;
  modelInfoEndpoint: string;
  sdkVersion: string;
  authStatus: 'missing_key' | 'configured_unverified' | 'authenticated' | 'invalid_key' | 'permission_denied';
  accessStatus: 'unverified' | 'accessible' | 'not_found' | 'restricted' | 'rate_limited' | 'error';
  quotaStatus: string;
  billingNote: string;
  ffmpegAvailable: boolean;
  supportedDurationsSec: number[];
  supportedAspectRatios: Array<'16:9' | '9:16'>;
  supportedResolutions: Array<'720p' | '1080p' | '4k'>;
  supportsImageToVideo: boolean;
  modelMetadata?: {
    name?: string;
    displayName?: string;
    version?: string;
    description?: string;
    supportedGenerationMethods?: string[];
  } | null;
  lastError: AiApiErrorDetail | null;
  checkedAt: number | null;
}

export interface AiApiTestClipResult {
  clipId: string;
  clipUrl: string;
  interactionId?: string;
  mimeType: string;
  sizeBytes: number;
  probe: ServerVideoProbeResult;
  model: string;
  apiVersion: string;
  endpoint: string;
  durationSec: number;
  resolution: '720p' | '1080p' | '4k';
  aspectRatio: '16:9' | '9:16';
  testedAt: number;
}

export interface AiClipGenerationRecord {
  clipIndex: number;
  sceneNumbers: number[];
  sceneTitle: string;
  prompt: string;
  durationSec: number;
  status: 'queued' | 'generating' | 'validating' | 'completed' | 'failed';
  clipId?: string;
  clipUrl?: string;
  interactionId?: string;
  mimeType?: string;
  sizeBytes?: number;
  probe?: ServerVideoProbeResult;
  error?: string;
  errorStatusCode?: number;
  errorCode?: string;
  troubleshooting?: string;
  retryable?: boolean;
  startedAt?: number;
  completedAt?: number;
}

export interface AiFullVideoJobStatus {
  jobId: string;
  engine: 'gemini-omni' | 'google-veo';
  model: AiVideoModelId;
  apiVersion: string;
  endpoint: string;
  status: 'queued' | 'generating' | 'assembling' | 'validating' | 'completed' | 'partial' | 'failed' | 'aborted';
  aspectRatio: '16:9' | '9:16';
  resolution: '720p' | '1080p' | '4k';
  targetDurationSec: number;
  clips: AiClipGenerationRecord[];
  finalArtifact?: RenderedVideoArtifact | null;
  assemblyMode?: 'single-clip-passthrough' | 'lossless-concat' | 'normalized-h264';
  ffmpegAvailable?: boolean;
  error?: string;
  lastError?: AiApiErrorDetail | null;
  createdAt: number;
  updatedAt: number;
}

export interface ImportedFlowVideoMeta {
  filename: string;
  sizeBytes: number;
  mimeType: string;
  width: number;
  height: number;
  durationSec: number;
  importedAt: number;
  sourceLabel: string;
}

export interface VideoProjectState {
  stylePreset: VideoStylePresetId;
  creationMode: VideoCreationMode;
  targetDurationSec: number;
  resolution: VideoResolutionPresetId;
  format: VideoFormat;
  fps: 24 | 30 | 60;
  scenes: VideoScene[];
  analysis: WebsiteAnalysis | null;
  audioTrack: VideoAudioTrack | null;
  sfxEnabled: boolean;
  storyboardSource: 'gemini' | 'deterministic';
  lastRender: RenderedVideoArtifact | null;
  renderEngine?: VideoRenderEngineId;
  language?: PresentationLanguage;
  showDescriptions?: boolean;
  customHeadline?: string;
  customSubheadline?: string;
  generationEngine?: VideoGenerationEngine;
  aiModel?: AiVideoModelId;
  sceneCount?: number;
  animationIntensity?: AnimationIntensity;
  cameraPreference?: 'auto' | CameraMovementId;
  audioPreference?: AudioPreference;
  customInstructions?: string;
  googleFlowUrl?: string;
  lastImportedVideoMeta?: ImportedFlowVideoMeta | null;
  // Studio 2.0 Export Quality, AI Creative Director & Customization
  exportConfig?: VideoExportConfig;
  generationMode?: CreativeGenerationMode;
  creativeLevel?: CreativeLevel;
  customCreativePrompt?: string;
  creativeSeed?: number;
  typographyStyle?: TypographyStyleId;
  motionSpeed?: MotionSpeedId;
  sceneComplexity?: SceneComplexityId;
  deviceComposition?: DeviceCompositionId;
  creativeConcept?: CreativeDirectionConcept | null;
  soundDesign?: SoundDesignConfig;
  morphProConfig?: MorphProConfig;
  // Custom Remotion Template (MSTP) reference
  activeCustomTemplateId?: string | null;
  activeCustomTemplateName?: string | null;
}

export interface VeoCapabilities {
  model: string;
  apiVersion: string;
  endpoint: string;
  sdkVersion: string;
  apiKeyConfigured: boolean;
  requiresPaidKey: boolean;
  ffmpegAvailable: boolean;
  supportedDurationsSec: number[];
  supportedAspectRatios: Array<'16:9' | '9:16'>;
  supportedResolutions: Array<'720p' | '1080p' | '4k'>;
  supportsInputImages: boolean;
  supportsMultiImageRefs?: boolean;
  maxReferenceImages?: number;
  supportsChainedExtension?: boolean;
  guidance: string;
}
