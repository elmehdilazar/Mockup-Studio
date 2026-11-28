import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Film,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  CameraMovementId,
  EasingCurveId,
  MotionComponentId,
  SceneBackgroundStyle,
  SfxCueId,
  TransitionTypeId,
  VeoCapabilities,
  VideoResolutionPresetId,
  VideoScene,
} from '../../types/video';
import {
  BACKGROUND_STYLES,
  CAMERA_MOVEMENTS,
  EASING_CURVES,
  MOTION_COMPONENT_CATALOG,
  SFX_CUES,
  TRANSITION_TYPES,
} from '../../lib/videoStoryboard';

interface VideoSceneInspectorProps {
  scene: VideoScene | null;
  totalScenes: number;
  resolution: VideoResolutionPresetId;
  veoCapabilities: VeoCapabilities | null;
  hasHeroReferenceImage: boolean;
  onUpdateScene: (sceneId: string, patch: Partial<VideoScene>) => void;
  onRegenerateScene: (sceneId: string) => void;
  onAiRegenerateScene?: (sceneId: string) => void;
  isRegeneratingScene?: boolean;
  onDuplicateScene: (sceneId: string) => void;
  onDeleteScene: (sceneId: string) => void;
  onGenerateVeoClip: (
    sceneId: string,
    options: {
      prompt: string;
      durationSec: number;
      useReferenceImage: boolean;
      costApproved: boolean;
    }
  ) => Promise<void>;
}

