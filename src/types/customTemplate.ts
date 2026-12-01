import type { DeviceKind, ScreenshotSegment } from './mockup';
import type {
  AnimationIntensity,
  CameraMovementId,
  EasingCurveId,
  MotionComponentId,
  MotionSpeedId,
  SceneBackgroundStyle,
  SfxCueId,
  TemplateCategoryId,
  TransitionTypeId,
  TypographyStyleId,
  VideoResolutionPresetId,
  VideoScene,
  VideoStylePresetId,
} from './video';

export const MSTP_FORMAT_NAME = 'MSTP';
export const MSTP_SCHEMA_VERSION = '1.0.0';
export const SUPPORTED_SCHEMA_MAJOR = 1;
export const MOCKUP_STUDIO_APP_VERSION = '2.0.0';
export const INSTALLED_REMOTION_VERSION = '4.0.547';
export const INSTALLED_REACT_VERSION = '19.0.1';

export const ALLOWED_TEMPLATE_DEPENDENCIES = [
  'react',
  'remotion',
  '@remotion/transitions',
  'lucide-react',
] as const;

export type CustomTemplateType = 'declarative' | 'advanced-remotion';

export type TemplateAspectRatio = '16:9' | '9:16' | '1:1';

export type CustomizablePropertyId =
  | 'brandColors'
  | 'typography'
  | 'duration'
  | 'sceneOrder'
  | 'animationSpeed'
  | 'motionIntensity'
  | 'backgroundStyle'
  | 'cameraMovements'
  | 'textOverlays'
  | 'pageDescriptions'
  | 'deviceLayout'
  | 'audio'
  | 'aspectRatio'
  | 'resolution'
  | 'fps'
  | 'exportBitrate';

export const ALL_CUSTOMIZABLE_PROPERTIES: readonly CustomizablePropertyId[] = [
  'brandColors',
  'typography',
  'duration',
  'sceneOrder',
  'animationSpeed',
  'motionIntensity',
  'backgroundStyle',
  'cameraMovements',
  'textOverlays',
  'pageDescriptions',
  'deviceLayout',
  'audio',
  'aspectRatio',
  'resolution',
  'fps',
  'exportBitrate',
] as const;

export type UniversalAssetBindingKey =
  | 'websiteName'
  | 'websiteUrl'
  | 'brandLogo'
  | 'brandColors'
  | 'typography'
  | 'desktopScreenshot'
  | 'laptopScreenshot'
  | 'tabletScreenshot'
  | 'mobileScreenshot'
  | 'fullPageScreenshots'
  | 'screenshotSegments'
  | 'heroSection'
  | 'websitePageTitles'
  | 'websiteSections'
  | 'creativeReferenceImages'
  | 'backgroundMusic'
  | 'soundEffects'
  | 'projectMetadata';

export interface TemplateAssetRequirement {
  key: UniversalAssetBindingKey;
  required: boolean;
  description?: string;
}

export interface TemplateManifest {
  templateId: string;
  name: string;
  author: string;
  version: string;
  schemaVersion: string;
  description: string;
  category: Exclude<TemplateCategoryId, 'all' | 'favorites'>;
  templateType: CustomTemplateType;
  compatibleAppVersions: string;
  compatibleRemotionVersions: string;
  requiredAssets: Array<UniversalAssetBindingKey | TemplateAssetRequirement>;
  dependencies: string[];
  compositionEntry: string;
  supportedAspectRatios: TemplateAspectRatio[];
  defaultDurationSec: number;
  defaultResolution: VideoResolutionPresetId;
  defaultFps: 24 | 30 | 60;
  customizableProperties: CustomizablePropertyId[];
  tags?: string[];
  previewImage?: string;
  rendererCompatibility?: {
    webRenderer: boolean;
    nativeRemotionRecommended?: boolean;
    notes?: string;
  };
}

