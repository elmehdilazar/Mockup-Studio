import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Code2,
  Download,
  History,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { MockupProject } from '../../types/mockup';
import {
  VIDEO_RESOLUTIONS,
  type AnimationIntensity,
  type CameraMovementId,
  type MotionComponentId,
  type MotionSpeedId,
  type SceneBackgroundStyle,
  type TransitionTypeId,
  type TypographyStyleId,
  type VideoProjectState,
  type VideoResolutionPresetId,
} from '../../types/video';
import {
  ALL_CUSTOMIZABLE_PROPERTIES,
  MSTP_SCHEMA_VERSION,
  type CustomTemplateCustomizationState,
  type CustomizablePropertyId,
  type StoredCustomTemplate,
  type TemplateAspectRatio,
  type TemplateStoryboardSceneSpec,
} from '../../types/customTemplate';
import {
  ALLOWED_BACKGROUNDS,
  ALLOWED_CAMERA_MOVEMENTS,
  ALLOWED_MOTION_COMPONENTS,
  ALLOWED_TRANSITIONS,
} from '../../lib/templatePackageValidator';
import {
  installCustomTemplatePackage,
  restoreCustomTemplateVersion,
  saveCustomTemplateCustomization,
  updateCustomTemplate,
} from '../../lib/customTemplateStorage';
import { exportCustomTemplatePackage } from '../../lib/templateExporter';

type EditorTab = 'customize' | 'storyboard' | 'history' | 'export' | 'source';

interface CustomTemplateEditorModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialTab?: EditorTab;
  template: StoredCustomTemplate | null;
  project: MockupProject;
  videoState: VideoProjectState;
  onSaved: (template: StoredCustomTemplate, applyNow?: boolean) => void;
  onClose: () => void;
}

function triggerBrowserDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function CustomTemplateEditorModal({
  isOpen,
  mode,
  initialTab = 'customize',
  template,
  project,
  videoState,
  onSaved,
  onClose,
}: CustomTemplateEditorModalProps) {
  const [activeTab, setActiveTab] = useState<EditorTab>(initialTab);
  const [name, setName] = useState('');
  const [author, setAuthor] = useState('Mockup Studio Creator');
  const [version, setVersion] = useState('1.0.0');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<StoredCustomTemplate['manifest']['category']>('editorial');
  const [customization, setCustomization] = useState<CustomTemplateCustomizationState>({});
  const [scenes, setScenes] = useState<TemplateStoryboardSceneSpec[]>([]);
  const [exportFormat, setExportFormat] = useState<'zip' | 'json'>('zip');
  const [includeProjectAssets, setIncludeProjectAssets] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage(null);
    setStatusMessage(null);

    if (mode === 'edit' && template) {
      setActiveTab(initialTab);
      setName(template.manifest.name);
      setAuthor(template.manifest.author);
      setVersion(template.manifest.version);
      setDescription(template.manifest.description);
      setCategory(template.manifest.category);
      setCustomization(structuredClone(template.customization || {}));
      setScenes(structuredClone(template.storyboard.scenes));
      setExportFormat(template.manifest.templateType === 'advanced-remotion' ? 'zip' : 'zip');
      setIncludeProjectAssets(false);
    } else {
      setActiveTab('storyboard');
      setName(`${project.name || 'Custom'} Motion Template`);
      setAuthor('Mockup Studio Creator');
      setVersion('1.0.0');
      setDescription('Reusable declarative Remotion video template created in Mockup Studio.');
      setCategory('cinematic');
      setCustomization({
        accentColorOverride: videoState.analysis?.brandColors?.accent || '#38BDF8',
        durationSecOverride: Math.max(10, Math.round(videoState.targetDurationSec || 25)),
        motionSpeedOverride: videoState.motionSpeed || 'normal',
        animationIntensityOverride: videoState.animationIntensity || 'balanced',
        typographyStyleOverride: videoState.typographyStyle || 'auto',
        resolutionOverride: videoState.resolution || '1080p',
        fpsOverride: videoState.fps || 30,
      });
      setScenes(
        videoState.scenes.length > 0
          ? videoState.scenes.map((s, idx) => ({
              id: s.id || `scene-${idx + 1}`,
              sceneNumber: idx + 1,
              name: s.name,
              component: s.component,
              durationSec: s.durationSec,
              overlayTitle: idx === 0 ? '{{websiteName}}' : s.overlayTitle,
              overlaySubtitle: idx === 0 ? '{{websiteUrl}}' : s.overlaySubtitle,
              deviceFocus: s.deviceFocus,
              cameraMovement: s.cameraMovement,
              transition: s.transition,
              easing: s.easing,
              backgroundStyle: s.backgroundStyle,
              sfxCue: s.sfxCue,
              emphasisNote: s.animationDescription,
            }))
          : [
              {
                id: 'scene-1',
                sceneNumber: 1,
                name: 'Brand Opening Hook',
                component: 'KineticTypographyHook',
                durationSec: 5,
                overlayTitle: '{{websiteName}}',
                overlaySubtitle: '{{websiteUrl}}',
                deviceFocus: 'desktop',
                cameraMovement: 'dolly-in',
                transition: 'editorial-curtain',
                easing: 'expo-out',
                backgroundStyle: 'dark-studio',
                sfxCue: 'shutter-reveal',
                emphasisNote: 'Opening statement',
              },
              {
                id: 'scene-2',
                sceneNumber: 2,
                name: 'Homepage Reveal',
                component: 'HeroSectionReveal',
                durationSec: 6,
                overlayTitle: 'Live Experience',
                overlaySubtitle: 'Bound automatically to real website captures',
                deviceFocus: 'desktop',
                cameraMovement: 'parallax-drift',
                transition: 'cinematic-wipe',
                easing: 'quint-out',
                backgroundStyle: 'obsidian-grid',
                sfxCue: 'subtle-whoosh',
                emphasisNote: 'Hero section',
              },
              {
                id: 'scene-3',
                sceneNumber: 3,
                name: 'Multi-Device Finale',
                component: 'MultiDeviceFinalReveal',
                durationSec: 6,
                overlayTitle: '{{websiteName}}',
                overlaySubtitle: '{{websiteUrl}}',
                deviceFocus: 'desktop',
                cameraMovement: 'dolly-out',
                transition: 'cross-dissolve',
                easing: 'quint-out',
                backgroundStyle: 'brand-gradient',
                sfxCue: 'minimal-chime',
                emphasisNote: 'Multi-device showcase',
              },
            ]
      );
    }
  }, [isOpen, mode, initialTab, template, project.name, videoState]);

  if (!isOpen) return null;

  const supportedProps = new Set<CustomizablePropertyId>(
    mode === 'edit' && template
      ? template.manifest.customizableProperties
      : [...ALL_CUSTOMIZABLE_PROPERTIES]
  );
  const canCustomize = (prop: CustomizablePropertyId) => supportedProps.has(prop);

  const handleSave = async (applyAfterSave = false) => {
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setErrorMessage('Template name must be at least 2 characters.');
      return;
    }
    if (scenes.length === 0) {
      setErrorMessage('Template must contain at least 1 scene.');
      return;
    }

    setIsBusy(true);
    setErrorMessage(null);

    try {
      const totalDurationSec =
        customization.durationSecOverride ||
        Math.round(scenes.reduce((acc, s) => acc + (s.durationSec || 4), 0) * 10) / 10;

      if (mode === 'create') {
        const slugBase = cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 42);
        const templateId = `custom-${slugBase || 'template'}-${Date.now().toString(36).slice(-4)}`;

        const saved = await installCustomTemplatePackage(
          {
            manifest: {
              templateId,
              name: cleanName,
              author: author.trim() || 'Mockup Studio Creator',
              version: version.trim() || '1.0.0',
              schemaVersion: MSTP_SCHEMA_VERSION,
              description: description.trim() || 'Custom declarative Remotion template.',
              category,
              templateType: 'declarative',
              compatibleAppVersions: '>=2.0.0',
              compatibleRemotionVersions: '^4.0.0',
              requiredAssets: [
                { key: 'websiteName', required: true },
                { key: 'desktopScreenshot', required: true },
                { key: 'mobileScreenshot', required: false },
                { key: 'fullPageScreenshots', required: false },
              ],
              dependencies: ['react', 'remotion', '@remotion/transitions'],
              compositionEntry: 'WebsitePresentationComposition',
              supportedAspectRatios: ['16:9', '1:1', '9:16'],
              defaultDurationSec: totalDurationSec,
              defaultResolution: customization.resolutionOverride || '1080p',
              defaultFps: customization.fpsOverride || 30,
              customizableProperties: [...ALL_CUSTOMIZABLE_PROPERTIES],
              rendererCompatibility: { webRenderer: true },
            },
            templateConfig: {
              schemaVersion: MSTP_SCHEMA_VERSION,
              templateId,
              creativeDirection: {
                conceptName: cleanName,
                visualTone: description.trim() || 'Custom creative motion design',
                pacingProfile: 'Custom Remotion pacing',
                recommendedIndustry: 'Websites · Agencies · Products',
                animationStyleLabel: `${category} custom template`,
              },
              theme: {
                baseStylePreset: videoState.stylePreset || 'complete-creative-portfolio',
                isLightTheme: Boolean(customization.isLightThemeOverride),
                bgBase: customization.isLightThemeOverride ? '#F4F1EA' : '#07080D',
                bgSecondary: customization.isLightThemeOverride ? '#E7E2D7' : '#111420',
                surfaceColor: customization.isLightThemeOverride
                  ? 'rgba(255,255,255,0.95)'
                  : 'rgba(17,20,32,0.92)',
                borderColor: customization.isLightThemeOverride
                  ? 'rgba(24,24,27,0.16)'
                  : 'rgba(255,255,255,0.14)',
                textPrimary: customization.isLightThemeOverride ? '#111113' : '#F8FAFC',
                textMuted: customization.isLightThemeOverride ? '#52525B' : '#94A3B8',
                accentColor: customization.accentColorOverride || '#38BDF8',
                secondaryAccentColor: customization.secondaryColorOverride || '#6366F1',
                showBlueprintGrid: customization.backgroundStyleOverride === 'obsidian-grid',
                showEditorialRules: true,
                showRadialGlow: !customization.isLightThemeOverride,
                frameStyle: customization.isLightThemeOverride ? 'browser-light' : 'metallic-bezel',
                frameRadiusPx: 14,
              },
              deviceLayout: {
                primaryDevice: 'desktop',
                featuredDevices: ['desktop', 'laptop', 'tablet', 'smartphone'],
                showDeviceFrames: customization.showDeviceFramesOverride ?? true,
                showViewportLabels: customization.showViewportLabelsOverride ?? true,
              },
              exportDefaults: {
                resolution: customization.resolutionOverride || '1080p',
                fps: customization.fpsOverride || 30,
                bitrateMbps: customization.exportBitrateMbpsOverride || 20,
              },
            },
            storyboard: {
              schemaVersion: MSTP_SCHEMA_VERSION,
              templateId,
              totalDurationSec,
              scenes: scenes.map((s, idx) => ({ ...s, sceneNumber: idx + 1 })),
            },
            animationConfig: {
              schemaVersion: MSTP_SCHEMA_VERSION,
              templateId,
              defaultMotionSpeed: customization.motionSpeedOverride || 'normal',
              defaultAnimationIntensity: customization.animationIntensityOverride || 'balanced',
              defaultTypographyStyle: customization.typographyStyleOverride || 'auto',
              springConfig: { damping: 22, stiffness: 120, mass: 1 },
              transitionDurationSec: 0.45,
              showDescriptionsByDefault: customization.showDescriptionsOverride ?? true,
            },
            assets: [],
            sourceFiles: [],
            packageFormat: 'json',
            packageSizeBytes: 0,
          },
          {
            status: 'compatible',
            appVersionCompatible: true,
            remotionVersionCompatible: true,
            schemaCompatible: true,
            dependenciesValid: true,
            renderer: {
              webRendererCompatible: true,
              recommendedRenderer: 'remotion-browser',
              registeredInApp: false,
              summary: 'Remotion Web Renderer Compatible',
              notes: [],
            },
          }
        );

        onSaved(saved, applyAfterSave);
        onClose();
        return;
      }

      if (!template) return;

      await saveCustomTemplateCustomization(template.templateId, customization);
      const updated = await updateCustomTemplate(
        template.templateId,
        (prev) => ({
          ...prev,
          manifest: {
            ...prev.manifest,
            name: cleanName,
            author: author.trim() || prev.manifest.author,
            version: version.trim() || prev.manifest.version,
            description: description.trim() || prev.manifest.description,
            category,
            defaultDurationSec: totalDurationSec,
            defaultResolution: customization.resolutionOverride || prev.manifest.defaultResolution,
            defaultFps: customization.fpsOverride || prev.manifest.defaultFps,
          },
          storyboard: {
            ...prev.storyboard,
            totalDurationSec,
            scenes: scenes.map((s, idx) => ({ ...s, sceneNumber: idx + 1 })),
          },
          customization: structuredClone(customization),
        }),
        `Edited template (${cleanName} v${version.trim() || template.manifest.version})`
      );

      if (updated) {
        setStatusMessage('Template changes saved (previous version archived in Version History).');
        onSaved(updated, applyAfterSave);
        if (applyAfterSave) onClose();
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save template changes.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRestoreVersion = async (index: number) => {
    if (!template) return;
    setIsBusy(true);
    try {
      const restored = await restoreCustomTemplateVersion(template.templateId, index);
      if (restored) {
        setName(restored.manifest.name);
        setVersion(restored.manifest.version);
        setDescription(restored.manifest.description);
        setScenes(structuredClone(restored.storyboard.scenes));
        setStatusMessage(`Restored version v${restored.manifest.version}.`);
        onSaved(restored, false);
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportPackage = async () => {
    if (!template) return;
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const workingTemplate: StoredCustomTemplate = {
        ...template,
        manifest: {
          ...template.manifest,
          name: name.trim() || template.manifest.name,
          author: author.trim() || template.manifest.author,
          version: version.trim() || template.manifest.version,
          description: description.trim() || template.manifest.description,
        },
        customization,
        storyboard: {
          ...template.storyboard,
          scenes: scenes.map((s, idx) => ({ ...s, sceneNumber: idx + 1 })),
        },
      };
      const exported = await exportCustomTemplatePackage(workingTemplate, {
        format: exportFormat,
        includeProjectAssets,
        project,
        videoState,
      });
      triggerBrowserDownload(exported.blob, exported.fileName);
      setStatusMessage(
        `Exported ${exported.fileName} (${(exported.bytes.byteLength / 1024).toFixed(1)} KB${
          exported.includedProjectAssets ? ', with project screenshots' : ', reusable clean package'
        }).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to export template package.');
    } finally {
      setIsBusy(false);
    }
  };

  const moveScene = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= scenes.length) return;
    const copy = [...scenes];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setScenes(copy.map((s, i) => ({ ...s, sceneNumber: i + 1 })));
  };

  const addScene = () => {
    setScenes((prev) => [
      ...prev,
      {
        id: `scene-${Date.now().toString(36)}`,
        sceneNumber: prev.length + 1,
        name: `Custom Scene ${prev.length + 1}`,
        component: 'HeroSectionReveal',
        durationSec: 5,
        overlayTitle: '{{websiteName}}',
        overlaySubtitle: 'Showcase highlight',
        deviceFocus: 'desktop',
        cameraMovement: 'dolly-in',
        transition: 'cross-dissolve',
        easing: 'expo-out',
        backgroundStyle: 'dark-studio',
        sfxCue: 'none',
        emphasisNote: '',
      },
    ]);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'create' ? 'Create Custom Template' : `Edit ${template?.manifest.name || 'Custom Template'}`}
      className="fixed inset-0 z-60 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] rounded-2xl border border-zinc-800 bg-[#0B0B0F] text-zinc-100 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-zinc-800 bg-[#101016] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg border border-zinc-700 bg-[#171722] flex items-center justify-center shrink-0">
              <Sliders className="w-4 h-4 text-blue-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-zinc-100 truncate">
                {mode === 'create'
                  ? 'Create New Declarative Template'
                  : `Customize & Manage — ${template?.manifest.name}`}
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                {mode === 'edit' && template
                  ? `${template.manifest.templateId} · v${template.manifest.version} · ${
                      template.manifest.templateType === 'declarative'
                        ? 'Type A Declarative'
                        : 'Type B Advanced Remotion'
                    }`
                  : 'Build a reusable MSTP v1.0.0 template from your current storyboard or scratch'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Custom Template Editor"
            className="p-2 rounded-lg border border-zinc-800 bg-[#171720] text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="shrink-0 px-5 py-2 border-b border-zinc-800 bg-[#0D0D12] flex items-center gap-1.5 overflow-x-auto">
          {mode === 'edit' && (
            <button
              type="button"
              onClick={() => setActiveTab('customize')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                activeTab === 'customize'
                  ? 'bg-blue-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
              Customize ({supportedProps.size})
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('storyboard')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              activeTab === 'storyboard'
                ? 'bg-blue-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Metadata &amp; Scenes
          </button>
          {mode === 'edit' && template && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  activeTab === 'history'
                    ? 'bg-blue-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
                }`}
              >
                <History className="w-3.5 h-3.5" aria-hidden="true" />
                Version History ({template.versionHistory?.length || 0})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('export')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  activeTab === 'export'
                    ? 'bg-blue-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
                }`}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export Package
              </button>
              {template.sourceFiles && template.sourceFiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('source')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    activeTab === 'source'
                      ? 'bg-blue-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Type B Source
                </button>
              )}
            </>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {statusMessage && (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200 flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}
          {errorMessage && (
            <div className="rounded-lg border border-red-500/35 bg-red-950/30 px-3.5 py-2 text-xs text-red-200">
              {errorMessage}
            </div>
          )}

          {/* CUSTOMIZE TAB (filtered strictly to manifest.customizableProperties) */}
          {activeTab === 'customize' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {canCustomize('brandColors') && (
                <div className="rounded-xl border border-zinc-800 bg-[#121218] p-4 space-y-3">
                  <h3 className="font-semibold text-zinc-200">Brand Colors</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-zinc-400 block">Primary Accent</span>
                      <input
                        type="color"
                        value={
                          customization.accentColorOverride ||
                          template?.templateConfig.theme.accentColor ||
                          '#38BDF8'
                        }
                        onChange={(e) =>
                          setCustomization((c) => ({ ...c, accentColorOverride: e.target.value }))
                        }
                        className="w-full h-8 rounded border border-zinc-700 bg-zinc-900 cursor-pointer"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-zinc-400 block">Secondary Accent</span>
                      <input
                        type="color"
                        value={
                          customization.secondaryColorOverride ||
                          template?.templateConfig.theme.secondaryAccentColor ||
                          '#6366F1'
                        }
                        onChange={(e) =>
                          setCustomization((c) => ({ ...c, secondaryColorOverride: e.target.value }))
                        }
                        className="w-full h-8 rounded border border-zinc-700 bg-zinc-900 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              )}

              {canCustomize('typography') && (
                <div className="rounded-xl border border-zinc-800 bg-[#121218] p-4 space-y-3">
                  <h3 className="font-semibold text-zinc-200">Typography</h3>
                  <label className="block space-y-1">
                    <span className="text-zinc-400">Typography Style</span>
                    <select
                      value={customization.typographyStyleOverride || 'auto'}
                      onChange={(e) =>
                        setCustomization((c) => ({
                          ...c,
                          typographyStyleOverride: e.target.value as TypographyStyleId,
                        }))
                      }
                      className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-2.5 py-1.5 text-zinc-100"
                    >
                      <option value="auto">Auto (Website Matched)</option>
                      <option value="modern-grotesk">Modern Grotesk</option>
                      <option value="editorial-serif">Editorial Serif</option>
                      <option value="kinetic-bold">Kinetic Bold</option>
                      <option value="technical-mono">Technical Mono</option>
                    </select>
                  </label>
                </div>
              )}

              {(canCustomize('duration') ||
                canCustomize('animationSpeed') ||
                canCustomize('motionIntensity')) && (
                <div className="rounded-xl border border-zinc-800 bg-[#121218] p-4 space-y-3">
                  <h3 className="font-semibold text-zinc-200">Pacing &amp; Motion</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {canCustomize('duration') && (
                      <label className="space-y-1">
                        <span className="text-zinc-400 block">Duration (s)</span>
                        <input
                          type="number"
                          min={5}
                          max={180}
                          value={
                            customization.durationSecOverride ??
                            template?.manifest.defaultDurationSec ??
                            30
                          }
                          onChange={(e) =>
                            setCustomization((c) => ({
                              ...c,
                              durationSecOverride: Math.max(5, Math.min(180, Number(e.target.value) || 25)),
                            }))
                          }
                          className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-2.5 py-1.5 font-mono text-zinc-100"
                        />
                      </label>
                    )}
                    {canCustomize('animationSpeed') && (
                      <label className="space-y-1">
                        <span className="text-zinc-400 block">Speed</span>
                        <select
                          value={customization.motionSpeedOverride || 'normal'}
                          onChange={(e) =>
                            setCustomization((c) => ({
                              ...c,
                              motionSpeedOverride: e.target.value as MotionSpeedId,
                            }))
                          }
                          className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-2 py-1.5 text-zinc-100"
                        >
                          <option value="slow">Slow</option>
                          <option value="normal">Normal</option>
                          <option value="fast">Fast</option>
                        </select>
                      </label>
                    )}
                    {canCustomize('motionIntensity') && (
                      <label className="space-y-1">
                        <span className="text-zinc-400 block">Intensity</span>
                        <select
                          value={customization.animationIntensityOverride || 'balanced'}
                          onChange={(e) =>
                            setCustomization((c) => ({
                              ...c,
                              animationIntensityOverride: e.target.value as AnimationIntensity,
                            }))
                          }
                          className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-2 py-1.5 text-zinc-100"
                        >
                          <option value="subtle">Subtle</option>
                          <option value="balanced">Balanced</option>
                          <option value="dynamic">Dynamic</option>
                        </select>
                      </label>
                    )}
                  </div>
                </div>
              )}

              {(canCustomize('backgroundStyle') || canCustomize('cameraMovements')) && (
                <div className="rounded-xl border border-zinc-800 bg-[#121218] p-4 space-y-3">
                  <h3 className="font-semibold text-zinc-200">Stage &amp; Camera</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {canCustomize('backgroundStyle') && (
                      <label className="space-y-1">
                        <span className="text-zinc-400 block">Background Style</span>
                        <select
                          value={customization.backgroundStyleOverride || ''}
                          onChange={(e) =>
                            setCustomization((c) => ({
                              ...c,
                              backgroundStyleOverride:
                                (e.target.value as SceneBackgroundStyle) || undefined,
                              isLightThemeOverride:
                                e.target.value === 'swiss-light'
                                  ? true
                                  : e.target.value
                                    ? false
                                    : undefined,
                            }))
                          }
                          className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-2.5 py-1.5 text-zinc-100"
                        >
                          <option value="">Template Default</option>
                          {Array.from(ALLOWED_BACKGROUNDS).map((bg) => (
                            <option key={bg} value={bg}>
                              {bg}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {canCustomize('cameraMovements') && (
                      <label className="space-y-1">
                        <span className="text-zinc-400 block">Camera Movement</span>
                        <select
                          value={customization.cameraMovementOverride || 'auto'}
                          onChange={(e) =>
                            setCustomization((c) => ({
                              ...c,
                              cameraMovementOverride: e.target.value as CameraMovementId | 'auto',
                            }))
                          }
                          className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-2.5 py-1.5 text-zinc-100"
                        >
                          <option value="auto">Scene Default</option>
                          {Array.from(ALLOWED_CAMERA_MOVEMENTS).map((cam) => (
                            <option key={cam} value={cam}>
                              {cam}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                </div>
              )}

              {(canCustomize('textOverlays') || canCustomize('pageDescriptions')) && (
                <div className="rounded-xl border border-zinc-800 bg-[#121218] p-4 space-y-3">
                  <h3 className="font-semibold text-zinc-200">Text Overlays &amp; Descriptions</h3>
                  {canCustomize('textOverlays') && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={customization.customHeadlineOverride || ''}
                        onChange={(e) =>
                          setCustomization((c) => ({ ...c, customHeadlineOverride: e.target.value }))
                        }
                        placeholder="Custom Headline Override (optional)"
                        aria-label="Custom template headline override"
                        className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-2.5 py-1.5 text-zinc-100 placeholder:text-zinc-500"
                      />
                      <input
                        type="text"
                        value={customization.customSubheadlineOverride || ''}
                        onChange={(e) =>
                          setCustomization((c) => ({
                            ...c,
                            customSubheadlineOverride: e.target.value,
                          }))
                        }
                        placeholder="Custom Subheadline Override (optional)"
                        aria-label="Custom template subheadline override"
                        className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-2.5 py-1.5 text-zinc-100 placeholder:text-zinc-500"
                      />
                    </div>
                  )}
                  {canCustomize('pageDescriptions') && (
                    <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={customization.showDescriptionsOverride ?? true}
                        onChange={(e) =>
                          setCustomization((c) => ({
                            ...c,
                            showDescriptionsOverride: e.target.checked,
                          }))
                        }
                        className="accent-blue-600"
                      />
                      Show Animated Page Descriptions
                    </label>
                  )}
                </div>
              )}

              {(canCustomize('deviceLayout') ||
                canCustomize('resolution') ||
                canCustomize('fps') ||
                canCustomize('exportBitrate') ||
                canCustomize('aspectRatio')) && (
                <div className="rounded-xl border border-zinc-800 bg-[#121218] p-4 space-y-3">
                  <h3 className="font-semibold text-zinc-200">Output &amp; Device Framing</h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    {canCustomize('resolution') && (
                      <label className="space-y-1">
                        <span className="text-zinc-400 block">Resolution</span>
                        <select
                          value={
                            customization.resolutionOverride ||
                            template?.manifest.defaultResolution ||
                            '1080p'
                          }
                          onChange={(e) =>
                            setCustomization((c) => ({
                              ...c,
                              resolutionOverride: e.target.value as VideoResolutionPresetId,
                            }))
                          }
                          className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-2 py-1.5 text-zinc-100"
                        >
                          {Object.values(VIDEO_RESOLUTIONS).map((res) => (
                            <option key={res.id} value={res.id}>
                              {res.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {canCustomize('fps') && (
                      <label className="space-y-1">
                        <span className="text-zinc-400 block">FPS</span>
                        <select
                          value={customization.fpsOverride || template?.manifest.defaultFps || 30}
                          onChange={(e) =>
                            setCustomization((c) => ({
                              ...c,
                              fpsOverride: Number(e.target.value) as 24 | 30 | 60,
                            }))
                          }
                          className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-2 py-1.5 font-mono text-zinc-100"
                        >
                          <option value={24}>24 FPS</option>
                          <option value={30}>30 FPS</option>
                          <option value={60}>60 FPS</option>
                        </select>
                      </label>
                    )}
                    {canCustomize('aspectRatio') && (
                      <label className="space-y-1">
                        <span className="text-zinc-400 block">Aspect Ratio</span>
                        <select
                          value={customization.aspectRatioOverride || '16:9'}
                          onChange={(e) =>
                            setCustomization((c) => ({
                              ...c,
                              aspectRatioOverride: e.target.value as TemplateAspectRatio,
                            }))
                          }
                          className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-2 py-1.5 font-mono text-zinc-100"
                        >
                          {(template?.manifest.supportedAspectRatios || ['16:9', '1:1', '9:16']).map(
                            (ar) => (
                              <option key={ar} value={ar}>
                                {ar}
                              </option>
                            )
                          )}
                        </select>
                      </label>
                    )}
                    {canCustomize('exportBitrate') && (
                      <label className="space-y-1">
                        <span className="text-zinc-400 block">Bitrate (Mbps)</span>
                        <input
                          type="number"
                          min={4}
                          max={100}
                          value={
                            customization.exportBitrateMbpsOverride ??
                            template?.templateConfig.exportDefaults.bitrateMbps ??
                            20
                          }
                          onChange={(e) =>
                            setCustomization((c) => ({
                              ...c,
                              exportBitrateMbpsOverride: Math.max(
                                4,
                                Math.min(100, Number(e.target.value) || 20)
                              ),
                            }))
                          }
                          className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-2.5 py-1.5 font-mono text-zinc-100"
                        />
                      </label>
                    )}
                  </div>
                  {canCustomize('deviceLayout') && (
                    <div className="flex flex-wrap gap-4 pt-1">
                      <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={customization.showDeviceFramesOverride ?? true}
                          onChange={(e) =>
                            setCustomization((c) => ({
                              ...c,
                              showDeviceFramesOverride: e.target.checked,
                            }))
                          }
                          className="accent-blue-600"
                        />
                        Show Device Frames
                      </label>
                      <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={customization.showViewportLabelsOverride ?? true}
                          onChange={(e) =>
                            setCustomization((c) => ({
                              ...c,
                              showViewportLabelsOverride: e.target.checked,
                            }))
                          }
                          className="accent-blue-600"
                        />
                        Show Viewport Telemetry
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* METADATA & STORYBOARD SCENES TAB */}
          {activeTab === 'storyboard' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-zinc-800 bg-[#121218] p-4">
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-zinc-400">Template Name</span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-3 py-1.5 text-zinc-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-400">Version (SemVer)</span>
                  <input
                    type="text"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-3 py-1.5 font-mono text-zinc-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-400">Author</span>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-3 py-1.5 text-zinc-100"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-zinc-400">Description</span>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-lg border border-zinc-700 bg-[#181822] px-3 py-1.5 text-zinc-100"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-zinc-200">
                    Storyboard Scenes ({scenes.length})
                  </h3>
                  <button
                    type="button"
                    onClick={addScene}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zinc-700 bg-[#171722] hover:bg-zinc-800 text-zinc-200 text-xs font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add Scene
                  </button>
                </div>

                <div className="space-y-2">
                  {scenes.map((scene, idx) => (
                    <div
                      key={`${scene.id}-${idx}`}
                      className="rounded-xl border border-zinc-800 bg-[#121218] p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={scene.name}
                          aria-label={`Scene ${idx + 1} name`}
                          onChange={(e) =>
                            setScenes((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, name: e.target.value } : item
                              )
                            )
                          }
                          className="w-full rounded border border-zinc-700 bg-[#181822] px-2 py-1 text-zinc-100"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <select
                          aria-label={`Scene ${idx + 1} motion component`}
                          value={scene.component}
                          onChange={(e) =>
                            setScenes((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, component: e.target.value as MotionComponentId }
                                  : item
                              )
                            )
                          }
                          className="w-full rounded border border-zinc-700 bg-[#181822] px-2 py-1 text-zinc-100"
                        >
                          {Array.from(ALLOWED_MOTION_COMPONENTS).map((comp) => (
                            <option key={comp} value={comp}>
                              {comp}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <select
                          aria-label={`Scene ${idx + 1} transition`}
                          value={scene.transition}
                          onChange={(e) =>
                            setScenes((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, transition: e.target.value as TransitionTypeId }
                                  : item
                              )
                            )
                          }
                          className="w-full rounded border border-zinc-700 bg-[#181822] px-2 py-1 text-zinc-100"
                        >
                          {Array.from(ALLOWED_TRANSITIONS).map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min={1}
                          max={45}
                          step={0.5}
                          aria-label={`Scene ${idx + 1} duration seconds`}
                          value={scene.durationSec}
                          onChange={(e) =>
                            setScenes((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      durationSec: Math.max(1, Math.min(45, Number(e.target.value) || 4)),
                                    }
                                  : item
                              )
                            )
                          }
                          className="w-full rounded border border-zinc-700 bg-[#181822] px-2 py-1 font-mono text-zinc-100"
                        />
                      </div>
                      <div className="sm:col-span-2 flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => moveScene(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move scene ${idx + 1} up`}
                          className="p-1 rounded border border-zinc-800 text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveScene(idx, 1)}
                          disabled={idx === scenes.length - 1}
                          aria-label={`Move scene ${idx + 1} down`}
                          className="p-1 rounded border border-zinc-800 text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setScenes((prev) =>
                              prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev
                            )
                          }
                          disabled={scenes.length <= 1}
                          aria-label={`Delete scene ${idx + 1}`}
                          className="p-1 rounded border border-zinc-800 text-zinc-400 hover:text-red-400 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* VERSION HISTORY TAB */}
          {activeTab === 'history' && template && (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-3.5 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-zinc-100">
                    Current Active Version: v{template.manifest.version}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Updated {new Date(template.updatedAt).toLocaleString()}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-blue-300">Active</span>
              </div>

              {template.versionHistory.length === 0 ? (
                <div className="rounded-xl border border-zinc-800 bg-[#121218] p-6 text-center text-zinc-400">
                  No archived versions yet. Previous versions are automatically saved here whenever you edit or import an update for this template.
                </div>
              ) : (
                <div className="space-y-2">
                  {template.versionHistory.map((entry, idx) => (
                    <div
                      key={`${entry.version}-${entry.savedAt}-${idx}`}
                      className="rounded-xl border border-zinc-800 bg-[#121218] p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-zinc-100">
                          v{entry.version} — {entry.manifest.name}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {entry.note} · {new Date(entry.savedAt).toLocaleString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRestoreVersion(idx)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 bg-[#181822] hover:bg-zinc-800 text-zinc-200 text-xs font-medium cursor-pointer shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* EXPORT PACKAGE TAB */}
          {activeTab === 'export' && template && (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl border border-zinc-800 bg-[#121218] p-4 space-y-3">
                <h3 className="text-sm font-semibold text-zinc-100">
                  Export Portable MSTP Template Package
                </h3>
                <p className="text-zinc-400 leading-relaxed">
                  Exports manifest, template settings, storyboard, animation configuration, custom local assets, and README so the package can be shared, edited with Claude/Codex/Gemini/Antigravity, or re-imported cleanly on any machine.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <label className="rounded-lg border border-zinc-800 bg-[#171720] p-3 flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="exportFormat"
                      checked={exportFormat === 'zip'}
                      onChange={() => setExportFormat('zip')}
                      className="mt-0.5 accent-blue-600"
                    />
                    <div>
                      <div className="font-semibold text-zinc-100">MSTP ZIP Archive (.mstp.zip)</div>
                      <div className="text-[11px] text-zinc-400">
                        Recommended. Includes manifest, configs, assets, preview &amp; Type B src/.
                      </div>
                    </div>
                  </label>
                  <label
                    className={`rounded-lg border border-zinc-800 bg-[#171720] p-3 flex items-start gap-2.5 ${
                      template.manifest.templateType === 'advanced-remotion'
                        ? 'opacity-45 cursor-not-allowed'
                        : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="radio"
                      name="exportFormat"
                      disabled={template.manifest.templateType === 'advanced-remotion'}
                      checked={exportFormat === 'json'}
                      onChange={() => setExportFormat('json')}
                      className="mt-0.5 accent-blue-600"
                    />
                    <div>
                      <div className="font-semibold text-zinc-100">Single JSON Bundle (.mstp.json)</div>
                      <div className="text-[11px] text-zinc-400">
                        Lightweight declarative JSON bundle ideal for pasting into AI prompts.
                      </div>
                    </div>
                  </label>
                </div>

                <label className="flex items-start gap-2.5 rounded-lg border border-zinc-800 bg-[#16161F] p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeProjectAssets}
                    disabled={exportFormat === 'json'}
                    onChange={(e) => setIncludeProjectAssets(e.target.checked)}
                    className="mt-0.5 accent-blue-600"
                  />
                  <div>
                    <div className="font-medium text-zinc-200">
                      Project-Specific Export: Include captured website screenshots from &quot;{project.name}&quot;
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Off by default so reusable templates never leak confidential client screenshots. API keys, auth tokens, and Firebase credentials are NEVER exported.
                    </div>
                  </div>
                </label>

                <div className="pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleExportPackage()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Export Template Package
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SOURCE TAB (Read-Only for Type B) */}
          {activeTab === 'source' && template?.sourceFiles && (
            <div className="space-y-3 text-xs">
              {template.sourceFiles.map((sf) => (
                <div
                  key={sf.path}
                  className="rounded-xl border border-zinc-800 bg-[#09090D] overflow-hidden"
                >
                  <div className="px-3.5 py-2 border-b border-zinc-800 bg-[#12121A] font-mono text-[11px] text-zinc-300">
                    {sf.path} ({sf.sizeBytes} bytes)
                  </div>
                  <pre className="p-3.5 font-mono text-[11px] text-zinc-300 overflow-x-auto max-h-72 leading-relaxed">
                    {sf.content}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-5 py-3.5 border-t border-zinc-800 bg-[#101016] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-zinc-800 bg-[#171720] hover:bg-zinc-800 text-zinc-300 text-xs font-medium cursor-pointer"
          >
            Close
          </button>
          {(activeTab === 'customize' || activeTab === 'storyboard') && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSave(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-zinc-700 bg-[#171722] hover:bg-zinc-800 text-zinc-100 text-xs font-medium cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                Save
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSave(true)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Save &amp; Apply
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
