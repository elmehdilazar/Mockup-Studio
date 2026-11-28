import {
  Dices,
  Loader2,
  Music2,
  Shuffle,
  Sparkles,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import type {
  CameraMovementId,
  CreativeGenerationMode,
  CreativeLevel,
  MotionSpeedId,
  SceneComplexityId,
  SoundDesignConfig,
  TypographyStyleId,
  VideoProjectState,
} from '../../types/video';
import { CAMERA_MOVEMENTS } from '../../lib/videoStoryboard';

interface CreativeControlsPanelProps {
  videoState: VideoProjectState;
  isBusy: boolean;
  onUpdateVideoState: (updater: (prev: VideoProjectState) => VideoProjectState) => void;
  onRunAiDirector: (modeOverride?: CreativeGenerationMode) => void;
  onRunCreativeRemix: () => void;
  onOpenTemplateGallery: () => void;
}

const GENERATION_MODES: Array<{
  id: CreativeGenerationMode;
  label: string;
  hint: string;
}> = [
  { id: 'template', label: 'Templates', hint: '20 curated Remotion systems' },
  { id: 'ai-director', label: 'AI Director', hint: 'Gemini creative storytelling' },
  { id: 'custom-prompt', label: 'Custom Prompt', hint: 'Direct scenes in plain text' },
  { id: 'creative-remix', label: 'Creative Remix', hint: 'Fresh structural variation' },
];

const CREATIVE_LEVELS: Array<{ id: CreativeLevel; label: string }> = [
  { id: 'minimal', label: 'Minimal' },
  { id: 'premium', label: 'Premium' },
  { id: 'extra-creative', label: 'Extra Creative' },
];

export function CreativeControlsPanel({
  videoState,
  isBusy,
  onUpdateVideoState,
  onRunAiDirector,
  onRunCreativeRemix,
  onOpenTemplateGallery,
}: CreativeControlsPanelProps) {
  const mode: CreativeGenerationMode = videoState.generationMode || 'ai-director';
  const creativeLevel: CreativeLevel = videoState.creativeLevel || 'extra-creative';
  const typographyStyle: TypographyStyleId = videoState.typographyStyle || 'auto';
  const motionSpeed: MotionSpeedId = videoState.motionSpeed || 'normal';
  const sceneComplexity: SceneComplexityId = videoState.sceneComplexity || 'cinematic';
  const seed = videoState.creativeSeed || 1042;
  const sound: SoundDesignConfig = {
    enabled: false,
    includeSynthAccents: true,
    accentIntensity: 0.55,
    fadeInSec: 0.8,
    fadeOutSec: 1.4,
    musicVolume: 0.65,
    silentExport: false,
    ...(videoState.soundDesign || {}),
  };

  const patchSound = (patch: Partial<SoundDesignConfig>) => {
    onUpdateVideoState((prev) => ({
      ...prev,
      soundDesign: {
        ...sound,
        ...patch,
      },
    }));
  };

  return (
    <div className="shrink-0 border-b border-zinc-800/90 bg-[#0D0D12] px-4 sm:px-5 py-3.5 space-y-3 text-xs">
      {/* Row 1: Generation Mode + Creative Level + Action Triggers */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* 4 Generation Modes */}
          <div className="inline-flex rounded-lg border border-zinc-800 bg-[#14141A] p-0.5">
            {GENERATION_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                title={m.hint}
                onClick={() => {
                  onUpdateVideoState((prev) => ({ ...prev, generationMode: m.id }));
                  if (m.id === 'template') {
                    onOpenTemplateGallery();
                  }
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  mode === m.id
                    ? 'bg-blue-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Creative Level */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-zinc-400">Creative Level:</span>
            <div className="inline-flex rounded-lg border border-zinc-800 bg-[#14141A] p-0.5">
              {CREATIVE_LEVELS.map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() =>
                    onUpdateVideoState((prev) => ({ ...prev, creativeLevel: lvl.id }))
                  }
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    creativeLevel === lvl.id
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Direct / Remix Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onRunAiDirector(mode === 'custom-prompt' ? 'custom-prompt' : 'ai-director')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {isBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {mode === 'custom-prompt' ? 'Direct From Prompt' : 'AI Creative Director'}
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={onRunCreativeRemix}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-700 bg-[#16161D] hover:bg-zinc-800 text-zinc-200 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50"
          >
            <Shuffle className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            Creative Remix
          </button>

          <button
            type="button"
            title="Roll a fresh deterministic creative variation seed"
            onClick={() =>
              onUpdateVideoState((prev) => ({
                ...prev,
                creativeSeed: Math.floor(1000 + Math.random() * 8999),
              }))
            }
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-zinc-800 bg-[#14141A] text-zinc-400 hover:text-white font-mono text-[11px] tabular-nums cursor-pointer"
          >
            <Dices className="w-3.5 h-3.5" aria-hidden="true" />#{seed}
          </button>
        </div>
      </div>

      {/* Row 2: Custom Creative Prompt Input (always reachable for Modes B/C/D) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <div className="relative flex-1">
          <Wand2
            className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={videoState.customCreativePrompt ?? videoState.customInstructions ?? ''}
            onChange={(e) => {
              const val = e.target.value;
              onUpdateVideoState((prev) => ({
                ...prev,
                customCreativePrompt: val,
                customInstructions: val,
              }));
            }}
            placeholder='Creative direction prompt (e.g. "Swiss brutalist architecture reel with blueprint reveal, exploded UI cards, crisp black-on-bone type, 35s")'
            aria-label="Custom creative direction prompt"
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-zinc-800 bg-[#14141A] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Row 3: Fine Creative & Motion Controls + Sound Design */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 pt-1 border-t border-zinc-800/70">
        {/* Typography / Speed / Camera / Complexity */}
        <div className="xl:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="space-y-1">
            <label htmlFor="creative-typo-select" className="block text-[10px] text-zinc-400">
              Typography Style
            </label>
            <select
              id="creative-typo-select"
              value={typographyStyle}
              onChange={(e) =>
                onUpdateVideoState((prev) => ({
                  ...prev,
                  typographyStyle: e.target.value as TypographyStyleId,
                }))
              }
              className="w-full rounded-md border border-zinc-800 bg-[#14141A] px-2 py-1 text-[11px] text-zinc-200"
            >
              <option value="auto">Auto (Template)</option>
              <option value="swiss-grotesk">Swiss Grotesk</option>
              <option value="editorial-serif">Editorial Serif</option>
              <option value="tech-mono">Technical Mono</option>
              <option value="bold-display">Bold Display</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="creative-speed-select" className="block text-[10px] text-zinc-400">
              Motion Speed
            </label>
            <select
              id="creative-speed-select"
              value={motionSpeed}
              onChange={(e) =>
                onUpdateVideoState((prev) => ({
                  ...prev,
                  motionSpeed: e.target.value as MotionSpeedId,
                }))
              }
              className="w-full rounded-md border border-zinc-800 bg-[#14141A] px-2 py-1 text-[11px] text-zinc-200"
            >
              <option value="slow">Slow &amp; Deliberate</option>
              <option value="normal">Normal Studio</option>
              <option value="snappy">Snappy Agency</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="creative-camera-select" className="block text-[10px] text-zinc-400">
              Camera Direction
            </label>
            <select
              id="creative-camera-select"
              value={videoState.cameraPreference || 'auto'}
              onChange={(e) =>
                onUpdateVideoState((prev) => ({
                  ...prev,
                  cameraPreference: e.target.value as 'auto' | CameraMovementId,
                }))
              }
              className="w-full rounded-md border border-zinc-800 bg-[#14141A] px-2 py-1 text-[11px] text-zinc-200"
            >
              <option value="auto">Auto (Scene-Led)</option>
              {CAMERA_MOVEMENTS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="creative-complexity-select" className="block text-[10px] text-zinc-400">
              Scene Density
            </label>
            <select
              id="creative-complexity-select"
              value={sceneComplexity}
              onChange={(e) =>
                onUpdateVideoState((prev) => ({
                  ...prev,
                  sceneComplexity: e.target.value as SceneComplexityId,
                }))
              }
              className="w-full rounded-md border border-zinc-800 bg-[#14141A] px-2 py-1 text-[11px] text-zinc-200"
            >
              <option value="clean">Clean Minimal</option>
              <option value="layered">Layered Editorial</option>
              <option value="cinematic">Cinematic Studio</option>
            </select>
          </div>
        </div>

        {/* Sound Design Controls */}
        <div className="xl:col-span-5 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-zinc-800/90 bg-[#121218] px-3 py-2">
          <div className="flex items-center gap-2">
            <Music2 className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={sound.enabled && !sound.silentExport}
                onChange={(e) =>
                  patchSound({
                    enabled: e.target.checked,
                    includeSynthAccents: true,
                    silentExport: !e.target.checked ? sound.silentExport : false,
                  })
                }
                className="accent-blue-500"
              />
              Studio Sound Design
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => patchSound({ silentExport: !sound.silentExport })}
              title={sound.silentExport ? 'Unmute export audio' : 'Force silent video export'}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                sound.silentExport
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-zinc-800 bg-[#181820] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {sound.silentExport ? (
                <>
                  <VolumeX className="w-3 h-3" aria-hidden="true" />
                  Silent Export
                </>
              ) : (
                <>
                  <Volume2 className="w-3 h-3" aria-hidden="true" />
                  Audio Active
                </>
              )}
            </button>

            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              disabled={!sound.enabled || sound.silentExport}
              aria-label="Sound design volume"
              value={sound.musicVolume}
              onChange={(e) =>
                patchSound({
                  musicVolume: Number(e.target.value),
                  accentIntensity: Number(e.target.value),
                })
              }
              className="w-20 accent-blue-500 cursor-pointer disabled:opacity-40"
            />
            <span className="font-mono text-[10px] text-zinc-400 tabular-nums w-8 text-right">
              {Math.round(sound.musicVolume * 100)}%
            </span>
          </div>
        </div>
      </div>

      {/* Row 4: AI Creative Direction Concept Summary (if generated) */}
      {videoState.creativeConcept && (
        <div className="rounded-lg border border-blue-500/25 bg-blue-500/5 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-zinc-200">
              <span className="font-semibold text-blue-300">Creative Brief</span>
              <span className="text-zinc-500">·</span>
              <span>{videoState.creativeConcept.industry}</span>
              <span className="text-zinc-500">·</span>
              <span className="text-zinc-300">{videoState.creativeConcept.visualLanguage}</span>
            </div>
            <div className="text-zinc-400 truncate">
              {videoState.creativeConcept.storytellingArc} — {videoState.creativeConcept.reasoning}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