export interface DeclarativeThemeTokens {
  baseStylePreset: VideoStylePresetId;
  isLightTheme: boolean;
  bgBase: string;
  bgSecondary: string;
  surfaceColor: string;
  borderColor: string;
  textPrimary: string;
  textMuted: string;
  accentColor: string;
  secondaryAccentColor?: string;
  showBlueprintGrid: boolean;
  showEditorialRules: boolean;
  showRadialGlow: boolean;
  frameStyle:
    | 'browser-dark'
    | 'browser-light'
    | 'frameless-shadow'
    | 'metallic-bezel'
    | 'architectural-wire';
  frameRadiusPx: number;
  headlineFont?: string;
  bodyFont?: string;
  editorialSerif?: boolean;
  headlineTransform?: 'none' | 'uppercase';
  chapterNumbers?: boolean;
  decorativeSvgAssetPath?: string;
}

export interface DeclarativeTemplateConfig {
  schemaVersion: string;
  templateId: string;
  creativeDirection: {
    conceptName: string;
    visualTone: string;
    pacingProfile: string;
    recommendedIndustry: string;
    animationStyleLabel: string;
  };
  theme: DeclarativeThemeTokens;
  deviceLayout: {
    primaryDevice: DeviceKind;
    featuredDevices: DeviceKind[];
    showDeviceFrames: boolean;
    showViewportLabels: boolean;
  };
  exportDefaults: {
    resolution: VideoResolutionPresetId;
    fps: 24 | 30 | 60;
    bitrateMbps: number;
  };
}

export interface TemplateStoryboardSceneSpec {
  id: string;
  sceneNumber: number;
  name: string;
  component: MotionComponentId;
  durationSec: number;
  overlayTitle: string;
  overlaySubtitle: string;
  deviceFocus?: DeviceKind;
  cameraMovement: CameraMovementId;
  transition: TransitionTypeId;
  easing: EasingCurveId;
  backgroundStyle: SceneBackgroundStyle;
  sfxCue: SfxCueId;
  emphasisNote: string;
  /** Optional semantic binding hint (e.g., 'desktopScreenshot', 'fullPageScreenshots') */
  assetBinding?: UniversalAssetBindingKey;
}

export interface TemplateStoryboardDefinition {
  schemaVersion: string;
  templateId: string;
  totalDurationSec: number;
  scenes: TemplateStoryboardSceneSpec[];
}

export interface TemplateAnimationConfig {
  schemaVersion: string;
  templateId: string;
  defaultMotionSpeed: MotionSpeedId;
  defaultAnimationIntensity: AnimationIntensity;
  defaultTypographyStyle: TypographyStyleId;
  springConfig: {
    damping: number;
    stiffness: number;
    mass: number;
  };
  transitionDurationSec: number;
  showDescriptionsByDefault: boolean;
}

export interface TemplateBinaryAsset {
  path: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  sanitized?: boolean;
}

export interface TemplateSourceFile {
  path: string;
  content: string;
  sizeBytes: number;
}

export interface SecurityScanFinding {
  severity: 'error' | 'warning';
  code: string;
  filePath: string;
  message: string;
}

export interface TemplateValidationIssue {
  severity: 'error' | 'warning';
  code:
    | 'MISSING_MANIFEST'
    | 'INVALID_JSON'
    | 'INVALID_MANIFEST'
    | 'INVALID_TEMPLATE_CONFIG'
    | 'INVALID_STORYBOARD'
    | 'INVALID_ANIMATION_CONFIG'
    | 'UNSUPPORTED_SCHEMA_VERSION'
    | 'INCOMPATIBLE_APP_VERSION'
    | 'INCOMPATIBLE_REMOTION_VERSION'
    | 'DISALLOWED_DEPENDENCY'
    | 'MISSING_DEPENDENCY'
    | 'UNSUPPORTED_ANIMATION_FEATURE'
    | 'INVALID_DIMENSIONS'
    | 'DUPLICATE_TEMPLATE_ID'
    | 'PATH_TRAVERSAL'
    | 'DISALLOWED_FILE_TYPE'
    | 'ARCHIVE_SIZE_LIMIT'
    | 'ZIP_BOMB_DETECTED'
    | 'UNSAFE_SVG_SANITIZED'
    | 'REMOTE_URL_BLOCKED'
    | 'UNSAFE_SOURCE_CODE'
    | 'MISSING_COMPOSITION_ENTRY'
    | 'ADVANCED_REVIEW_REQUIRED'
    | 'RENDERER_COMPATIBILITY_NOTE';
  message: string;
  field?: string;
}

