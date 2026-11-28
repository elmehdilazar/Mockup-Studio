import { useRef, useState } from 'react';
import {
  GripVertical,
  Music,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { VideoAudioTrack, VideoScene } from '../../types/video';
import { getTotalDurationSec } from '../../lib/videoStoryboard';

interface VideoTimelineProps {
  scenes: VideoScene[];
  selectedSceneId: string | null;
  currentTimeSec: number;
  isPlaying: boolean;
  isLooping: boolean;
  audioTrack: VideoAudioTrack | null;
  sfxEnabled: boolean;
  isUploadingAudio: boolean;
  onSelectScene: (sceneId: string, seekTimeSec: number) => void;
  onSeek: (timeSec: number) => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onToggleLoop: () => void;
  onReorderScenes: (fromIndex: number, toIndex: number) => void;
  onUploadAudio: (file: File) => void;
  onChangeAudioVolume: (volume: number) => void;
  onRemoveAudio: () => void;
  onToggleSfx: () => void;
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

export function VideoTimeline({
  scenes,
  selectedSceneId,
  currentTimeSec,
  isPlaying,
  isLooping,
  audioTrack,
  sfxEnabled,
  isUploadingAudio,
  onSelectScene,
  onSeek,
  onTogglePlay,
  onRestart,
  onToggleLoop,
  onReorderScenes,
  onUploadAudio,
  onChangeAudioVolume,
  onRemoveAudio,
  onToggleSfx,
}: VideoTimelineProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const totalDuration = Math.max(0.1, getTotalDurationSec(scenes));
  const playheadPct = Math.max(0, Math.min(100, (currentTimeSec / totalDuration) * 100));

  // Compute start/end offsets for each scene
  const sceneSpans = scenes.reduce<Array<{ scene: VideoScene; startSec: number; endSec: number }>>(
    (acc, scene) => {
      const prevEnd = acc.length > 0 ? acc[acc.length - 1].endSec : 0;
      acc.push({ scene, startSec: prevEnd, endSec: prevEnd + scene.durationSec });
      return acc;
    },
    []
  );

  return (
    <div className="shrink-0 border-t border-zinc-800/90 bg-[#0D0D10] px-4 py-3 space-y-2.5">
      {/* Transport & Audio Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRestart}
            aria-label="Restart playback"
            title="Restart (00:00)"
            className="p-1.5 rounded-lg border border-zinc-800 bg-[#141418] text-zinc-300 hover:text-white hover:border-zinc-700 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause video preview' : 'Play video preview'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Play
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onToggleLoop}
            aria-label="Toggle loop playback"
            aria-pressed={isLooping}
            title="Loop playback"
            className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
              isLooping
                ? 'border-blue-500/50 bg-blue-600/15 text-blue-300'
                : 'border-zinc-800 bg-[#141418] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <div className="ml-2 text-xs font-mono text-zinc-300 tabular-nums">
            <span>{formatTimecode(currentTimeSec)}</span>
            <span className="text-zinc-600 mx-1">/</span>
            <span className="text-zinc-500">{formatTimecode(totalDuration)}</span>
          </div>
        </div>

        {/* Audio & SFX Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/mp4,audio/aac,audio/webm"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onUploadAudio(file);
              }
              e.target.value = '';
            }}
          />

          {audioTrack ? (
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg border border-zinc-800 bg-[#141418]">
              <Music className="w-3.5 h-3.5 text-blue-400 shrink-0" aria-hidden="true" />
              <span className="text-zinc-200 max-w-[130px] truncate" title={audioTrack.filename}>
                {audioTrack.filename}
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audioTrack.volume}
                aria-label="Music volume"
                onChange={(e) => onChangeAudioVolume(Number(e.target.value))}
                className="w-16 accent-blue-500 cursor-pointer"
              />
              <button
                type="button"
                onClick={onRemoveAudio}
                aria-label="Remove background music"
                className="text-zinc-400 hover:text-red-400 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isUploadingAudio}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-[#141418] text-zinc-300 hover:text-white hover:border-zinc-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              {isUploadingAudio ? 'Uploading…' : 'Upload Music'}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSfx}
            aria-pressed={sfxEnabled}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
              sfxEnabled
                ? 'border-zinc-700 bg-[#18181D] text-zinc-200'
                : 'border-zinc-800 bg-[#121215] text-zinc-500 hover:text-zinc-300'
            }`}
          >
            {sfxEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            SFX {sfxEnabled ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      {/* Interactive Scrubber Slider */}
      <div className="relative flex items-center">
        <input
          type="range"
          min={0}
          max={totalDuration}
          step={0.05}
          value={Math.min(totalDuration, currentTimeSec)}
          aria-label="Video timeline playhead"
          onChange={(e) => onSeek(Number(e.target.value))}
          className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none accent-blue-500 cursor-pointer"
        />
      </div>

      {/* Proportional Draggable Scene Track */}
      <div className="relative rounded-lg border border-zinc-800/80 bg-[#09090C] p-1.5">
        {/* Live playhead hairline */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-blue-400 z-20"
          style={{ left: `calc(${playheadPct}% )` }}
        />

        <div className="flex items-stretch gap-1 min-h-[54px] overflow-x-auto">
          {sceneSpans.map(({ scene, startSec }, idx) => {
            const widthPct = Math.max(8, (scene.durationSec / totalDuration) * 100);
            const isSelected = scene.id === selectedSceneId;
            const isDropTarget = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;

            return (
              <div
                key={scene.id}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverIndex(idx);
                }}
                onDragLeave={() => setDragOverIndex(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex !== null && dragIndex !== idx) {
                    onReorderScenes(dragIndex, idx);
                  }
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDragOverIndex(null);
                }}
                onClick={() => onSelectScene(scene.id, startSec + 0.05)}
                style={{ width: `${widthPct}%`, minWidth: '88px' }}
                className={`group relative rounded-md px-2 py-1.5 border text-left transition-colors cursor-pointer select-none flex flex-col justify-between ${
                  isSelected
                    ? 'border-blue-500 bg-blue-600/20 text-white'
                    : 'border-zinc-800 bg-[#151519] hover:border-zinc-700 text-zinc-300'
                } ${isDropTarget ? 'ring-2 ring-blue-400' : ''}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1 min-w-0">
                    <GripVertical
                      className="w-3 h-3 text-zinc-600 group-hover:text-zinc-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                      0{scene.sceneNumber}
                    </span>
                    {scene.renderEngine === 'veo' && (
                      <Sparkles
                        className="w-2.5 h-2.5 text-amber-400 shrink-0"
                        aria-label="Google Veo scene"
                      />
                    )}
                  </div>
                  <span className="text-[10px] font-mono text-zinc-400 tabular-nums shrink-0">
                    {scene.durationSec}s
                  </span>
                </div>

                <div className="text-[11px] font-medium truncate mt-0.5" title={scene.name}>
                  {scene.name}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
