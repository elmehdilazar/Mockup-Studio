import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Globe,
  Loader2,
  Redo2,
  RefreshCw,
  RotateCcw,
  Undo2,
  Upload,
} from 'lucide-react';
import { isValidPublicUrlInput } from '../lib/geometry';
import type { CaptureMode } from '../types/mockup';

interface WorkspaceBarProps {
  projectName: string;
  onRenameProject: (name: string) => void;
  urlInput: string;
  onUrlInputChange: (val: string) => void;
  captureMode: CaptureMode;
  onChangeCaptureMode: (mode: CaptureMode) => void;
  onGenerate: () => void;
  isCapturing: boolean;
  captureError: string | null;
  onClearError: () => void;
  onSwitchToUpload: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onResetTemplate: () => void;
}

const SAMPLE_URLS = [
  'https://example.com/',
  'https://wordpress.org/',
  'https://apple.com/',
];

export function WorkspaceBar({
  projectName,
  onRenameProject,
  urlInput,
  onUrlInputChange,
  captureMode,
  onChangeCaptureMode,
  onGenerate,
  isCapturing,
  captureError,
  onClearError,
  onSwitchToUpload,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onResetTemplate,
}: WorkspaceBarProps) {
  const [validationError, setValidationError] = useState<string | null>(null);
  const isFullPage = captureMode !== 'viewport';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) {
      setValidationError('Enter a public website URL to capture screenshots.');
      return;
    }
    if (!isValidPublicUrlInput(urlInput)) {
      setValidationError('Enter a valid public HTTP or HTTPS website URL (e.g. https://example.com).');
      return;
    }
    setValidationError(null);
    onClearError();
    onGenerate();
  };

  const activeError = validationError || captureError;

  return (
    <div className="shrink-0 border-b border-zinc-800/80 bg-[#101014] px-4 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Editable Project Name */}
        <div className="flex items-center gap-2 min-w-[160px] max-w-[230px]">
          <label htmlFor="project-name-input" className="sr-only">
            Project Name
          </label>
          <input
            id="project-name-input"
            type="text"
            value={projectName}
            onChange={(e) => onRenameProject(e.target.value)}
            placeholder="Untitled Project"
            className="w-full bg-transparent hover:bg-zinc-900 focus:bg-zinc-900 border border-transparent focus:border-zinc-700 rounded-md px-2 py-1 text-sm font-medium text-zinc-100 outline-none truncate transition-colors"
          />
        </div>

        {/* Prominent URL Capture Form */}
        <form onSubmit={handleSubmit} className="flex-1 max-w-3xl flex flex-wrap sm:flex-nowrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Globe
              className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="website-url-input" className="sr-only">
              Website URL
            </label>
            <input
              id="website-url-input"
              type="text"
              inputMode="url"
              value={urlInput}
              onChange={(e) => {
                onUrlInputChange(e.target.value);
                if (validationError) setValidationError(null);
                if (captureError) onClearError();
              }}
              placeholder="Paste any public URL (e.g. https://apple.com)"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-zinc-950 border border-zinc-800 focus:border-blue-500 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition-colors"
            />
          </div>

          {/* Independent Capture Mode Selector */}
          <div
            role="group"
            aria-label="Capture mode"
            className="h-9 p-0.5 rounded-lg bg-zinc-950 border border-zinc-800 inline-flex items-center shrink-0"
          >
            <button
              type="button"
              disabled={isCapturing}
              onClick={() => onChangeCaptureMode('viewport')}
              aria-pressed={captureMode === 'viewport'}
              className={`h-full px-2.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                captureMode === 'viewport'
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Viewport
            </button>
            <button
              type="button"
              disabled={isCapturing}
              onClick={() => onChangeCaptureMode('fullPageAutoSplit')}
              aria-pressed={captureMode === 'fullPageAutoSplit' || captureMode === 'fullPageSingle'}
              title="Full page with automatic 4000px smart splitting"
              className={`h-full px-2.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                captureMode === 'fullPageAutoSplit' || captureMode === 'fullPageSingle'
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Full Page
            </button>
            {captureMode === 'fullPageFit4000' && (
              <button
                type="button"
                disabled={isCapturing}
                onClick={() => onChangeCaptureMode('fullPageFit4000')}
                aria-pressed={true}
                className="h-full px-2 rounded-md text-[11px] font-medium bg-zinc-800 text-blue-300 whitespace-nowrap cursor-pointer"
              >
                Fit 4000
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={isCapturing}
            className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isCapturing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                {isFullPage ? 'Capturing Full Page...' : 'Capturing...'}
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Generate Mockup
              </>
            )}
          </button>

          <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-zinc-500 shrink-0">
            <span>Try:</span>
            {SAMPLE_URLS.map((sample, idx) => (
              <span key={sample} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span aria-hidden="true">·</span>}
                <button
                  type="button"
                  onClick={() => {
                    onUrlInputChange(sample);
                    setValidationError(null);
                    onClearError();
                  }}
                  className="text-zinc-400 hover:text-zinc-200 underline underline-offset-2 cursor-pointer whitespace-nowrap"
                >
                  {sample.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                </button>
              </span>
            ))}
          </div>
        </form>

        {/* History & Reset Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className="h-8 px-2.5 rounded-md border border-zinc-800 bg-zinc-900/70 hover:bg-zinc-800 disabled:opacity-40 text-zinc-300 text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            Undo
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Y)"
            className="h-8 px-2.5 rounded-md border border-zinc-800 bg-zinc-900/70 hover:bg-zinc-800 disabled:opacity-40 text-zinc-300 text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
            Redo
          </button>
          <button
            type="button"
            onClick={onResetTemplate}
            aria-label="Reset Template"
            title="Reset template positions"
            className="h-8 px-2.5 rounded-md border border-zinc-800 bg-zinc-900/70 hover:bg-zinc-800 text-zinc-300 text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      {/* Inline Error / Fallback Banner */}
      {activeError && (
        <div
          role="alert"
          className="mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-900/60 bg-red-950/35 px-3 py-2 text-xs text-red-200"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" aria-hidden="true" />
            <span>{activeError}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setValidationError(null);
                onClearError();
                if (isValidPublicUrlInput(urlInput)) onGenerate();
              }}
              className="px-2.5 py-1 rounded bg-red-900/50 hover:bg-red-800/60 text-red-100 font-medium cursor-pointer"
            >
              Retry Capture
            </button>
            <button
              type="button"
              onClick={onSwitchToUpload}
              className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3 h-3" aria-hidden="true" />
              Upload Screenshots Manually
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