export interface RendererCompatibilityInfo {
  webRendererCompatible: boolean;
  recommendedRenderer: 'remotion-browser' | 'native-local-remotion';
  registeredInApp: boolean;
  summary: string;
  notes: string[];
}

export interface TemplateCompatibilityReport {
  status: 'compatible' | 'compatible-with-warnings' | 'review-required' | 'incompatible';
  appVersionCompatible: boolean;
  remotionVersionCompatible: boolean;
  schemaCompatible: boolean;
  dependenciesValid: boolean;
  renderer: RendererCompatibilityInfo;
}

export interface ParsedMstpPackage {
  manifest: TemplateManifest;
  templateConfig: DeclarativeTemplateConfig;
  storyboard: TemplateStoryboardDefinition;
  animationConfig: TemplateAnimationConfig;
  readmeMarkdown?: string;
  previewImageDataUrl?: string;
  assets: TemplateBinaryAsset[];
  sourceFiles: TemplateSourceFile[];
  packageFormat: 'json' | 'zip';
  packageSizeBytes: number;
  sourceDigest?: string;
}

export interface TemplateValidationReport {
  ok: boolean;
  errors: TemplateValidationIssue[];
  warnings: TemplateValidationIssue[];
  securityFindings: SecurityScanFinding[];
  compatibility: TemplateCompatibilityReport;
  parsed: ParsedMstpPackage | null;
  isDuplicateId: boolean;
  existingVersion?: string;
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
    style: TypographyStyleId;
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
  websiteSections: Array<{
    name: string;
    summary: string;
    scrollRatio: number;
    device?: DeviceKind;
  }>;
  creativeReferenceImages: string[];
  backgroundMusic: {
    url: string | null;
    name: string | null;
    volume: number;
  };
  soundEffects: {
    enabled: boolean;
    accentIntensity: number;
  };
  projectMetadata: {
    projectId: string;
    projectName: string;
    domain: string;
    capturedDevices: DeviceKind[];
    language: 'en' | 'fr' | 'ar';
  };
}

export interface AssetRequirementMappingEntry {
  key: UniversalAssetBindingKey;
  required: boolean;
  available: boolean;
  label: string;
  detail: string;
}

export interface TemplateAssetMappingResult {
  allRequiredSatisfied: boolean;
  entries: AssetRequirementMappingEntry[];
  missingRequired: AssetRequirementMappingEntry[];
  missingOptional: AssetRequirementMappingEntry[];
}

export interface CustomTemplateCustomizationState {
  accentColorOverride?: string;
  secondaryColorOverride?: string;
  backgroundStyleOverride?: SceneBackgroundStyle;
  isLightThemeOverride?: boolean;
  typographyStyleOverride?: TypographyStyleId;
  headlineFontOverride?: string;
  durationSecOverride?: number;
  motionSpeedOverride?: MotionSpeedId;
  animationIntensityOverride?: AnimationIntensity;
  cameraMovementOverride?: CameraMovementId | 'auto';
  showDescriptionsOverride?: boolean;
  customHeadlineOverride?: string;
  customSubheadlineOverride?: string;
  showDeviceFramesOverride?: boolean;
  showViewportLabelsOverride?: boolean;
  aspectRatioOverride?: TemplateAspectRatio;
  resolutionOverride?: VideoResolutionPresetId;
  fpsOverride?: 24 | 30 | 60;
  exportBitrateMbpsOverride?: number;
  audioEnabledOverride?: boolean;
  /** Optional custom scene sequence override when sceneOrder/textOverlays are edited */
  customScenesOverride?: VideoScene[];
}

export interface DeveloperApprovalRecord {
  approved: boolean;
  approvedAt?: number;
  approvedVersion: string;
  sourceDigest: string;
  registeredInApp: boolean;
  reviewerNote?: string;
}

export interface TemplateVersionEntry {
  version: string;
  savedAt: number;
  note: string;
  manifest: TemplateManifest;
  templateConfig: DeclarativeTemplateConfig;
  storyboard: TemplateStoryboardDefinition;
  animationConfig: TemplateAnimationConfig;
  sourceDigest?: string;
}

export type AiTemplateCreativeIntensity =
  | 'minimal'
  | 'premium'
  | 'extra-creative'
  | 'experimental';

