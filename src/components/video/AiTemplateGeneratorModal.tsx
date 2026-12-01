import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  FileCode2,
  ImagePlus,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Save,
  Sparkles,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import type { MockupProject } from '../../types/mockup';
import type { VideoProjectState } from '../../types/video';
import type {
  ActiveCustomTemplateRuntimePayload,
  AiGeneratedTemplateBundle,
  AiGenerationMetadata,
  AiTemplateComplexity,
  AiTemplateCreativeIntensity,
  AiTemplateGenerationSettings,
  AiTemplateGeneratorStatus,
  AiTemplateReferenceImage,
  AiTemplateRefinementScope,
  StoredCustomTemplate,
  TemplateAspectRatio,
} from '../../types/customTemplate';
import { ALL_TEMPLATE_PROFILES } from '../../remotion/presets';
import { WebsitePresentationComposition } from '../../remotion/WebsitePresentationComposition';
import { buildRemotionInputProps, calculateRemotionTimeline } from '../../remotion/types';
import { buildUniversalTemplateAssetBindings } from '../../lib/templateAssetBindings';
import { buildScenesForCustomTemplate } from '../../lib/customTemplateRuntime';
import { createDemoProjectOverlay } from '../../lib/demoWebsiteAssets';
import {
  buildAdvancedTypeBTechnicalSpec,
  buildExternalAiPrompt,
  detectDeclarativeCapabilityGaps,
} from '../../lib/aiTemplateSpecification';
import {
  fetchAiTemplateGeneratorStatus,
  generateAiTemplateApi,
  generateAiTemplateVariationsApi,
  refineAiTemplateApi,
  regenerateAiTemplateSceneApi,
} from '../../lib/aiTemplateClient';
import { installCustomTemplatePackage } from '../../lib/customTemplateStorage';
import { exportCustomTemplatePackage } from '../../lib/templateExporter';
import { AppErrorBoundary } from '../AppErrorBoundary';

interface AiTemplateGeneratorModalProps {
  isOpen: boolean;
  project: MockupProject;
  projects: MockupProject[];
  videoState: VideoProjectState;
  existingCustomTemplates: StoredCustomTemplate[];
  initialTemplate?: StoredCustomTemplate | null;
  onSaved: (saved: StoredCustomTemplate, applyNow?: boolean) => void;
  onClose: () => void;
}

const QUICK_STARTER_PROMPTS: Array<{
  label: string;
  templateName: string;
  description: string;
  intensity: AiTemplateCreativeIntensity;
  complexity: AiTemplateComplexity;
  visualStyle: string;
  durationSec: number;
}> = [
  {
    label: 'Cinematic Architecture',
    templateName: 'Architectural Monolith Showcase',
    description:
      'Premium cinematic architecture website presentation with dark obsidian concrete studio mood, technical blueprint grid construction reveal, slow architectural dolly-in camera moves, editorial chapter titles, full-page vertical scroll tour, and a clean multi-device closing composition.',
    intensity: 'premium',
    complexity: 'cinematic',
    visualStyle: 'Dark architectural concrete & warm bronze accents',
    durationSec: 32,
  },
  {
    label: 'Swiss Editorial',
    templateName: 'Swiss Monograph Editorial',
    description:
      'Modern Swiss editorial website showcase on warm off-white gallery paper with surgical hairline grid rules, bold neo-grotesk kinetic typography hooks, asymmetric split-screen editorial plates, crisp curtain wipes, and disciplined desktop-to-mobile responsive proof.',
    intensity: 'premium',
    complexity: 'layered',
    visualStyle: 'International Typographic Style, warm paper light theme',
    durationSec: 28,
  },
  {
    label: 'Futuristic Tech',
    templateName: 'Hyper-Spatial Tech Reel',
    description:
      'Highly creative futuristic technology presentation combining kinetic typography hook, exploded 3D-illusion UI layers, parallax floating interface cards, modular Bento grid showcase, circular spotlight reveals, snappy match-cut zoom transitions, and luminous cyan-cobalt highlights.',
    intensity: 'extra-creative',
    complexity: 'cinematic',
    visualStyle: 'Obsidian studio with luminous cyan-blue spatial depth',
    durationSec: 30,
  },
];

const REFINEMENT_SUGGESTIONS: Array<{
  label: string;
  scope: AiTemplateRefinementScope;
  instruction: string;
}> = [
  {
    label: 'More kinetic typography',
    scope: 'typography',
    instruction: 'Make the typography bolder and more kinetic with punchier editorial chapter titles and sharper contrast.',
  },
  {
    label: 'Faster agency rhythm',
    scope: 'transitions',
    instruction: 'Make pacing snappier and more energetic with dynamic match-cut-zoom and diagonal-wipe transitions.',
  },
  {
    label: 'Switch to daylight gallery',
    scope: 'background',
    instruction: 'Transform the background and theme into a refined daylight gallery aesthetic with warm bone-white paper tones and hairline rules.',
  },
  {
    label: 'Add exploded UI & Bento',
    scope: 'animation-sequence',
    instruction: 'Incorporate ExplodedUiLayers and BentoGridShowcase scenes with layered spatial motion.',
  },
];

const REFINEMENT_SCOPE_OPTIONS: Array<{ value: AiTemplateRefinementScope; label: string }> = [
  { value: 'entire-template', label: 'Entire Template' },
  { value: 'single-scene', label: 'Selected Scene' },
  { value: 'storyboard', label: 'Storyboard & Arc' },
  { value: 'animation-sequence', label: 'Animation Sequence' },
  { value: 'device-composition', label: 'Device Composition' },
  { value: 'typography', label: 'Typography & Overlays' },
  { value: 'background', label: 'Background & Palette' },
  { value: 'transitions', label: 'Transitions & Camera' },
];