export function VideoSceneInspector({
  scene,
  totalScenes,
  resolution,
  veoCapabilities,
  hasHeroReferenceImage,
  onUpdateScene,
  onRegenerateScene,
  onAiRegenerateScene,
  isRegeneratingScene = false,
  onDuplicateScene,
  onDeleteScene,
  onGenerateVeoClip,
}: VideoSceneInspectorProps) {
  const [useReferenceImage, setUseReferenceImage] = useState(true);
  const [costApproved, setCostApproved] = useState(false);

  if (!scene) {
    return (
      <aside className="w-full lg:w-[300px] xl:w-[320px] shrink-0 border-t lg:border-t-0 lg:border-l border-zinc-800/90 bg-[#111114] p-4 flex flex-col items-center justify-center text-center text-xs text-zinc-500">
        <Film className="w-6 h-6 text-zinc-600 mb-2" aria-hidden="true" />
        <p>Select a scene from the storyboard or timeline to customize its motion, camera, and overlays.</p>
      </aside>
    );
  }

  const defaultVeoPrompt =
    scene.veoPrompt ||
    `Cinematic studio motion graphics showcase of "${scene.overlayTitle || scene.name}". ${scene.animationDescription} Sleek lighting, clean editorial composition, zero gibberish text.`;

  const isVertical = resolution === 'vertical-1080';
  const veoDuration = scene.durationSec <= 5 ? 4 : scene.durationSec <= 7 ? 6 : 8;

  return (
    <aside className="w-full lg:w-[300px] xl:w-[320px] shrink-0 border-t lg:border-t-0 lg:border-l border-zinc-800/90 bg-[#111114] flex flex-col min-h-0">
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-800/90 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
            Scene 0{scene.sceneNumber} Inspector
          </div>
          <h3 className="text-xs font-semibold text-zinc-100 truncate mt-0.5">{scene.name}</h3>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onAiRegenerateScene && (
            <button
              type="button"
              disabled={isRegeneratingScene}
              onClick={() => onAiRegenerateScene(scene.id)}
              title="AI Creative Director refresh for this scene"
              aria-label="AI Refresh Scene"
              className="p-1.5 rounded-lg border border-blue-500/40 bg-blue-600/15 text-blue-300 hover:text-white hover:bg-blue-600/30 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isRegeneratingScene ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onRegenerateScene(scene.id)}
            title="Cycle scene motion & framing"
            aria-label="Regenerate Scene"
            className="p-1.5 rounded-lg border border-zinc-800 bg-[#17171B] text-zinc-300 hover:text-white hover:border-zinc-700 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDuplicateScene(scene.id)}
            title="Duplicate scene"
            aria-label="Duplicate Scene"
            className="p-1.5 rounded-lg border border-zinc-800 bg-[#17171B] text-zinc-300 hover:text-white hover:border-zinc-700 transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={totalScenes <= 1}
            onClick={() => onDeleteScene(scene.id)}
            title="Delete scene"
            aria-label="Delete Scene"
            className="p-1.5 rounded-lg border border-zinc-800 bg-[#17171B] text-zinc-400 hover:text-red-400 hover:border-red-500/40 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Scrollable Inspector Controls */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {/* Render Engine Mode */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-medium text-zinc-400">Render Engine</label>
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#0B0B0E] border border-zinc-800">
            <button
              type="button"
              onClick={() => onUpdateScene(scene.id, { renderEngine: 'deterministic' })}
              className={`px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                scene.renderEngine === 'deterministic'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Deterministic
            </button>
            <button
              type="button"
              onClick={() => onUpdateScene(scene.id, { renderEngine: 'veo' })}
              className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                scene.renderEngine === 'veo'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              Google Veo
            </button>
          </div>
        </div>

        {/* Scene Name */}
        <div className="space-y-1.5">
          <label htmlFor="scene-name-input" className="block text-[11px] font-medium text-zinc-400">
            Scene Title
          </label>
          <input
            id="scene-name-input"
            type="text"
            value={scene.name}
            onChange={(e) => onUpdateScene(scene.id, { name: e.target.value })}
            className="w-full rounded-lg border border-zinc-800 bg-[#0B0B0E] px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
          />
        </div>

        {/* Duration */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="scene-duration-slider" className="text-[11px] font-medium text-zinc-400">
              Duration
            </label>
            <span className="font-mono text-[11px] text-zinc-300 tabular-nums">
              {scene.durationSec.toFixed(1)}s
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="scene-duration-slider"
              type="range"
              min={1.5}
              max={20}
              step={0.5}
              value={scene.durationSec}
              onChange={(e) =>
                onUpdateScene(scene.id, { durationSec: Number(e.target.value) })
              }
              className="flex-1 accent-blue-500 cursor-pointer"
            />
            <input
              type="number"
              min={1.5}
              max={20}
              step={0.5}
              aria-label="Scene duration in seconds"
              value={scene.durationSec}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 1 && v <= 30) {
                  onUpdateScene(scene.id, { durationSec: Math.round(v * 10) / 10 });
                }
              }}
              className="w-16 rounded-md border border-zinc-800 bg-[#0B0B0E] px-2 py-1 text-right font-mono text-[11px] text-zinc-200 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* Google Veo Panel when selected */}
        {scene.renderEngine === 'veo' && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-amber-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                Google Veo Cinematic Clip
              </span>
              <span className="text-[10px] font-mono text-amber-300/80">
                {veoCapabilities?.model || 'gemini-omni-1.2-flash'}
              </span>
            </div>

            <p className="text-[11px] leading-relaxed text-zinc-300">
              {veoCapabilities?.guidance ||
                'Optional generative AI B-roll clip. Requires a billing-enabled GEMINI_API_KEY configured in Settings > Secrets.'}
            </p>

            <div className="space-y-1">
              <label htmlFor="veo-prompt-input" className="block text-[11px] text-zinc-400">
                Veo Scene Prompt
              </label>
              <textarea
                id="veo-prompt-input"
                rows={3}
                value={scene.veoPrompt ?? defaultVeoPrompt}
                onChange={(e) => onUpdateScene(scene.id, { veoPrompt: e.target.value })}
                className="w-full rounded-lg border border-zinc-800 bg-[#0B0B0E] p-2 text-[11px] text-zinc-200 focus:outline-none focus:border-amber-400 resize-none"
              />
            </div>

            {hasHeroReferenceImage && (
              <label className="flex items-start gap-2 text-[11px] text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useReferenceImage}
                  onChange={(e) => setUseReferenceImage(e.target.checked)}
                  className="mt-0.5 accent-amber-500"
                />
                <span>Use captured website hero screenshot as visual reference</span>
              </label>
            )}

            <label className="flex items-start gap-2 text-[11px] text-amber-200/95 cursor-pointer">
              <input
                type="checkbox"
                checked={costApproved}
                onChange={(e) => setCostApproved(e.target.checked)}
                className="mt-0.5 accent-amber-500"
              />
              <span>
                I approve paid Google Veo generation costs ({veoDuration}s ·{' '}
                {isVertical ? '9:16' : '16:9'})
              </span>
            </label>

            <button
              type="button"
              disabled={!costApproved || scene.veoStatus === 'generating'}
              onClick={() =>
                onGenerateVeoClip(scene.id, {
                  prompt: (scene.veoPrompt ?? defaultVeoPrompt).trim(),
                  durationSec: veoDuration,
                  useReferenceImage: useReferenceImage && hasHeroReferenceImage,
                  costApproved,
                })
              }
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {scene.veoStatus === 'generating' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Generating Veo Clip…
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  Generate Veo Clip
                </>
              )}
            </button>

            {scene.veoError && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 flex items-start gap-2 text-[11px] text-red-200">
                <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{scene.veoError}</span>
              </div>
            )}

            {scene.veoStatus === 'ready' && scene.veoClipUrl && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Veo clip ready & linked to scene</span>
                </div>
                <video
                  src={scene.veoClipUrl}
                  controls
                  muted
                  playsInline
                  className="w-full rounded-lg border border-zinc-800 bg-black"
                />
              </div>
            )}
          </div>
        )}

        {/* Motion Component */}
        <div className="space-y-1.5">
          <label htmlFor="scene-component-select" className="block text-[11px] font-medium text-zinc-400">
            Motion Component
          </label>
          <select
            id="scene-component-select"
            value={scene.component}
            onChange={(e) =>
              onUpdateScene(scene.id, { component: e.target.value as MotionComponentId })
            }
            className="w-full rounded-lg border border-zinc-800 bg-[#0B0B0E] px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
          >
            {MOTION_COMPONENT_CATALOG.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            {MOTION_COMPONENT_CATALOG.find((c) => c.id === scene.component)?.description}
          </p>
        </div>

        {/* Camera & Easing */}
        <div className="grid grid-cols-1 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="scene-camera-select" className="block text-[11px] font-medium text-zinc-400">
              Camera Movement
            </label>
            <select
              id="scene-camera-select"
              value={scene.cameraMovement}
              onChange={(e) =>
                onUpdateScene(scene.id, { cameraMovement: e.target.value as CameraMovementId })
              }
              className="w-full rounded-lg border border-zinc-800 bg-[#0B0B0E] px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
            >
              {CAMERA_MOVEMENTS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="scene-easing-select" className="block text-[11px] font-medium text-zinc-400">
              Motion Easing
            </label>
            <select
              id="scene-easing-select"
              value={scene.easing}
              onChange={(e) =>
                onUpdateScene(scene.id, { easing: e.target.value as EasingCurveId })
              }
              className="w-full rounded-lg border border-zinc-800 bg-[#0B0B0E] px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
            >
              {EASING_CURVES.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Transition & Background */}
        <div className="grid grid-cols-1 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="scene-transition-select" className="block text-[11px] font-medium text-zinc-400">
              Incoming Transition
            </label>
            <select
              id="scene-transition-select"
              value={scene.transition}
              onChange={(e) =>
                onUpdateScene(scene.id, { transition: e.target.value as TransitionTypeId })
              }
              className="w-full rounded-lg border border-zinc-800 bg-[#0B0B0E] px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
            >
              {TRANSITION_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="scene-bg-select" className="block text-[11px] font-medium text-zinc-400">
              Studio Background
            </label>
            <select
              id="scene-bg-select"
              value={scene.backgroundStyle}
              onChange={(e) =>
                onUpdateScene(scene.id, {
                  backgroundStyle: e.target.value as SceneBackgroundStyle,
                })
              }
              className="w-full rounded-lg border border-zinc-800 bg-[#0B0B0E] px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
            >
              {BACKGROUND_STYLES.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Scroll range controls when WebsiteScroll is active */}
        {scene.component === 'WebsiteScroll' && (
          <div className="rounded-lg border border-zinc-800 bg-[#0B0B0E] p-3 space-y-2.5">
            <div className="text-[11px] font-medium text-zinc-300">Full-Page Scroll Range</div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-zinc-400">
                <span>Start Position</span>
                <span className="font-mono">{Math.round((scene.scrollStartPct ?? 0.08) * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={0.8}
                step={0.02}
                value={scene.scrollStartPct ?? 0.08}
                onChange={(e) =>
                  onUpdateScene(scene.id, { scrollStartPct: Number(e.target.value) })
                }
                className="w-full accent-blue-500 cursor-pointer"
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-zinc-400">
                <span>End Position</span>
                <span className="font-mono">{Math.round((scene.scrollEndPct ?? 0.94) * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.02}
                value={scene.scrollEndPct ?? 0.94}
                onChange={(e) =>
                  onUpdateScene(scene.id, { scrollEndPct: Number(e.target.value) })
                }
                className="w-full accent-blue-500 cursor-pointer"
              />
            </div>
          </div>
        )}

        {/* Typography Overlays */}
        <div className="space-y-2.5 pt-2 border-t border-zinc-800/80">
          <div className="text-[11px] font-semibold text-zinc-300">Text Overlays</div>
          <div className="space-y-1">
            <label htmlFor="scene-overlay-title" className="block text-[11px] text-zinc-400">
              Headline Overlay
            </label>
            <input
              id="scene-overlay-title"
              type="text"
              value={scene.overlayTitle}
              onChange={(e) => onUpdateScene(scene.id, { overlayTitle: e.target.value })}
              className="w-full rounded-lg border border-zinc-800 bg-[#0B0B0E] px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="scene-overlay-subtitle" className="block text-[11px] text-zinc-400">
              Subtitle / Caption
            </label>
            <input
              id="scene-overlay-subtitle"
              type="text"
              value={scene.overlaySubtitle}
              onChange={(e) => onUpdateScene(scene.id, { overlaySubtitle: e.target.value })}
              className="w-full rounded-lg border border-zinc-800 bg-[#0B0B0E] px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* SFX Cue */}
        <div className="space-y-1.5">
          <label htmlFor="scene-sfx-select" className="block text-[11px] font-medium text-zinc-400">
            Transition SFX Cue
          </label>
          <select
            id="scene-sfx-select"
            value={scene.sfxCue}
            onChange={(e) => onUpdateScene(scene.id, { sfxCue: e.target.value as SfxCueId })}
            className="w-full rounded-lg border border-zinc-800 bg-[#0B0B0E] px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-blue-500"
          >
            {SFX_CUES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {/* Website Elements Summary */}
        {scene.websiteElements.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
            <div className="text-[11px] font-medium text-zinc-400">Featured Website Elements</div>
            <div className="flex flex-wrap gap-1.5">
              {scene.websiteElements.map((el, i) => (
                <span
                  key={`${el}-${i}`}
                  className="px-2 py-0.5 rounded-md bg-zinc-800/90 border border-zinc-700/70 text-[10px] text-zinc-300"
                >
                  {el}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