export type AiTemplateComplexity = 'clean' | 'layered' | 'cinematic';

export type AiTemplateRefinementScope =
  | 'entire-template'
  | 'single-scene'
  | 'storyboard'
  | 'animation-sequence'
  | 'device-composition'
  | 'typography'
  | 'background'
  | 'transitions';

export interface AiTemplateReferenceImage {
  id: string;
  name: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  dataUrl: string;
  sizeBytes: number;
}

export interface AiTemplateGenerationSettings {
  templateName?: string;
  description: string;
  creativeIntensity: AiTemplateCreativeIntensity;
  durationSec: number;
  aspectRatio: TemplateAspectRatio;
  animationComplexity: AiTemplateComplexity;
  language: 'en' | 'fr' | 'ar';
  preferredVisualStyle?: string;
  referenceTemplateId?: string;
  referenceTemplateName?: string;
  referenceImages?: AiTemplateReferenceImage[];
}

export interface AiCapabilityGap {
  id: string;
  label: string;
  matchedKeyword: string;
  reason: string;
  recommendedApproach: string;
}

export interface AiCapabilityGapReport {
  hasAdvancedGaps: boolean;
  gaps: AiCapabilityGap[];
  summary: string;
}

export interface AiGenerationMetadata {
  generatedByAi: true;
  model: string;
  originalPrompt: string;
  settings: Omit<AiTemplateGenerationSettings, 'referenceImages'> & {
    referenceImageCount?: number;
  };
  creativeSummary?: string;
  refinementHistory: Array<{
    at: number;
    scope: AiTemplateRefinementScope;
    instruction: string;
    targetSceneId?: string;
  }>;
  validationAttempts: number;
  generatedAt: number;
}

export interface AiGeneratedTemplateBundle {
  manifest: TemplateManifest;
  templateConfig: DeclarativeTemplateConfig;
  storyboard: TemplateStoryboardDefinition;
  animationConfig: TemplateAnimationConfig;
  readmeMarkdown: string;
  creativeSummary: string;
  validationAttempts: number;
  warnings: TemplateValidationIssue[];
  compatibility: TemplateCompatibilityReport;
  capabilityGaps?: AiCapabilityGapReport;
}

export interface AiTemplateGeneratorStatus {
  configured: boolean;
  model: string;
  schemaVersion: string;
  remotionVersion: string;
  availableMotionComponents: number;
  availableTransitions: number;
}

export interface StoredCustomTemplate {
  id: string;
  templateId: string;
  manifest: TemplateManifest;
  templateConfig: DeclarativeTemplateConfig;
  storyboard: TemplateStoryboardDefinition;
  animationConfig: TemplateAnimationConfig;
  readmeMarkdown?: string;
  previewImageDataUrl?: string;
  /** Paths of stored binary assets in IndexedDB templateAssets store (lazy-loaded on demand) */
  assetPaths: string[];
  /** Stored source files for Type B templates (for developer inspection/export only; NEVER eval'd) */
  sourceFiles?: TemplateSourceFile[];
  sourceDigest?: string;
  developerApproval?: DeveloperApprovalRecord;
  compatibility: TemplateCompatibilityReport;
  customization: CustomTemplateCustomizationState;
  versionHistory: TemplateVersionEntry[];
  isFavorite: boolean;
  installedAt: number;
  updatedAt: number;
  aiGeneration?: AiGenerationMetadata;
  cloudSync?: {
    driveFileId?: string;
    driveFolderId?: string;
    lastBackedUpAt?: number;
    contentHash?: string;
  };
}

/**
 * Runtime payload attached to RemotionWebsiteInputProps so <Player>, <Thumbnail>,
 * and renderMediaOnWeb() render the exact same custom template deterministically.
 */
export interface ActiveCustomTemplateRuntimePayload {
  templateId: string;
  name: string;
  version: string;
  templateType: CustomTemplateType;
  compositionEntry: string;
  approvedForExecution: boolean;
  registeredInApp: boolean;
  theme: DeclarativeThemeTokens;
  animationConfig: TemplateAnimationConfig;
  customization: CustomTemplateCustomizationState;
  decorativeSvgDataUrl?: string;
}