const PLAYER_STYLE = { width: '100%', height: '100%', display: 'block' } as const;

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function getPreviewDimensions(aspect: TemplateAspectRatio): { width: number; height: number } {
  if (aspect === '9:16') return { width: 540, height: 960 };
  if (aspect === '1:1') return { width: 720, height: 720 };
  return { width: 1280, height: 720 };
}

function bundleToTransientStoredTemplate(
  bundle: AiGeneratedTemplateBundle,
  aiMeta?: AiGenerationMetadata
): StoredCustomTemplate {
  const now = Date.now();
  return {
    id: bundle.manifest.templateId,
    templateId: bundle.manifest.templateId,
    manifest: bundle.manifest,
    templateConfig: bundle.templateConfig,
    storyboard: bundle.storyboard,
    animationConfig: bundle.animationConfig,
    readmeMarkdown: bundle.readmeMarkdown,
    assetPaths: [],
    compatibility: bundle.compatibility,
    customization: {},
    versionHistory: [],
    isFavorite: false,
    installedAt: now,
    updatedAt: now,
    aiGeneration: aiMeta,
  };
}

export function AiTemplateGeneratorModal({
  isOpen,
  project,
  projects,
  videoState,
  existingCustomTemplates,
  initialTemplate = null,
  onSaved,
  onClose,
}: AiTemplateGeneratorModalProps) {
  const [serverStatus, setServerStatus] = useState<AiTemplateGeneratorStatus | null>(null);

  // Generation form state
  const [templateName, setTemplateName] = useState(
    initialTemplate?.manifest.name || ''
  );
  const [description, setDescription] = useState(
    initialTemplate?.aiGeneration?.originalPrompt ||
      initialTemplate?.manifest.description ||
      ''
  );
  const [creativeIntensity, setCreativeIntensity] = useState<AiTemplateCreativeIntensity>(
    initialTemplate?.aiGeneration?.settings.creativeIntensity || 'extra-creative'
  );
  const [durationSec, setDurationSec] = useState<number>(
    initialTemplate?.manifest.defaultDurationSec || 30
  );
  const [aspectRatio, setAspectRatio] = useState<TemplateAspectRatio>(
    initialTemplate?.manifest.supportedAspectRatios?.[0] || '16:9'
  );
  const [animationComplexity, setAnimationComplexity] = useState<AiTemplateComplexity>(
    initialTemplate?.aiGeneration?.settings.animationComplexity || 'cinematic'
  );
  const [language, setLanguage] = useState<'en' | 'fr' | 'ar'>(
    initialTemplate?.aiGeneration?.settings.language || videoState.language || 'en'
  );
  const [preferredVisualStyle, setPreferredVisualStyle] = useState(
    initialTemplate?.aiGeneration?.settings.preferredVisualStyle || ''
  );
  const [referenceTemplateId, setReferenceTemplateId] = useState(
    initialTemplate?.aiGeneration?.settings.referenceTemplateId || ''
  );
  const [referenceImages, setReferenceImages] = useState<AiTemplateReferenceImage[]>([]);

  // Active generated bundle + variations + undo stack
  const [variations, setVariations] = useState<AiGeneratedTemplateBundle[]>(() =>
    initialTemplate
      ? [
          {
            manifest: initialTemplate.manifest,
            templateConfig: initialTemplate.templateConfig,
            storyboard: initialTemplate.storyboard,
            animationConfig: initialTemplate.animationConfig,
            readmeMarkdown: initialTemplate.readmeMarkdown || '',
            creativeSummary:
              initialTemplate.aiGeneration?.creativeSummary ||
              initialTemplate.manifest.description,
            validationAttempts: initialTemplate.aiGeneration?.validationAttempts || 1,
            warnings: [],
            compatibility: initialTemplate.compatibility,
          },
        ]
      : []
  );
  const [activeVariationIdx, setActiveVariationIdx] = useState(0);
  const [undoStack, setUndoStack] = useState<AiGeneratedTemplateBundle[]>([]);
  const [refinementHistory, setRefinementHistory] = useState<
    AiGenerationMetadata['refinementHistory']
  >(initialTemplate?.aiGeneration?.refinementHistory || []);
  const [activeModelName, setActiveModelName] = useState(
    initialTemplate?.aiGeneration?.model || 'gemini-4-hydrogen'
  );

  // Refinement UI state
  const [refinementScope, setRefinementScope] =
    useState<AiTemplateRefinementScope>('entire-template');
  const [refinementInstruction, setRefinementInstruction] = useState('');
  const [selectedSceneId, setSelectedSceneId] = useState<string>('');

  // Preview project switcher state
  const [previewProjectId, setPreviewProjectId] = useState<string>(project.id);
  const playerRef = useRef<PlayerRef>(null);

  // Busy & notification states
  const [busyMode, setBusyMode] = useState<
    null | 'generate' | 'variations' | 'refine' | 'scene' | 'save' | 'export'
  >(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<string[]>([]);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const activeBundle = variations[activeVariationIdx] || null;

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    fetchAiTemplateGeneratorStatus()
      .then((status) => {
        if (mounted) setServerStatus(status);
      })
      .catch(() => {
        // Non-blocking status probe
      });
    return () => {
      mounted = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (activeBundle && activeBundle.storyboard.scenes.length > 0) {
      if (!activeBundle.storyboard.scenes.some((s) => s.id === selectedSceneId)) {
        setSelectedSceneId(activeBundle.storyboard.scenes[0].id);
      }
    }
  }, [activeBundle, selectedSceneId]);

  const capabilityGapReport = useMemo(
    () => detectDeclarativeCapabilityGaps(description),
    [description]
  );

  const referenceTemplateOptions = useMemo(() => {
    const builtIns = ALL_TEMPLATE_PROFILES.map((p) => ({
      id: p.id,
      name: `${p.displayName} (Built-In)`,
    }));
    const customs = existingCustomTemplates.map((t) => ({
      id: t.templateId,
      name: `${t.manifest.name} (My Custom)`,
    }));
    return [...customs, ...builtIns];
  }, [existingCustomTemplates]);

  const currentSettings = useMemo((): AiTemplateGenerationSettings => {
    const matchedRef = referenceTemplateOptions.find((o) => o.id === referenceTemplateId);
    return {
      templateName: templateName.trim() || undefined,
      description: description.trim(),
      creativeIntensity,
      durationSec: Math.max(5, Math.min(180, Number(durationSec) || 30)),
      aspectRatio,
      animationComplexity,
      language,
      preferredVisualStyle: preferredVisualStyle.trim() || undefined,
      referenceTemplateId: referenceTemplateId || undefined,
      referenceTemplateName: matchedRef?.name,
      referenceImages: referenceImages.length > 0 ? referenceImages : undefined,
    };
  }, [
    templateName,
    description,
    creativeIntensity,
    durationSec,
    aspectRatio,
    animationComplexity,
    language,
    preferredVisualStyle,
    referenceTemplateId,
    referenceTemplateOptions,
    referenceImages,
  ]);

  const previewProjectOverlay = useMemo(() => {
    const chosen = projects.find((p) => p.id === previewProjectId) || project;
    return createDemoProjectOverlay(chosen);
  }, [projects, previewProjectId, project]);

  const previewRuntimeModel = useMemo(() => {
    if (!activeBundle) return null;
    const transient = bundleToTransientStoredTemplate(activeBundle);
    const bindings = buildUniversalTemplateAssetBindings(
      previewProjectOverlay.project,
      videoState
    );
    const scenes = buildScenesForCustomTemplate(transient, bindings);
    const previewState: VideoProjectState = {
      ...videoState,
      stylePreset:
        activeBundle.templateConfig.theme.baseStylePreset || 'complete-creative-portfolio',
      scenes,
      targetDurationSec: activeBundle.manifest.defaultDurationSec,
      motionSpeed: activeBundle.animationConfig.defaultMotionSpeed,
      animationIntensity: activeBundle.animationConfig.defaultAnimationIntensity,
      typographyStyle: activeBundle.animationConfig.defaultTypographyStyle,
      showDescriptions: activeBundle.animationConfig.showDescriptionsByDefault,
      language,
    };

    const runtimePayload: ActiveCustomTemplateRuntimePayload = {
      templateId: activeBundle.manifest.templateId,
      name: activeBundle.manifest.name,
      version: activeBundle.manifest.version,
      templateType: 'declarative',
      compositionEntry: 'WebsitePresentationComposition',
      approvedForExecution: true,
      registeredInApp: false,
      theme: activeBundle.templateConfig.theme,
      animationConfig: activeBundle.animationConfig,
      customization: {},
    };

    const inputProps = buildRemotionInputProps(previewProjectOverlay.project, previewState, {
      customTemplate: runtimePayload,
    });
    const fps = 30;
    const timeline = calculateRemotionTimeline(scenes, fps, previewState.stylePreset);
    const previewAspect = activeBundle.manifest.supportedAspectRatios[0] || aspectRatio;
    const dims = getPreviewDimensions(previewAspect);

    return {
      inputProps,
      timeline,
      fps,
      dims,
      previewAspect,
      scenes,
    };
  }, [activeBundle, previewProjectOverlay.project, videoState, language, aspectRatio]);

  const showSuccess = useCallback((msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => {
      setStatusBanner((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const handleUploadReferenceImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/webp']);
    const remainingSlots = Math.max(0, 3 - referenceImages.length);
    const selected = Array.from(files).slice(0, remainingSlots);
    const next: AiTemplateReferenceImage[] = [];

    for (const file of selected) {
      if (!allowedMimes.has(file.type)) {
        setErrorMsg(`"${file.name}" skipped: only PNG, JPEG, or WebP reference images are supported.`);
        continue;
      }
      if (file.size > 2.5 * 1024 * 1024) {
        setErrorMsg(`"${file.name}" skipped: each reference image must be under 2.5 MB.`);
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      next.push({
        id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        mimeType: file.type as AiTemplateReferenceImage['mimeType'],
        dataUrl,
        sizeBytes: file.size,
      });
    }

    if (next.length > 0) {
      setReferenceImages((prev) => [...prev, ...next].slice(0, 3));
    }
  };

  const handleGenerate = async () => {
    if (description.trim().length < 8) {
      setErrorMsg('Describe your desired video style in at least 8 characters before generating.');
      return;
    }
    setErrorMsg(null);
    setErrorDetails([]);
    setBusyMode('generate');
    try {
      const res = await generateAiTemplateApi(currentSettings);
      if (activeBundle) {
        setUndoStack((prev) => [activeBundle, ...prev].slice(0, 12));
      }
      setVariations([res.bundle]);
      setActiveVariationIdx(0);
      setActiveModelName(res.model);
      showSuccess(
        `Generated "${res.bundle.manifest.name}" (${res.bundle.storyboard.scenes.length} scenes · validated in ${res.bundle.validationAttempts} attempt${
          res.bundle.validationAttempts === 1 ? '' : 's'
        }).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate AI template.';
      setErrorMsg(msg);
      const validationErrors = (err as { validationErrors?: Array<{ message: string }> })
        ?.validationErrors;
      if (Array.isArray(validationErrors)) {
        setErrorDetails(validationErrors.map((e) => e.message));
      }
    } finally {
      setBusyMode(null);
    }
  };

  const handleGenerateVariations = async () => {
    if (description.trim().length < 8) {
      setErrorMsg('Describe your desired video style in at least 8 characters before generating variations.');
      return;
    }
    setErrorMsg(null);
    setErrorDetails([]);
    setBusyMode('variations');
    try {
      const res = await generateAiTemplateVariationsApi(currentSettings, 3);
      if (activeBundle) {
        setUndoStack((prev) => [activeBundle, ...prev].slice(0, 12));
      }
      setVariations(res.variations);
      setActiveVariationIdx(0);
      setActiveModelName(res.model);
      showSuccess(`Generated ${res.variations.length} distinct creative concepts. Switch tabs to preview each.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate creative variations.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleRefineWithAi = async (overrideScope?: AiTemplateRefinementScope, overrideInstruction?: string) => {
    if (!activeBundle) return;
    const scopeToUse = overrideScope || refinementScope;
    const instructionToUse = (overrideInstruction ?? refinementInstruction).trim();
    if (instructionToUse.length < 3) {
      setErrorMsg('Enter a refinement instruction (e.g., "make transitions snappier and add dark blueprint accents").');
      return;
    }
    setErrorMsg(null);
    setErrorDetails([]);
    setBusyMode('refine');
    try {
      const res = await refineAiTemplateApi({
        currentBundle: {
          manifest: activeBundle.manifest,
          templateConfig: activeBundle.templateConfig,
          storyboard: activeBundle.storyboard,
          animationConfig: activeBundle.animationConfig,
          readmeMarkdown: activeBundle.readmeMarkdown,
        },
        instruction: instructionToUse,
        scope: scopeToUse,
        targetSceneId: scopeToUse === 'single-scene' ? selectedSceneId : undefined,
        settings: {
          ...currentSettings,
          description: currentSettings.description || activeBundle.manifest.description,
        },
      });

      setUndoStack((prev) => [structuredClone(activeBundle), ...prev].slice(0, 15));
      setVariations((prev) => prev.map((b, idx) => (idx === activeVariationIdx ? res.bundle : b)));
      setRefinementHistory((prev) => [
        {
          at: Date.now(),
          scope: scopeToUse,
          instruction: instructionToUse,
          targetSceneId: scopeToUse === 'single-scene' ? selectedSceneId : undefined,
        },
        ...prev,
      ]);
      if (!overrideInstruction) setRefinementInstruction('');
      showSuccess(`Refined "${res.bundle.manifest.name}" (${scopeToUse}). Previous version saved to Undo history.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI refinement failed.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleRegenerateScene = async (sceneId: string) => {
    if (!activeBundle) return;
    setErrorMsg(null);
    setBusyMode('scene');
    try {
      const res = await regenerateAiTemplateSceneApi({
        currentBundle: {
          manifest: activeBundle.manifest,
          templateConfig: activeBundle.templateConfig,
          storyboard: activeBundle.storyboard,
          animationConfig: activeBundle.animationConfig,
          readmeMarkdown: activeBundle.readmeMarkdown,
        },
        sceneId,
        settings: {
          ...currentSettings,
          description: currentSettings.description || activeBundle.manifest.description,
        },
      });
      setUndoStack((prev) => [structuredClone(activeBundle), ...prev].slice(0, 15));
      setVariations((prev) => prev.map((b, idx) => (idx === activeVariationIdx ? res.bundle : b)));
      setRefinementHistory((prev) => [
        {
          at: Date.now(),
          scope: 'single-scene',
          instruction: `Regenerated scene ${sceneId}`,
          targetSceneId: sceneId,
        },
        ...prev,
      ]);
      showSuccess(`Regenerated scene "${sceneId}". Click Undo AI Change to revert.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to regenerate scene.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleUndoRefinement = () => {
    if (undoStack.length === 0) return;
    const [previous, ...rest] = undoStack;
    setUndoStack(rest);
    setVariations((prev) =>
      prev.length === 0
        ? [previous]
        : prev.map((b, idx) => (idx === activeVariationIdx ? previous : b))
    );
    showSuccess(`Restored previous version of "${previous.manifest.name}".`);
  };

  const buildAiMetadata = (): AiGenerationMetadata => ({
    generatedByAi: true,
    model: activeModelName,
    originalPrompt: description.trim() || activeBundle?.manifest.description || '',
    settings: {
      templateName: currentSettings.templateName,
      description: currentSettings.description || activeBundle?.manifest.description || '',
      creativeIntensity: currentSettings.creativeIntensity,
      durationSec: activeBundle?.manifest.defaultDurationSec || currentSettings.durationSec,
      aspectRatio: currentSettings.aspectRatio,
      animationComplexity: currentSettings.animationComplexity,
      language: currentSettings.language,
      preferredVisualStyle: currentSettings.preferredVisualStyle,
      referenceTemplateId: currentSettings.referenceTemplateId,
      referenceTemplateName: currentSettings.referenceTemplateName,
      referenceImageCount: referenceImages.length,
    },
    creativeSummary: activeBundle?.creativeSummary,
    refinementHistory,
    validationAttempts: activeBundle?.validationAttempts || 1,
    generatedAt: Date.now(),
  });

  const handleSaveTemplate = async (applyNow = false) => {
    if (!activeBundle) return;
    setErrorMsg(null);
    setBusyMode('save');
    try {
      const saved = await installCustomTemplatePackage(
        {
          manifest: activeBundle.manifest,
          templateConfig: activeBundle.templateConfig,
          storyboard: activeBundle.storyboard,
          animationConfig: activeBundle.animationConfig,
          readmeMarkdown: activeBundle.readmeMarkdown,
          assets: [],
          sourceFiles: [],
          packageFormat: 'json',
          packageSizeBytes: JSON.stringify(activeBundle).length,
        },
        activeBundle.compatibility,
        {
          duplicateStrategy: initialTemplate ? 'update' : 'update',
          versionNote: initialTemplate
            ? 'Updated via Native AI Template Generator'
            : 'Generated via Native AI Template Generator',
          aiGeneration: buildAiMetadata(),
        }
      );
      onSaved(saved, applyNow);
      if (!applyNow) {
        showSuccess(`Saved "${saved.manifest.name}" to My Custom Templates.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save template.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleExportBundle = async (format: 'zip' | 'json') => {
    if (!activeBundle) return;
    setErrorMsg(null);
    setBusyMode('export');
    try {
      const transient = bundleToTransientStoredTemplate(activeBundle, buildAiMetadata());
      const exported = await exportCustomTemplatePackage(transient, {
        format,
        includeProjectAssets: false,
      });
      downloadBlob(exported.blob, exported.fileName);
      showSuccess(`Exported "${exported.fileName}" (portable MSTP v1.0.0 package).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to export template package.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleCopyExternalPrompt = async () => {
    const prompt = buildExternalAiPrompt(currentSettings);
    try {
      await navigator.clipboard.writeText(prompt);
      showSuccess('Copied complete External AI Prompt (synchronized with live Mockup Studio specs).');
    } catch {
      const blob = new Blob([prompt], { type: 'text/markdown;charset=utf-8' });
      downloadBlob(blob, 'mockup-studio-external-ai-prompt.md');
      showSuccess('Downloaded External AI Prompt as Markdown.');
    }
  };

  const handleExportTypeBSpec = () => {
    const md = buildAdvancedTypeBTechnicalSpec(
      {
        ...currentSettings,
        description: currentSettings.description || 'Custom Advanced Remotion Template',
      },
      capabilityGapReport
    );
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    downloadBlob(blob, 'advanced-remotion-type-b-spec.md');
    showSuccess('Exported Developer-Assisted Type B Remotion Specification (.md).');
  };

  const handleSeekScene = (sceneIdx: number, sceneId: string) => {
    setSelectedSceneId(sceneId);
    const item = previewRuntimeModel?.timeline.items[sceneIdx];
    if (item && playerRef.current) {
      playerRef.current.seekTo(item.startFrame);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Native AI Template Generator"
      className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1440px] h-[92vh] rounded-2xl border border-zinc-800 bg-[#0A0A0E] text-zinc-100 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Studio Bar */}
        <header className="shrink-0 px-5 py-3.5 border-b border-zinc-800/90 bg-[#0F0F15] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg border border-blue-500/40 bg-blue-600/15 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-blue-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-zinc-100">
                  Native AI Template Generator
                </h2>
                <span className="px-2 py-0.5 rounded border border-zinc-700 bg-[#15151E] font-mono text-[10px] text-zinc-300">
                  MSTP v1.0.0 · {serverStatus?.availableMotionComponents ?? 18} Components ·{' '}
                  {serverStatus?.availableTransitions ?? 10} Transitions
                </span>
                {serverStatus && (
                  <span
                    className={`px-2 py-0.5 rounded border font-mono text-[10px] ${
                      serverStatus.configured
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                    }`}
                  >
                    {serverStatus.configured
                      ? `Gemini Ready (${serverStatus.model})`
                      : 'GEMINI_API_KEY Not Set'}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 truncate">
                Describe any video style — Mockup Studio generates, validates, previews, refines, and exports a reusable Remotion template.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyExternalPrompt()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 bg-[#161620] hover:bg-zinc-800 text-xs text-zinc-200 font-medium cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              Copy External AI Prompt
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Template Generator"
              className="p-2 rounded-lg border border-zinc-800 bg-[#161620] text-zinc-400 hover:text-white hover:border-zinc-700 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Status / Error Notifications */}
        {statusBanner && (
          <div
            role="status"
            className="shrink-0 px-5 py-2 border-b border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-200 flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2">
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              {statusBanner}
            </span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              aria-label="Dismiss status message"
              className="text-emerald-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="shrink-0 px-5 py-2.5 border-b border-red-500/35 bg-red-500/10 text-xs text-red-200 space-y-1"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMsg}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setErrorDetails([]);
                }}
                aria-label="Dismiss error message"
                className="text-red-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            {errorDetails.length > 0 && (
              <ul className="pl-6 list-disc text-[11px] text-red-300/90 space-y-0.5">
                {errorDetails.slice(0, 4).map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Split-Pane Studio Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* LEFT PANE: Creative Brief & Controls */}
          <section
            aria-label="AI Template Creative Brief"
            className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-zinc-800/90 overflow-y-auto p-5 space-y-4 bg-[#0C0C11]"
          >
            {/* Quick Starter Directions */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Creative Direction Starters
              </span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter.label}
                    type="button"
                    onClick={() => {
                      setTemplateName(starter.templateName);
                      setDescription(starter.description);
                      setCreativeIntensity(starter.intensity);
                      setAnimationComplexity(starter.complexity);
                      setPreferredVisualStyle(starter.visualStyle);
                      setDurationSec(starter.durationSec);
                      setErrorMsg(null);
                    }}
                    className="px-2.5 py-1 rounded-md border border-zinc-800 bg-[#15151E] hover:border-blue-500/50 hover:text-white text-[11px] text-zinc-300 transition-colors cursor-pointer"
                  >
                    {starter.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Template Name (Optional) */}
            <div className="space-y-1">
              <label
                htmlFor="ai-template-name"
                className="block text-xs font-medium text-zinc-300"
              >
                Template Name <span className="text-zinc-500 font-normal">(optional)</span>
              </label>
              <input
                id="ai-template-name"
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="Leave blank to let AI name it (e.g. Brutalist Editorial Reel)"
                maxLength={80}
                className="w-full rounded-lg border border-zinc-800 bg-[#14141C] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* Creative Description Prompt */}
            <div className="space-y-1">
              <label
                htmlFor="ai-template-description"
                className="block text-xs font-medium text-zinc-300"
              >
                Creative Description Prompt
              </label>
              <textarea
                id="ai-template-description"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the mood, pacing, typography style, visual composition, device staging, and transitions you want (works automatically with ANY website project)..."
                maxLength={4000}
                className="w-full rounded-lg border border-zinc-800 bg-[#14141C] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500 resize-y"
              />
              <div className="flex items-center justify-between text-[10px] text-zinc-500">
                <span>Never hardcodes project assets — binds dynamically to any captured website.</span>
                <span className="font-mono tabular-nums">{description.length}/4000</span>
              </div>
            </div>

            {/* Advanced Capability Gap Detector (Type B Developer-Assisted Spec) */}
            {capabilityGapReport.hasAdvancedGaps && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/8 p-3 space-y-2 text-xs">
                <div className="flex items-start gap-2">
                  <Code2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold text-amber-200">
                      Advanced Effect Beyond Declarative Engine Detected
                    </div>
                    <p className="text-[11px] text-amber-100/85 leading-relaxed">
                      {capabilityGapReport.summary}
                    </p>
                    <ul className="list-disc pl-4 text-[11px] text-amber-200/90 space-y-0.5">
                      {capabilityGapReport.gaps.map((gap) => (
                        <li key={gap.id}>
                          <strong>{gap.label}</strong> ({gap.matchedKeyword}): {gap.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleExportTypeBSpec}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-100 text-[11px] font-medium cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Export Type B Developer Spec (.md)
                  </button>
                  <span className="text-[10px] text-amber-300/80">
                    Or click Generate Template for the closest sandboxed Type A version now.
                  </span>
                </div>
              </div>
            )}

            {/* Core Parameters Grid */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="ai-creative-intensity"
                  className="block text-[11px] font-medium text-zinc-300"
                >
                  Creative Intensity
                </label>
                <select
                  id="ai-creative-intensity"
                  value={creativeIntensity}
                  onChange={(e) =>
                    setCreativeIntensity(e.target.value as AiTemplateCreativeIntensity)
                  }
                  className="w-full rounded-lg border border-zinc-800 bg-[#14141C] px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="minimal">Minimal</option>
                  <option value="premium">Premium</option>
                  <option value="extra-creative">Extra Creative</option>
                  <option value="experimental">Experimental</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ai-animation-complexity"
                  className="block text-[11px] font-medium text-zinc-300"
                >
                  Animation Complexity
                </label>
                <select
                  id="ai-animation-complexity"
                  value={animationComplexity}
                  onChange={(e) => setAnimationComplexity(e.target.value as AiTemplateComplexity)}
                  className="w-full rounded-lg border border-zinc-800 bg-[#14141C] px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="clean">Clean (4–5 scenes)</option>
                  <option value="layered">Layered (5–7 scenes)</option>
                  <option value="cinematic">Cinematic (6–9 scenes)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ai-duration-sec"
                  className="block text-[11px] font-medium text-zinc-300"
                >
                  Video Duration (sec)
                </label>
                <input
                  id="ai-duration-sec"
                  type="number"
                  min={8}
                  max={120}
                  step={1}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value) || 30)}
                  className="w-full rounded-lg border border-zinc-800 bg-[#14141C] px-2.5 py-2 text-xs text-zinc-100 font-mono focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ai-aspect-ratio"
                  className="block text-[11px] font-medium text-zinc-300"
                >
                  Aspect Ratio
                </label>
                <select
                  id="ai-aspect-ratio"
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as TemplateAspectRatio)}
                  className="w-full rounded-lg border border-zinc-800 bg-[#14141C] px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="16:9">16:9 Landscape</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="9:16">9:16 Vertical</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ai-language"
                  className="block text-[11px] font-medium text-zinc-300"
                >
                  Presentation Language
                </label>
                <select
                  id="ai-language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as 'en' | 'fr' | 'ar')}
                  className="w-full rounded-lg border border-zinc-800 bg-[#14141C] px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="en">English (EN)</option>
                  <option value="fr">Français (FR)</option>
                  <option value="ar">العربية (AR)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ai-reference-template"
                  className="block text-[11px] font-medium text-zinc-300"
                >
                  Reference Template <span className="text-zinc-500">(optional)</span>
                </label>
                <select
                  id="ai-reference-template"
                  value={referenceTemplateId}
                  onChange={(e) => setReferenceTemplateId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-[#14141C] px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="">None (100% Original)</option>
                  {referenceTemplateOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Preferred Visual Style */}
            <div className="space-y-1">
              <label
                htmlFor="ai-visual-style"
                className="block text-[11px] font-medium text-zinc-300"
              >
                Preferred Visual Style <span className="text-zinc-500">(optional)</span>
              </label>
              <input
                id="ai-visual-style"
                type="text"
                value={preferredVisualStyle}
                onChange={(e) => setPreferredVisualStyle(e.target.value)}
                placeholder="e.g. Matte obsidian & warm copper, Editorial serif on cream paper, Neon CAD blueprint"
                maxLength={240}
                className="w-full rounded-lg border border-zinc-800 bg-[#14141C] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* Optional Reference Images (up to 3) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-zinc-300">
                  Reference Moodboard Images{' '}
                  <span className="text-zinc-500 font-normal">({referenceImages.length}/3 optional)</span>
                </span>
                {referenceImages.length < 3 && (
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-700 bg-[#161622] hover:bg-zinc-800 text-[11px] text-zinc-200 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                    Add Image
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        void handleUploadReferenceImages(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
              {referenceImages.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {referenceImages.map((img) => (
                    <div
                      key={img.id}
                      className="relative rounded-lg border border-zinc-800 overflow-hidden bg-black aspect-video"
                    >
                      <img
                        src={img.dataUrl}
                        alt={img.name}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setReferenceImages((prev) => prev.filter((item) => item.id !== img.id))
                        }
                        aria-label={`Remove reference image ${img.name}`}
                        className="absolute top-1 right-1 p-1 rounded bg-black/80 text-zinc-200 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Primary Generation Actions */}
            <div className="pt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyMode !== null}
                onClick={() => void handleGenerate()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-55"
              >
                {busyMode === 'generate' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Generating &amp; Validating…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    Generate Template
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={busyMode !== null}
                onClick={() => void handleGenerateVariations()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-zinc-700 bg-[#171723] hover:bg-zinc-800 text-zinc-100 text-xs font-medium transition-colors cursor-pointer disabled:opacity-55"
              >
                {busyMode === 'variations' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Generating 3 Concepts…
                  </>
                ) : (
                  <>
                    <Layers className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                    Generate Creative Variations
                  </>
                )}
              </button>
            </div>
          </section>

          {/* RIGHT PANE: Live Remotion Preview, Scene Inspector, AI Refinement & Save/Export */}
          <section
            aria-label="Live AI Template Preview and Refinement"
            className="lg:col-span-7 overflow-y-auto p-5 space-y-4 bg-[#09090D]"
          >
            {!activeBundle || !previewRuntimeModel ? (
              <div className="h-full min-h-[420px] flex flex-col items-center justify-center text-center px-6 py-12 space-y-4 rounded-2xl border border-dashed border-zinc-800 bg-[#0D0D13]">
                <div className="w-14 h-14 rounded-2xl border border-blue-500/30 bg-blue-600/10 flex items-center justify-center">
                  <Wand2 className="w-7 h-7 text-blue-400" aria-hidden="true" />
                </div>
                <div className="space-y-1.5 max-w-md">
                  <h3 className="text-base font-semibold text-zinc-100">
                    Describe Any Motion Direction on the Left
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Mockup Studio automatically injects its live 18-component Remotion library, 10 transitions, camera rigs, and universal asset bindings into Gemini, validates the resulting MSTP package (auto-repairing up to 3 attempts), and renders a live interactive preview right here.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 text-[11px] font-mono text-zinc-400">
                  <span className="px-2.5 py-1 rounded border border-zinc-800 bg-[#13131B]">
                    Deterministic Remotion Player
                  </span>
                  <span className="px-2.5 py-1 rounded border border-zinc-800 bg-[#13131B]">
                    WebCodecs 1080p–4K Export Ready
                  </span>
                  <span className="px-2.5 py-1 rounded border border-zinc-800 bg-[#13131B]">
                    Zero Hardcoded Project Assets
                  </span>
                </div>
              </div>
            ) : (
              <>
                {/* Variation Tabs when multiple concepts were generated */}
                {variations.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-zinc-400 font-medium">
                      Creative Concepts:
                    </span>
                    {variations.map((v, idx) => (
                      <button
                        key={`${v.manifest.templateId}-${idx}`}
                        type="button"
                        onClick={() => setActiveVariationIdx(idx)}
                        className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          idx === activeVariationIdx
                            ? 'bg-blue-600 text-white'
                            : 'border border-zinc-800 bg-[#14141C] text-zinc-300 hover:text-white'
                        }`}
                      >
                        Concept {idx + 1}: {v.manifest.name}
                      </button>
                    ))}
                  </div>
                )}

                {/* Preview Header + Project Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold text-zinc-100 truncate">
                        {activeBundle.manifest.name}
                      </h3>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 font-mono text-[10px] text-emerald-300">
                        Validated · MSTP v1.0.0
                      </span>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {activeBundle.storyboard.scenes.length} scenes ·{' '}
                        {activeBundle.manifest.defaultDurationSec}s ·{' '}
                        {previewRuntimeModel.previewAspect}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5">
                      {activeBundle.creativeSummary}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label
                      htmlFor="ai-preview-project-select"
                      className="text-[11px] text-zinc-400"
                    >
                      Preview Project:
                    </label>
                    <select
                      id="ai-preview-project-select"
                      value={previewProjectId}
                      onChange={(e) => setPreviewProjectId(e.target.value)}
                      className="rounded-lg border border-zinc-800 bg-[#14141C] px-2.5 py-1 text-xs text-zinc-100 max-w-[200px] focus:outline-none focus:border-blue-500"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name || p.websiteUrl || 'Untitled Project'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Transparent Demo Asset Banner (ONLY shown when previewed project has zero real screenshots) */}
                {previewProjectOverlay.usingDemoAssets && (
                  <div className="px-3 py-2 rounded-lg border border-blue-500/30 bg-blue-500/10 text-[11px] text-blue-200 flex items-center gap-2">
                    <Play className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
                    <span>{previewProjectOverlay.reason}</span>
                  </div>
                )}

                {/* Live Remotion Player Stage */}
                <div className="rounded-xl border border-zinc-800 bg-black overflow-hidden flex items-center justify-center">
                  <div
                    className="w-full"
                    style={{
                      maxWidth:
                        previewRuntimeModel.previewAspect === '9:16'
                          ? '310px'
                          : previewRuntimeModel.previewAspect === '1:1'
                            ? '440px'
                            : '100%',
                      aspectRatio:
                        previewRuntimeModel.previewAspect === '9:16'
                          ? '9 / 16'
                          : previewRuntimeModel.previewAspect === '1:1'
                            ? '1 / 1'
                            : '16 / 9',
                    }}
                  >
                    <AppErrorBoundary compact scopeLabel={activeBundle.manifest.name}>
                      <Player
                        ref={playerRef}
                        component={WebsitePresentationComposition}
                        inputProps={previewRuntimeModel.inputProps}
                        durationInFrames={previewRuntimeModel.timeline.totalFrames}
                        fps={previewRuntimeModel.fps}
                        compositionWidth={previewRuntimeModel.dims.width}
                        compositionHeight={previewRuntimeModel.dims.height}
                        style={PLAYER_STYLE}
                        autoPlay
                        loop
                        controls
                        acknowledgeRemotionLicense
                      />
                    </AppErrorBoundary>
                  </div>
                </div>

                {/* Storyboard Scene Strip with Seek & Single-Scene Regenerate */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                      Generated Storyboard ({activeBundle.storyboard.scenes.length} Scenes) — Click a scene to jump preview
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500">
                      Theme: {activeBundle.templateConfig.theme.frameStyle} ·{' '}
                      {activeBundle.animationConfig.defaultMotionSpeed} ·{' '}
                      {activeBundle.animationConfig.defaultTypographyStyle}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeBundle.storyboard.scenes.map((scene, idx) => {
                      const isSelected = scene.id === selectedSceneId;
                      return (
                        <div
                          key={scene.id}
                          className={`rounded-lg border p-2.5 flex items-start justify-between gap-2 transition-colors ${
                            isSelected
                              ? 'border-blue-500/70 bg-blue-600/10'
                              : 'border-zinc-800/90 bg-[#121218] hover:border-zinc-700'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSeekScene(idx, scene.id)}
                            className="text-left min-w-0 flex-1 cursor-pointer space-y-0.5"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[10px] text-blue-400">
                                #{scene.sceneNumber}
                              </span>
                              <span className="text-xs font-medium text-zinc-100 truncate">
                                {scene.name}
                              </span>
                              <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                                {scene.durationSec}s
                              </span>
                            </div>
                            <div className="text-[10px] font-mono text-zinc-400 truncate">
                              {scene.component} · {scene.transition} · {scene.cameraMovement}
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={busyMode !== null}
                            onClick={() => void handleRegenerateScene(scene.id)}
                            title={`Regenerate Scene ${scene.sceneNumber}`}
                            aria-label={`Regenerate scene ${scene.sceneNumber} ${scene.name}`}
                            className="p-1.5 rounded-md border border-zinc-800 bg-[#181822] hover:border-zinc-700 text-zinc-400 hover:text-white shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${busyMode === 'scene' && isSelected ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* AI Creative Refinement Bar + Undo History */}
                <div className="rounded-xl border border-zinc-800 bg-[#111118] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wand2 className="w-4 h-4 text-blue-400" aria-hidden="true" />
                      <span className="text-xs font-semibold text-zinc-100">
                        Refine with AI
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        ({refinementHistory.length} refinement{refinementHistory.length === 1 ? '' : 's'})
                      </span>
                    </div>
                    {undoStack.length > 0 && (
                      <button
                        type="button"
                        onClick={handleUndoRefinement}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-700 bg-[#181824] hover:bg-zinc-800 text-[11px] text-zinc-200 cursor-pointer"
                      >
                        <Undo2 className="w-3 h-3" aria-hidden="true" />
                        Undo AI Change ({undoStack.length})
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {REFINEMENT_SUGGESTIONS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        disabled={busyMode !== null}
                        onClick={() => void handleRefineWithAi(s.scope, s.instruction)}
                        className="px-2 py-1 rounded border border-zinc-800 bg-[#171722] hover:border-blue-500/50 text-[11px] text-zinc-300 hover:text-white cursor-pointer disabled:opacity-50"
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      aria-label="Refinement scope"
                      value={refinementScope}
                      onChange={(e) =>
                        setRefinementScope(e.target.value as AiTemplateRefinementScope)
                      }
                      className="sm:w-44 rounded-lg border border-zinc-800 bg-[#161620] px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
                    >
                      {REFINEMENT_SCOPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={refinementInstruction}
                      onChange={(e) => setRefinementInstruction(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleRefineWithAi();
                        }
                      }}
                      placeholder="e.g. Make scene 2 slower, add Swiss editorial rules, and switch accent to burnt orange..."
                      aria-label="AI refinement instruction"
                      className="flex-1 rounded-lg border border-zinc-800 bg-[#161620] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      disabled={busyMode !== null}
                      onClick={() => void handleRefineWithAi()}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-55 shrink-0"
                    >
                      {busyMode === 'refine' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      Refine with AI
                    </button>
                  </div>
                </div>

                {/* Save / Apply / Export Action Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/90">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyMode !== null}
                      onClick={() => void handleExportBundle('zip')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-[#161620] hover:bg-zinc-800 text-xs text-zinc-200 font-medium cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      Export Template (.zip)
                    </button>
                    <button
                      type="button"
                      disabled={busyMode !== null}
                      onClick={() => void handleExportBundle('json')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#14141C] hover:border-zinc-700 text-xs text-zinc-300 font-medium cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Export (.json)
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyMode !== null}
                      onClick={() => void handleSaveTemplate(false)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-blue-500/40 bg-blue-600/15 hover:bg-blue-600/25 text-blue-100 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      Save to My Templates
                    </button>
                    <button
                      type="button"
                      disabled={busyMode !== null}
                      onClick={() => void handleSaveTemplate(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Save &amp; Apply to Project
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
