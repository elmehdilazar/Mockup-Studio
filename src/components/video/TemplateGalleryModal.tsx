import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Player, Thumbnail } from '@remotion/player';
import {
  Check,
  Eye,
  LayoutGrid,
  Play,
  Search,
  Sliders,
  Star,
  X,
} from 'lucide-react';
import type { MockupProject } from '../../types/mockup';
import type {
  TemplateCategoryId,
  VideoProjectState,
  VideoStylePresetId,
} from '../../types/video';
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
import { AppErrorBoundary } from '../AppErrorBoundary';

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

interface TemplateGalleryModalProps {
  isOpen: boolean;
  project: MockupProject;
  videoState: VideoProjectState;
  activeStyleId: VideoStylePresetId;
  safeMode?: boolean;
  onSelectTemplate: (styleId: VideoStylePresetId, suggestedDurationSec?: number) => void;
  onCustomizeTemplate?: (styleId: VideoStylePresetId, suggestedDurationSec?: number) => void;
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
}: TemplateCardProps) {
  // Build a lightweight real Remotion inputProps object for this specific template (skipped in Safe Mode)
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
      {/* Real Rendered Remotion Thumbnail (isolated with compact Error Boundary) */}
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

        {/* Top-right favorite action */}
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

        {/* Hover preview trigger */}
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

      {/* Clean Editorial Card Body (Zero-pill metadata discipline) */}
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

        {/* Actions */}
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
  videoState,
  activeStyleId,
  safeMode = false,
  onSelectTemplate,
  onCustomizeTemplate,
  onClose,
}: TemplateGalleryModalProps) {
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
        className="w-full max-w-[1320px] h-[88vh] rounded-2xl border border-zinc-800 bg-[#0B0B0E] text-zinc-100 flex flex-col overflow-hidden shadow-2xl"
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
                Creative Video Template Gallery
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                21 distinct Remotion motion systems rendered live with your captured website screenshots
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative w-56 sm:w-64">
              <Search
                className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search templates or industries…"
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

        {/* Category Filter Tabs */}
        <div className="shrink-0 px-5 py-2.5 border-b border-zinc-800/80 bg-[#0D0D11] flex items-center gap-1.5 overflow-x-auto">
          {CATEGORY_TABS.map((tab) => {
            const active = activeCategory === tab.id;
            const countLabel =
              tab.id === 'favorites' ? ` (${favorites.length})` : '';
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

        {/* Template Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {filteredProfiles.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 text-zinc-400 text-sm">
              <p>No templates match your current filter.</p>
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
                    isSelected={profile.id === activeStyleId}
                    isFavorite={favorites.includes(profile.id)}
                    safeMode={safeMode}
                    onToggleFavorite={toggleFavorite}
                    onPreview={setPreviewProfile}
                    onSelect={handleSelectCard}
                    onCustomize={onCustomizeTemplate ? handleCustomizeCard : undefined}
                  />
                </AppErrorBoundary>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Live Mini Remotion Player Modal for Selected Preview */}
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
    </div>
  );
}
