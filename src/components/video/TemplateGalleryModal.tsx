import { memo, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { lazyWithRetry } from '../../lib/lazyWithRetry';
import { Player, Thumbnail } from '@remotion/player';
import {
  Check,
  Cloud,
  CloudDownload,
  Code2,
  Copy,
  Download,
  Edit3,
  Eye,
  FolderPlus,
  History,
  LayoutGrid,
  Package,
  Pencil,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { MockupProject } from '../../types/mockup';
import type {
  TemplateCategoryId,
  VideoProjectState,
  VideoStylePresetId,
} from '../../types/video';
import type {
  ActiveCustomTemplateRuntimePayload,
  StoredCustomTemplate,
} from '../../types/customTemplate';
import {
  ALL_TEMPLATE_PROFILES,
  type RemotionPresetVisualProfile,
} from '../../remotion/presets';
import { WebsitePresentationComposition } from '../../remotion/WebsitePresentationComposition';
import {
  buildRemotionInputProps,
  calculateRemotionTimeline,
} from '../../remotion/types';
import { buildStoryboardForStyle } from '../../lib/videoStoryboard';
import {
  deleteCustomTemplate,
  duplicateCustomTemplate,
  listCustomTemplates,
  renameCustomTemplate,
  toggleFavoriteCustomTemplate,
} from '../../lib/customTemplateStorage';
import { generateAiTemplateCreatorKitZip } from '../../lib/aiTemplateCreatorKit';
import { buildExternalAiPrompt } from '../../lib/aiTemplateSpecification';
import {
  exportBuiltInTemplateAsMstp,
  exportCustomTemplatePackage,
} from '../../lib/templateExporter';
import {
  buildActiveCustomTemplateRuntimePayload,
  buildScenesForCustomTemplate,
} from '../../lib/customTemplateRuntime';
import { buildUniversalTemplateAssetBindings } from '../../lib/templateAssetBindings';
import { ensureApprovedAdvancedTemplateLoaded } from '../../remotion/customRegistry';
import { AppErrorBoundary } from '../AppErrorBoundary';

const TemplateImportWizardModal = lazyWithRetry(() =>
  import('./TemplateImportWizardModal').then((m) => ({ default: m.TemplateImportWizardModal }))
);
const CustomTemplateEditorModal = lazyWithRetry(() =>
  import('./CustomTemplateEditorModal').then((m) => ({ default: m.CustomTemplateEditorModal }))
);
const AiTemplateGeneratorModal = lazyWithRetry(() =>
  import('./AiTemplateGeneratorModal').then((m) => ({ default: m.AiTemplateGeneratorModal }))
);

const FAVORITES_STORAGE_KEY = 'mockup-studio-favorite-templates';
const THUMB_STYLE = { width: '100%', height: '100%', display: 'block' } as const;

const CATEGORY_TABS: Array<{ id: TemplateCategoryId; label: string }> = [
  { id: 'all', label: 'All (21)' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'creative-agency', label: 'Creative Agency' },
  { id: 'technology', label: 'Technology' },
  { id: 'luxury', label: 'Luxury' },
  { id: 'corporate', label: 'Corporate' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'responsive-design', label: 'Responsive' },
];

function downloadBlobFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

interface TemplateGalleryModalProps {
  isOpen: boolean;
  project: MockupProject;
  projects?: MockupProject[];
  videoState: VideoProjectState;
  activeStyleId: VideoStylePresetId;
  activeCustomTemplateId?: string | null;
  safeMode?: boolean;
  driveConnected?: boolean;
  onSelectTemplate: (styleId: VideoStylePresetId, suggestedDurationSec?: number) => void;
  onCustomizeTemplate?: (styleId: VideoStylePresetId, suggestedDurationSec?: number) => void;
  onSelectCustomTemplate?: (template: StoredCustomTemplate) => void;
  onCustomTemplatesChanged?: (templates: StoredCustomTemplate[]) => void;
  onClose: () => void;
}

interface TemplateCardProps {
  profile: RemotionPresetVisualProfile;
  project: MockupProject;
  videoState: VideoProjectState;
  isSelected: boolean;
  isFavorite: boolean;
  safeMode?: boolean;
  onToggleFavorite: (id: VideoStylePresetId) => void;
  onPreview: (profile: RemotionPresetVisualProfile) => void;
  onSelect: (profile: RemotionPresetVisualProfile) => void;
  onCustomize?: (profile: RemotionPresetVisualProfile) => void;
  onExportBuiltIn: (profile: RemotionPresetVisualProfile) => void;
}

const TemplatePreviewCard = memo(function TemplatePreviewCard({
  profile,
  project,
  videoState,
  isSelected,
  isFavorite,
  safeMode = false,
  onToggleFavorite,
  onPreview,
  onSelect,
  onCustomize,
  onExportBuiltIn,
}: TemplateCardProps) {
  const previewModel = useMemo(() => {
    if (safeMode) return null;
    const scenes = buildStoryboardForStyle(
      profile.id,
      videoState.analysis,
      profile.suggestedDurationSec,
      project.name,
      project.websiteUrl,
      {
        animationIntensity: videoState.animationIntensity,
        cameraPreference: videoState.cameraPreference,
      }
    );
    const previewState: VideoProjectState = {
      ...videoState,
      stylePreset: profile.id,
      scenes,
      targetDurationSec: profile.suggestedDurationSec,
    };
    const props = buildRemotionInputProps(project, previewState);
    const tl = calculateRemotionTimeline(scenes, 30, profile.id);
    const firstSceneFrames = tl.items[0]?.durationInFrames || 90;
    const frame =
      profile.id === 'cinematic-responsive-morph-pro'
        ? Math.min(tl.totalFrames - 1, Math.round(2.4 * 30))
        : Math.max(18, Math.min(tl.totalFrames - 1, Math.round(firstSceneFrames * 0.56)));
    return {
      inputProps: props,
      totalFrames: tl.totalFrames,
      previewFrame: frame,
    };
  }, [safeMode, profile.id, profile.suggestedDurationSec, project, videoState]);

  return (
    <article
      className={`group flex flex-col rounded-xl border bg-[#111115] overflow-hidden transition-colors ${
        isSelected
          ? 'border-blue-500 ring-1 ring-blue-500/40'
          : 'border-zinc-800/90 hover:border-zinc-700'
      }`}
    >
      <div className="relative aspect-video w-full bg-black overflow-hidden border-b border-zinc-800/80">
        {safeMode || !previewModel ? (
          <div
            className="w-full h-full flex flex-col items-center justify-center p-4 text-center gap-1.5"
            style={{
              background: `linear-gradient(135deg, ${profile.bgBase}, ${profile.bgSecondary})`,
            }}
          >
            <span
              className={`text-[10px] font-mono uppercase tracking-wider ${
                profile.isLightTheme ? 'text-zinc-600' : 'text-zinc-400'
              }`}
            >
              Safe Mode · Static Preview
            </span>
            <span
              className={`text-xs font-semibold ${
                profile.isLightTheme ? 'text-zinc-900' : 'text-zinc-100'
              }`}
            >
              {profile.displayName}
            </span>
            <span
              className={`text-[10px] ${
                profile.isLightTheme ? 'text-zinc-600' : 'text-zinc-400'
              }`}
            >
              {profile.animationStyle}
            </span>
          </div>
        ) : (
          <AppErrorBoundary compact scopeLabel={profile.displayName}>
            <Thumbnail
              component={WebsitePresentationComposition}
              compositionWidth={960}
              compositionHeight={540}
              frameToDisplay={previewModel.previewFrame}
              durationInFrames={previewModel.totalFrames}
              fps={30}
              inputProps={previewModel.inputProps}
              style={THUMB_STYLE}
              acknowledgeRemotionLicense
            />
          </AppErrorBoundary>
        )}

        <span className="absolute top-2.5 left-2.5 px-1.5 py-0.5 rounded bg-black/70 border border-white/15 font-mono text-[9px] uppercase tracking-wider text-zinc-300">
          Built-In
        </span>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(profile.id);
          }}
          aria-label={isFavorite ? `Remove ${profile.displayName} from favorites` : `Favorite ${profile.displayName}`}
          className={`absolute top-2.5 right-2.5 p-1.5 rounded-lg border backdrop-blur-sm transition-colors cursor-pointer ${
            isFavorite
              ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
              : 'border-white/15 bg-black/55 text-zinc-300 hover:text-white hover:bg-black/75'
          }`}
        >
          <Star
            className="w-3.5 h-3.5"
            fill={isFavorite ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>

        <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => onPreview(profile)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900/90 border border-white/20 text-white text-xs font-medium hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            Live Preview
          </button>
        </div>
      </div>

      <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-zinc-100 leading-snug">
              {profile.displayName}
            </h3>
            <span className="font-mono text-[10px] text-zinc-400 tabular-nums shrink-0 pt-0.5">
              {profile.suggestedDurationSec}s
            </span>
          </div>

          <p className="text-[11px] text-zinc-400 leading-relaxed line-clamp-2">
            {profile.shortDescription}
          </p>

          <div className="pt-1 space-y-0.5 text-[10px] text-zinc-500">
            <div className="truncate text-zinc-400">{profile.animationStyle}</div>
            <div className="truncate font-mono">
              {profile.recommendedIndustry} · {profile.compatibleAspectRatios.join(' / ')}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 pt-2 border-t border-zinc-800/80">
          <button
            type="button"
            onClick={() => onPreview(profile)}
            title="Live Preview"
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-zinc-800 bg-[#17171C] hover:border-zinc-700 text-zinc-300 hover:text-white text-[11px] font-medium transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            Preview
          </button>
          {onCustomize && (
            <button
              type="button"
              onClick={() => onCustomize(profile)}
              title="Customize Template"
              aria-label={`Customize ${profile.displayName}`}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-zinc-800 bg-[#17171C] hover:border-zinc-700 text-zinc-300 hover:text-white text-[11px] font-medium transition-colors cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onExportBuiltIn(profile)}
            title="Export Template Package (.mstp.zip)"
            aria-label={`Export ${profile.displayName} as MSTP package`}
            className="inline-flex items-center justify-center p-1.5 rounded-lg border border-zinc-800 bg-[#17171C] hover:border-zinc-700 text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onSelect(profile)}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              isSelected
                ? 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300'
                : 'bg-blue-600 hover:bg-blue-500 text-white'
            }`}
          >
            {isSelected ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Active
              </>
            ) : (
              'Select'
            )}
          </button>
        </div>
      </div>
    </article>
  );
});

export function TemplateGalleryModal({
  isOpen,
  project,
  projects,
  videoState,
  activeStyleId,
  activeCustomTemplateId = null,
  safeMode = false,
  driveConnected = false,
  onSelectTemplate,
  onCustomizeTemplate,
  onSelectCustomTemplate,
  onCustomTemplatesChanged,
  onClose,
}: TemplateGalleryModalProps) {
  const [librarySection, setLibrarySection] = useState<'built-in' | 'custom'>(
    activeCustomTemplateId ? 'custom' : 'built-in'
  );
  const [activeCategory, setActiveCategory] = useState<TemplateCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [favorites, setFavorites] = useState<VideoStylePresetId[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as VideoStylePresetId[];
      }
    } catch {
      // Ignore storage error
    }
    return ['cinematic-responsive-morph-pro', 'complete-creative-portfolio', 'minimal-editorial', 'exploded-ui'];
  });
  const [previewProfile, setPreviewProfile] = useState<RemotionPresetVisualProfile | null>(null);

  // Custom Template Library state (lazy-loaded on modal open)
  const [customTemplates, setCustomTemplates] = useState<StoredCustomTemplate[]>([]);
  const [isLoadingCustom, setIsLoadingCustom] = useState(false);
  const [isImportWizardOpen, setIsImportWizardOpen] = useState(false);
  const [aiGeneratorState, setAiGeneratorState] = useState<{
    open: boolean;
    initialTemplate: StoredCustomTemplate | null;
  }>({ open: false, initialTemplate: null });
  const [updatingTemplateId, setUpdatingTemplateId] = useState<string | null>(null);
  const [editorState, setEditorState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    initialTab: 'customize' | 'storyboard' | 'history' | 'export' | 'source';
    template: StoredCustomTemplate | null;
  }>({ open: false, mode: 'create', initialTab: 'storyboard', template: null });
  const [previewCustom, setPreviewCustom] = useState<{
    template: StoredCustomTemplate;
    runtime: ActiveCustomTemplateRuntimePayload;
  } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [isDriveSyncing, setIsDriveSyncing] = useState(false);

  const showToast = useCallback((msg: string) => {
    setActionToast(msg);
    setTimeout(() => {
      setActionToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  const refreshCustomTemplates = useCallback(async () => {
    setIsLoadingCustom(true);
    try {
      const list = await listCustomTemplates();
      setCustomTemplates(list);
      onCustomTemplatesChanged?.(list);
    } finally {
      setIsLoadingCustom(false);
    }
  }, [onCustomTemplatesChanged]);

  useEffect(() => {
    if (!isOpen) return;
    void refreshCustomTemplates();
  }, [isOpen, refreshCustomTemplates]);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore storage quota errors
    }
  }, [favorites]);

  const toggleFavorite = useCallback((id: VideoStylePresetId) => {
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const handleSelectCard = useCallback(
    (selected: RemotionPresetVisualProfile) => {
      onSelectTemplate(selected.id, selected.suggestedDurationSec);
      onClose();
    },
    [onSelectTemplate, onClose]
  );

  const handleCustomizeCard = useCallback(
    (selected: RemotionPresetVisualProfile) => {
      if (!onCustomizeTemplate) return;
      onCustomizeTemplate(selected.id, selected.suggestedDurationSec);
      onClose();
    },
    [onCustomizeTemplate, onClose]
  );

  const handleExportBuiltInCard = useCallback(
    async (selected: RemotionPresetVisualProfile) => {
      try {
        const exported = await exportBuiltInTemplateAsMstp(selected.id, {
          format: 'zip',
          includeProjectAssets: false,
          project,
          videoState,
        });
        downloadBlobFile(exported.blob, exported.fileName);
        showToast(`Exported reusable starter package "${exported.fileName}".`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to export template.');
      }
    },
    [project, videoState, showToast]
  );

  const handleDownloadCreatorKit = async () => {
    try {
      const kit = await generateAiTemplateCreatorKitZip();
      downloadBlobFile(kit.blob, kit.fileName);
      showToast(`Downloaded AI Template Creator Kit (${kit.fileList.length} files).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to generate AI Creator Kit.');
    }
  };

  const handleCopyAiPrompt = async () => {
    const prompt = buildExternalAiPrompt();
    try {
      await navigator.clipboard.writeText(prompt);
      showToast('Copied External AI Prompt (synchronized with live Mockup Studio specs for Claude, Codex, Gemini, Antigravity).');
    } catch {
      const blob = new Blob([prompt], { type: 'text/markdown;charset=utf-8' });
      downloadBlobFile(blob, 'mockup-studio-external-ai-prompt.md');
      showToast('Downloaded External AI Prompt (.md).');
    }
  };

  const handlePreviewCustomTemplate = async (template: StoredCustomTemplate) => {
    if (
      template.manifest.templateType === 'advanced-remotion' &&
      template.developerApproval?.approved
    ) {
      await ensureApprovedAdvancedTemplateLoaded(template.templateId);
    }
    const runtime = await buildActiveCustomTemplateRuntimePayload(template);
    setPreviewCustom({ template, runtime });
  };

  const handleBackupCustomTemplateToDrive = async (template: StoredCustomTemplate) => {
    setIsDriveSyncing(true);
    try {
      const { getCachedDriveAccessToken, ensureValidDriveAccessToken } = await import(
        '../../lib/firebaseClient'
      );
      const token =
        getCachedDriveAccessToken() ||
        (driveConnected ? await ensureValidDriveAccessToken(true).catch(() => null) : null);
      if (!token) {
        showToast('Connect Google Drive in Cloud Sync first to back up custom templates.');
        return;
      }
      const { backupCustomTemplateToDrive } = await import('../../lib/customTemplateCloudSync');
      await backupCustomTemplateToDrive(template, token);
      await refreshCustomTemplates();
      showToast(`Backed up "${template.manifest.name}" to Google Drive / Mockup Studio / Custom Templates.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Drive backup failed.');
    } finally {
      setIsDriveSyncing(false);
    }
  };

  const handleRestoreTemplatesFromDrive = async () => {
    setIsDriveSyncing(true);
    try {
      const { getCachedDriveAccessToken, ensureValidDriveAccessToken } = await import(
        '../../lib/firebaseClient'
      );
      const token =
        getCachedDriveAccessToken() ||
        (driveConnected ? await ensureValidDriveAccessToken(true).catch(() => null) : null);
      if (!token) {
        showToast('Connect Google Drive in Cloud Sync first to restore templates.');
        return;
      }
      const { listDriveCustomTemplateBackups, restoreCustomTemplateFromDrive } = await import(
        '../../lib/customTemplateCloudSync'
      );
      const files = await listDriveCustomTemplateBackups(token);
      if (files.length === 0) {
        showToast('No custom template backups found in Google Drive / Mockup Studio / Custom Templates.');
        return;
      }
      let restoredCount = 0;
      let reviewRequiredCount = 0;
      for (const file of files) {
        const res = await restoreCustomTemplateFromDrive(file, token);
        if (res.installed) restoredCount += 1;
        else if (res.requiresReview) reviewRequiredCount += 1;
      }
      await refreshCustomTemplates();
      showToast(
        `Restored ${restoredCount} template(s) from Drive${
          reviewRequiredCount > 0 ? ` (${reviewRequiredCount} Type B package(s) require manual review)` : ''
        }.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to restore templates from Drive.');
    } finally {
      setIsDriveSyncing(false);
    }
  };

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ALL_TEMPLATE_PROFILES.filter((profile) => {
      if (activeCategory === 'favorites' && !favorites.includes(profile.id)) {
        return false;
      }
      if (
        activeCategory !== 'all' &&
        activeCategory !== 'favorites' &&
        profile.category !== activeCategory
      ) {
        return false;
      }
      if (!q) return true;
      return (
        profile.displayName.toLowerCase().includes(q) ||
        profile.shortDescription.toLowerCase().includes(q) ||
        profile.recommendedIndustry.toLowerCase().includes(q) ||
        profile.animationStyle.toLowerCase().includes(q) ||
        profile.category.toLowerCase().includes(q)
      );
    });
  }, [activeCategory, searchQuery, favorites]);

  const filteredCustomTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customTemplates.filter((item) => {
      if (!q) return true;
      return (
        item.manifest.name.toLowerCase().includes(q) ||
        item.manifest.templateId.toLowerCase().includes(q) ||
        item.manifest.description.toLowerCase().includes(q) ||
        item.manifest.author.toLowerCase().includes(q) ||
        item.manifest.category.toLowerCase().includes(q)
      );
    });
  }, [customTemplates, searchQuery]);

  const livePreviewData = useMemo(() => {
    if (!previewProfile) return null;
    const scenes = buildStoryboardForStyle(
      previewProfile.id,
      videoState.analysis,
      previewProfile.suggestedDurationSec,
      project.name,
      project.websiteUrl,
      {
        animationIntensity: videoState.animationIntensity,
        cameraPreference: videoState.cameraPreference,
      }
    );
    const previewState: VideoProjectState = {
      ...videoState,
      stylePreset: previewProfile.id,
      scenes,
      targetDurationSec: previewProfile.suggestedDurationSec,
    };
    const inputProps = buildRemotionInputProps(project, previewState);
    const timeline = calculateRemotionTimeline(scenes, 30, previewProfile.id);
    return {
      inputProps,
      totalFrames: timeline.totalFrames,
      sceneCount: scenes.length,
    };
  }, [previewProfile, project, videoState]);

  const customLivePreviewData = useMemo(() => {
    if (!previewCustom) return null;
    const bindings = buildUniversalTemplateAssetBindings(project, videoState);
    const scenes = buildScenesForCustomTemplate(previewCustom.template, bindings);
    const previewState: VideoProjectState = {
      ...videoState,
      stylePreset:
        previewCustom.template.templateConfig.theme.baseStylePreset || 'complete-creative-portfolio',
      scenes,
      motionSpeed:
        previewCustom.template.customization?.motionSpeedOverride ||
        previewCustom.template.animationConfig.defaultMotionSpeed,
      animationIntensity:
        previewCustom.template.customization?.animationIntensityOverride ||
        previewCustom.template.animationConfig.defaultAnimationIntensity,
      typographyStyle:
        previewCustom.template.customization?.typographyStyleOverride ||
        previewCustom.template.animationConfig.defaultTypographyStyle,
    };
    const inputProps = buildRemotionInputProps(project, previewState, {
      customTemplate: previewCustom.runtime,
    });
    const timeline = calculateRemotionTimeline(scenes, 30, previewState.stylePreset);
    return {
      inputProps,
      totalFrames: timeline.totalFrames,
      sceneCount: scenes.length,
    };
  }, [previewCustom, project, videoState]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Creative Video Template Gallery"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1360px] h-[90vh] rounded-2xl border border-zinc-800 bg-[#0B0B0E] text-zinc-100 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-zinc-800/90 bg-[#0F0F13] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg border border-zinc-800 bg-[#15151B] flex items-center justify-center shrink-0">
              <LayoutGrid className="w-4 h-4 text-blue-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-zinc-100">
                Creative Video Templates &amp; Custom MSTP Manager
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                21 built-in Remotion systems + portable AI-built Custom Templates (Type A &amp; Type B)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Library Switcher: Built-In vs My Custom Templates */}
            <div className="inline-flex rounded-lg border border-zinc-800 bg-[#14141A] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setLibrarySection('built-in')}
                className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                  librarySection === 'built-in'
                    ? 'bg-blue-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Built-In Templates (21)
              </button>
              <button
                type="button"
                onClick={() => setLibrarySection('custom')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                  librarySection === 'custom'
                    ? 'bg-blue-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Package className="w-3.5 h-3.5" aria-hidden="true" />
                My Custom Templates ({customTemplates.length})
              </button>
            </div>

            <div className="relative w-48 sm:w-56">
              <Search
                className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search templates…"
                aria-label="Search templates"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-zinc-800 bg-[#15151B] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Template Gallery"
              className="p-2 rounded-lg border border-zinc-800 bg-[#15151B] text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Custom Template Actions & AI Creator Kit Bar */}
        <div className="shrink-0 px-5 py-2.5 border-b border-zinc-800/80 bg-[#0D0D12] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAiGeneratorState({ open: true, initialTemplate: null })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Generate with AI
            </button>
            <button
              type="button"
              onClick={() => {
                setUpdatingTemplateId(null);
                setIsImportWizardOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 bg-[#171720] hover:bg-zinc-800 text-zinc-100 font-medium cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
              Import Template
            </button>
            <button
              type="button"
              onClick={() =>
                setEditorState({
                  open: true,
                  mode: 'create',
                  initialTab: 'storyboard',
                  template: null,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 bg-[#171720] hover:bg-zinc-800 text-zinc-100 font-medium cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
              Create Manually
            </button>
            <button
              type="button"
              onClick={() => void handleCopyAiPrompt()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-[#15151C] hover:border-zinc-700 text-zinc-300 hover:text-white font-medium cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copy External AI Prompt
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadCreatorKit()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-[#15151C] hover:border-zinc-700 text-zinc-300 hover:text-white font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Download AI Template Creator Kit
            </button>
          </div>

          {driveConnected && librarySection === 'custom' && (
            <button
              type="button"
              disabled={isDriveSyncing}
              onClick={() => void handleRestoreTemplatesFromDrive()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 bg-[#171720] hover:bg-zinc-800 text-zinc-200 font-medium cursor-pointer disabled:opacity-50"
            >
              <CloudDownload className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
              {isDriveSyncing ? 'Syncing Drive…' : 'Restore from Drive'}
            </button>
          )}
        </div>

        {/* Inline Toast Banner */}
        {actionToast && (
          <div
            role="status"
            className="shrink-0 px-5 py-2 border-b border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-200 flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2">
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              {actionToast}
            </span>
            <button
              type="button"
              onClick={() => setActionToast(null)}
              aria-label="Dismiss notification"
              className="text-emerald-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Built-In Category Filter Tabs */}
        {librarySection === 'built-in' && (
          <div className="shrink-0 px-5 py-2.5 border-b border-zinc-800/80 bg-[#0D0D11] flex items-center gap-1.5 overflow-x-auto">
            {CATEGORY_TABS.map((tab) => {
              const active = activeCategory === tab.id;
              const countLabel = tab.id === 'favorites' ? ` (${favorites.length})` : '';
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveCategory(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
                  }`}
                >
                  {tab.label}
                  {countLabel}
                </button>
              );
            })}
          </div>
        )}

        {/* MAIN BODY */}
        <div className="flex-1 overflow-y-auto p-5">
          {librarySection === 'built-in' ? (
            filteredProfiles.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 text-zinc-400 text-sm">
                <p>No built-in templates match your current filter.</p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory('all');
                    setSearchQuery('');
                  }}
                  className="mt-3 px-3 py-1.5 rounded-lg border border-zinc-700 bg-[#15151B] text-xs text-zinc-200 hover:text-white cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredProfiles.map((profile) => (
                  <AppErrorBoundary key={profile.id} compact scopeLabel={profile.displayName}>
                    <TemplatePreviewCard
                      profile={profile}
                      project={project}
                      videoState={videoState}
                      isSelected={!activeCustomTemplateId && profile.id === activeStyleId}
                      isFavorite={favorites.includes(profile.id)}
                      safeMode={safeMode}
                      onToggleFavorite={toggleFavorite}
                      onPreview={setPreviewProfile}
                      onSelect={handleSelectCard}
                      onCustomize={onCustomizeTemplate ? handleCustomizeCard : undefined}
                      onExportBuiltIn={(p) => void handleExportBuiltInCard(p)}
                    />
                  </AppErrorBoundary>
                ))}
              </div>
            )
          ) : isLoadingCustom ? (
            <div className="h-full flex items-center justify-center text-xs text-zinc-400">
              Loading My Custom Templates…
            </div>
          ) : filteredCustomTemplates.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-4 max-w-lg mx-auto">
              <div className="w-14 h-14 rounded-2xl border border-zinc-800 bg-[#13131B] flex items-center justify-center">
                <Package className="w-7 h-7 text-blue-400" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-zinc-100">
                  {customTemplates.length === 0
                    ? 'Create Your First Custom Video Template'
                    : 'No Custom Templates Match Your Search'}
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Describe any creative video style and generate a reusable Remotion template natively with AI, import portable MSTP packages created with Claude/Codex/Gemini/Antigravity, or craft one manually.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setAiGeneratorState({ open: true, initialTemplate: null })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  Generate with AI
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUpdatingTemplateId(null);
                    setIsImportWizardOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-zinc-700 bg-[#171720] hover:bg-zinc-800 text-zinc-200 text-xs font-medium cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                  Import Template
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditorState({
                      open: true,
                      mode: 'create',
                      initialTab: 'storyboard',
                      template: null,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-zinc-700 bg-[#171720] hover:bg-zinc-800 text-zinc-200 text-xs font-medium cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  Create Manually
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredCustomTemplates.map((item) => {
                const isActive = activeCustomTemplateId === item.templateId;
                const isTypeB = item.manifest.templateType === 'advanced-remotion';
                const theme = item.templateConfig.theme;
                const accent = item.customization?.accentColorOverride || theme.accentColor;

                return (
                  <article
                    key={item.templateId}
                    className={`flex flex-col rounded-xl border bg-[#111116] overflow-hidden transition-colors ${
                      isActive
                        ? 'border-blue-500 ring-1 ring-blue-500/40'
                        : 'border-zinc-800/90 hover:border-zinc-700'
                    }`}
                  >
                    {/* Lightweight Visual Stage Header (lazy: zero Player mounted until Preview clicked) */}
                    <div
                      className="relative aspect-video w-full border-b border-zinc-800/80 overflow-hidden flex flex-col justify-between p-4"
                      style={{
                        background: item.previewImageDataUrl
                          ? undefined
                          : `linear-gradient(145deg, ${theme.bgBase}, ${theme.bgSecondary})`,
                      }}
                    >
                      {item.previewImageDataUrl && (
                        <img
                          src={item.previewImageDataUrl}
                          alt={`Preview of ${item.manifest.name}`}
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                      )}

                      <div className="relative z-10 flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-black/75 border border-white/15 font-mono text-[10px] text-blue-300">
                            {isTypeB ? 'Custom · Type B TSX' : 'Custom · Type A'}
                          </span>
                          {item.aiGeneration?.generatedByAi && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-600/30 border border-blue-400/40 font-mono text-[10px] text-blue-200">
                              <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                              AI Generated
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded bg-black/75 border border-white/15 font-mono text-[10px] text-zinc-300">
                            v{item.manifest.version}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await toggleFavoriteCustomTemplate(item.templateId);
                            await refreshCustomTemplates();
                          }}
                          aria-label={
                            item.isFavorite
                              ? `Remove ${item.manifest.name} from favorites`
                              : `Favorite ${item.manifest.name}`
                          }
                          className={`p-1.5 rounded-lg border backdrop-blur-sm cursor-pointer ${
                            item.isFavorite
                              ? 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                              : 'border-white/15 bg-black/60 text-zinc-300 hover:text-white'
                          }`}
                        >
                          <Star
                            className="w-3.5 h-3.5"
                            fill={item.isFavorite ? 'currentColor' : 'none'}
                            aria-hidden="true"
                          />
                        </button>
                      </div>

                      {!item.previewImageDataUrl && (
                        <div className="relative z-10 space-y-1">
                          <div
                            className="h-1 w-10 rounded-full"
                            style={{ backgroundColor: accent }}
                          />
                          <div
                            className="text-sm font-semibold truncate"
                            style={{ color: theme.textPrimary }}
                          >
                            {item.manifest.name}
                          </div>
                          <div
                            className="text-[11px] font-mono truncate"
                            style={{ color: theme.textMuted }}
                          >
                            {item.storyboard.scenes.length} scenes · {item.manifest.defaultDurationSec}s ·{' '}
                            {item.manifest.supportedAspectRatios.join(' / ')}
                          </div>
                        </div>
                      )}

                      <div className="relative z-10 flex items-center justify-between text-[10px] font-mono">
                        <span className="px-2 py-0.5 rounded bg-black/75 border border-white/10 text-emerald-300 inline-flex items-center gap-1">
                          {isTypeB ? (
                            item.compatibility.renderer.registeredInApp &&
                            item.developerApproval?.approved ? (
                              <>
                                <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                                Approved &amp; Registered
                              </>
                            ) : (
                              <>
                                <Code2 className="w-3 h-3 text-amber-300" aria-hidden="true" />
                                Safe Fallback Preview
                              </>
                            )
                          ) : (
                            <>
                              <Sparkles className="w-3 h-3" aria-hidden="true" />
                              Web Renderer Ready
                            </>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handlePreviewCustomTemplate(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-black/80 border border-white/20 text-white hover:bg-zinc-900 cursor-pointer"
                        >
                          <Play className="w-3 h-3" aria-hidden="true" />
                          Live Preview
                        </button>
                      </div>
                    </div>

                    {/* Card Details & Actions */}
                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        {renamingId === item.templateId ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={renameDraft}
                              aria-label="New template name"
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={async (e) => {
                                if (e.key === 'Enter') {
                                  await renameCustomTemplate(item.templateId, renameDraft);
                                  setRenamingId(null);
                                  await refreshCustomTemplates();
                                } else if (e.key === 'Escape') {
                                  setRenamingId(null);
                                }
                              }}
                              className="flex-1 rounded border border-blue-500 bg-[#181822] px-2 py-1 text-xs text-zinc-100"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await renameCustomTemplate(item.templateId, renameDraft);
                                setRenamingId(null);
                                await refreshCustomTemplates();
                              }}
                              className="px-2 py-1 rounded bg-blue-600 text-white text-[11px] font-medium cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-[13px] font-semibold text-zinc-100 leading-snug">
                              {item.manifest.name}
                            </h3>
                            <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                              {item.manifest.author}
                            </span>
                          </div>
                        )}
                        <p className="text-[11px] text-zinc-400 leading-relaxed line-clamp-2">
                          {item.manifest.description}
                        </p>
                        <div className="text-[10px] font-mono text-zinc-500 truncate">
                          ID: {item.templateId} · History: {item.versionHistory?.length || 0} ver
                          {item.cloudSync?.driveFileId ? ' · Drive Backed Up' : ''}
                        </div>
                      </div>

                      {/* Primary Action Row */}
                      <div className="space-y-2 pt-2 border-t border-zinc-800/80">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handlePreviewCustomTemplate(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-[#17171E] hover:border-zinc-700 text-zinc-300 hover:text-white text-[11px] font-medium cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEditorState({
                                open: true,
                                mode: 'edit',
                                initialTab: 'customize',
                                template: item,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-[#17171E] hover:border-zinc-700 text-zinc-300 hover:text-white text-[11px] font-medium cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectCustomTemplate?.(item);
                              onClose();
                            }}
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                              isActive
                                ? 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300'
                                : 'bg-blue-600 hover:bg-blue-500 text-white'
                            }`}
                          >
                            {isActive ? (
                              <>
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                Active
                              </>
                            ) : (
                              'Use Template'
                            )}
                          </button>
                        </div>

                        {/* Secondary Management Row */}
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                          <div className="flex items-center gap-1">
                            {!isTypeB && (
                              <button
                                type="button"
                                title="Refine with AI"
                                aria-label={`Refine ${item.manifest.name} with AI`}
                                onClick={() =>
                                  setAiGeneratorState({ open: true, initialTemplate: item })
                                }
                                className="p-1.5 rounded border border-blue-500/35 bg-blue-600/15 text-blue-300 hover:text-white hover:bg-blue-600/25 cursor-pointer"
                              >
                                <Wand2 className="w-3 h-3" aria-hidden="true" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Rename Template"
                              aria-label={`Rename ${item.manifest.name}`}
                              onClick={() => {
                                setRenamingId(item.templateId);
                                setRenameDraft(item.manifest.name);
                              }}
                              className="p-1.5 rounded border border-zinc-800 bg-[#15151C] text-zinc-400 hover:text-white cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              title="Duplicate Template"
                              aria-label={`Duplicate ${item.manifest.name}`}
                              onClick={async () => {
                                await duplicateCustomTemplate(item.templateId);
                                await refreshCustomTemplates();
                                showToast(`Duplicated "${item.manifest.name}".`);
                              }}
                              className="p-1.5 rounded border border-zinc-800 bg-[#15151C] text-zinc-400 hover:text-white cursor-pointer"
                            >
                              <Copy className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              title="Update Template (Import New Version)"
                              aria-label={`Update ${item.manifest.name}`}
                              onClick={() => {
                                setUpdatingTemplateId(item.templateId);
                                setIsImportWizardOpen(true);
                              }}
                              className="p-1.5 rounded border border-zinc-800 bg-[#15151C] text-zinc-400 hover:text-white cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              title="Version History"
                              aria-label={`Version history for ${item.manifest.name}`}
                              onClick={() =>
                                setEditorState({
                                  open: true,
                                  mode: 'edit',
                                  initialTab: 'history',
                                  template: item,
                                })
                              }
                              className="p-1.5 rounded border border-zinc-800 bg-[#15151C] text-zinc-400 hover:text-white cursor-pointer"
                            >
                              <History className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              title="Export Template Package"
                              aria-label={`Export ${item.manifest.name} package`}
                              onClick={async () => {
                                const res = await exportCustomTemplatePackage(item, {
                                  format: 'zip',
                                  includeProjectAssets: false,
                                  project,
                                  videoState,
                                });
                                downloadBlobFile(res.blob, res.fileName);
                                showToast(`Exported "${res.fileName}".`);
                              }}
                              className="p-1.5 rounded border border-zinc-800 bg-[#15151C] text-zinc-400 hover:text-white cursor-pointer"
                            >
                              <Download className="w-3 h-3" aria-hidden="true" />
                            </button>
                            {driveConnected && (
                              <button
                                type="button"
                                title="Back up to Google Drive"
                                aria-label={`Back up ${item.manifest.name} to Google Drive`}
                                disabled={isDriveSyncing}
                                onClick={() => void handleBackupCustomTemplateToDrive(item)}
                                className="p-1.5 rounded border border-zinc-800 bg-[#15151C] text-zinc-400 hover:text-blue-300 cursor-pointer disabled:opacity-40"
                              >
                                <Cloud className="w-3 h-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>

                          {confirmDeleteId === item.templateId ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteCustomTemplate(item.templateId);
                                  setConfirmDeleteId(null);
                                  await refreshCustomTemplates();
                                  showToast(`Deleted "${item.manifest.name}".`);
                                }}
                                className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-0.5 rounded border border-zinc-700 text-zinc-400 text-[10px] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              title="Delete Custom Template"
                              aria-label={`Delete ${item.manifest.name}`}
                              onClick={() => setConfirmDeleteId(item.templateId)}
                              className="p-1.5 rounded border border-zinc-800 bg-[#15151C] text-zinc-500 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Live Mini Remotion Player Modal for Built-In Template Preview */}
      {previewProfile && livePreviewData && (
        <div
          className="fixed inset-0 z-60 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setPreviewProfile(null)}
        >
          <div
            className="w-full max-w-4xl rounded-2xl border border-zinc-800 bg-[#0F0F13] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-zinc-100 truncate">
                  {previewProfile.displayName}
                </div>
                <div className="text-[11px] text-zinc-400 font-mono truncate">
                  {previewProfile.animationStyle} · {livePreviewData.sceneCount} scenes · {previewProfile.suggestedDurationSec}s
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onCustomizeTemplate && (
                  <button
                    type="button"
                    onClick={() => {
                      onCustomizeTemplate(previewProfile.id, previewProfile.suggestedDurationSec);
                      setPreviewProfile(null);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-700 bg-[#17171C] hover:bg-zinc-800 text-zinc-200 text-xs font-medium cursor-pointer"
                  >
                    <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                    Customize
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onSelectTemplate(previewProfile.id, previewProfile.suggestedDurationSec);
                    setPreviewProfile(null);
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Use This Template
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewProfile(null)}
                  aria-label="Close live preview"
                  className="p-1.5 rounded-lg border border-zinc-800 bg-[#17171C] text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="bg-black aspect-video w-full">
              <AppErrorBoundary
                scopeLabel={`${previewProfile.displayName} Live Preview`}
                onReturnToDashboard={() => setPreviewProfile(null)}
              >
                <Player
                  component={WebsitePresentationComposition}
                  inputProps={livePreviewData.inputProps}
                  durationInFrames={livePreviewData.totalFrames}
                  fps={30}
                  compositionWidth={1280}
                  compositionHeight={720}
                  style={THUMB_STYLE}
                  autoPlay
                  loop
                  controls
                  acknowledgeRemotionLicense
                />
              </AppErrorBoundary>
            </div>

            <div className="px-4 py-3 border-t border-zinc-800 bg-[#111116] flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
              <span>{previewProfile.shortDescription}</span>
              <span className="font-mono text-[11px] text-zinc-500">
                {previewProfile.recommendedIndustry}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Live Mini Remotion Player Modal for Custom Template Preview */}
      {previewCustom && customLivePreviewData && (
        <div
          className="fixed inset-0 z-60 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setPreviewCustom(null)}
        >
          <div
            className="w-full max-w-4xl rounded-2xl border border-zinc-800 bg-[#0F0F13] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-zinc-100 truncate">
                  {previewCustom.template.manifest.name} (v{previewCustom.template.manifest.version})
                </div>
                <div className="text-[11px] text-zinc-400 font-mono truncate">
                  {previewCustom.template.manifest.templateType === 'advanced-remotion'
                    ? 'Type B Advanced Remotion'
                    : 'Type A Declarative'}{' '}
                  · {customLivePreviewData.sceneCount} scenes · {previewCustom.template.compatibility.renderer.summary}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onSelectCustomTemplate?.(previewCustom.template);
                    setPreviewCustom(null);
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Use This Template
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewCustom(null)}
                  aria-label="Close custom template live preview"
                  className="p-1.5 rounded-lg border border-zinc-800 bg-[#17171C] text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="bg-black aspect-video w-full">
              <AppErrorBoundary
                scopeLabel={`${previewCustom.template.manifest.name} Live Preview`}
                onReturnToDashboard={() => setPreviewCustom(null)}
              >
                <Player
                  component={WebsitePresentationComposition}
                  inputProps={customLivePreviewData.inputProps}
                  durationInFrames={customLivePreviewData.totalFrames}
                  fps={30}
                  compositionWidth={1280}
                  compositionHeight={720}
                  style={THUMB_STYLE}
                  autoPlay
                  loop
                  controls
                  acknowledgeRemotionLicense
                />
              </AppErrorBoundary>
            </div>
          </div>
        </div>
      )}

      {/* 7-Step MSTP Import Wizard Modal */}
      {isImportWizardOpen && (
        <Suspense fallback={null}>
          <TemplateImportWizardModal
            isOpen={isImportWizardOpen}
            project={project}
            videoState={videoState}
            existingTemplates={customTemplates}
            updatingTemplateId={updatingTemplateId}
            onInstalled={(saved, applyNow) => {
              void refreshCustomTemplates();
              setLibrarySection('custom');
              if (applyNow) {
                onSelectCustomTemplate?.(saved);
                onClose();
              } else {
                showToast(`Installed "${saved.manifest.name}" v${saved.manifest.version}.`);
              }
            }}
            onClose={() => setIsImportWizardOpen(false)}
          />
        </Suspense>
      )}

      {/* Create / Edit / Customize / Version History / Export Modal */}
      {editorState.open && (
        <Suspense fallback={null}>
          <CustomTemplateEditorModal
            isOpen={editorState.open}
            mode={editorState.mode}
            initialTab={editorState.initialTab}
            template={editorState.template}
            project={project}
            videoState={videoState}
            onSaved={(saved, applyNow) => {
              void refreshCustomTemplates();
              setLibrarySection('custom');
              if (applyNow) {
                onSelectCustomTemplate?.(saved);
                onClose();
              } else {
                showToast(`Saved "${saved.manifest.name}" v${saved.manifest.version}.`);
              }
            }}
            onClose={() => setEditorState((prev) => ({ ...prev, open: false }))}
          />
        </Suspense>
      )}

      {/* Native AI Template Generator & Refiner Modal */}
      {aiGeneratorState.open && (
        <Suspense fallback={null}>
          <AiTemplateGeneratorModal
            isOpen={aiGeneratorState.open}
            project={project}
            projects={projects && projects.length > 0 ? projects : [project]}
            videoState={videoState}
            existingCustomTemplates={customTemplates}
            initialTemplate={aiGeneratorState.initialTemplate}
            onSaved={(saved, applyNow) => {
              void refreshCustomTemplates();
              setLibrarySection('custom');
              if (applyNow) {
                onSelectCustomTemplate?.(saved);
                setAiGeneratorState({ open: false, initialTemplate: null });
                onClose();
              } else {
                showToast(`Saved AI template "${saved.manifest.name}" v${saved.manifest.version}.`);
              }
            }}
            onClose={() => setAiGeneratorState({ open: false, initialTemplate: null })}
          />
        </Suspense>
      )}
    </div>
  );
}
