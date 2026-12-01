import React from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Download,
  Home,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { exportRecoveryBackupJson, setSafeModeFlag } from '../lib/projectStorage';
import {
  clearDynamicImportReloadGuard,
  isDynamicImportError,
} from '../lib/lazyWithRetry';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
  scopeLabel?: string;
  compact?: boolean;
  onReturnToDashboard?: () => void;
  onEnableSafeMode?: () => void;
  onResetWorkspace?: () => void;
  resetButtonLabel?: string;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  isModuleFetchError: boolean;
  errorMessage: string;
  errorStack: string;
  componentStack: string;
  showDetails: boolean;
  backupStatus: string | null;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      isModuleFetchError: false,
      errorMessage: '',
      errorStack: '',
      componentStack: '',
      showDetails: false,
      backupStatus: null,
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<AppErrorBoundaryState> {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'An unexpected runtime error occurred.';
    const stack = error instanceof Error && error.stack ? error.stack : '';
    return {
      hasError: true,
      isModuleFetchError: isDynamicImportError(error),
      errorMessage: message,
      errorStack: stack,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error(
      `[${this.props.scopeLabel || 'App'}] Caught render error:`,
      error,
      info.componentStack
    );
    this.setState({
      componentStack: info.componentStack || '',
    });
  }

  handleRetry = () => {
    if (this.state.isModuleFetchError) {
      clearDynamicImportReloadGuard();
      window.location.reload();
      return;
    }
    this.setState({
      hasError: false,
      isModuleFetchError: false,
      errorMessage: '',
      errorStack: '',
      componentStack: '',
      showDetails: false,
      backupStatus: null,
    });
  };

  handleReturnToDashboard = () => {
    this.handleRetry();
    this.props.onReturnToDashboard?.();
  };

  handleEnableSafeMode = () => {
    setSafeModeFlag(true);
    if (this.props.onEnableSafeMode) {
      this.handleRetry();
      this.props.onEnableSafeMode();
      return;
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('safeMode', '1');
      window.location.replace(url.toString());
    } catch {
      window.location.reload();
    }
  };

  handleExportBackup = async () => {
    try {
      const res = await exportRecoveryBackupJson();
      this.setState({
        backupStatus: `Exported ${res.exportedCount} saved project${res.exportedCount === 1 ? '' : 's'} to ${res.filename}.`,
      });
    } catch (err) {
      this.setState({
        backupStatus: `Backup export failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  handleSoftReset = () => {
    if (this.props.onResetWorkspace) {
      this.props.onResetWorkspace();
      this.handleRetry();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const scopeLabel = this.props.scopeLabel || 'Mockup Studio';

    if (this.props.compact) {
      return (
        <div className="w-full h-full min-h-[120px] rounded-xl border border-red-500/30 bg-[#121218] p-3 flex flex-col items-center justify-center text-center gap-2 text-zinc-200">
          <AlertTriangle className="w-4 h-4 text-amber-400" aria-hidden="true" />
          <div className="text-[11px] font-semibold text-zinc-100">
            {scopeLabel} preview paused
          </div>
          <p className="text-[10px] text-zinc-400 line-clamp-2 max-w-[240px]">
            {this.state.errorMessage || 'A rendering error occurred in this preview.'}
          </p>
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[10px] font-medium text-zinc-100 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            Retry Preview
          </button>
        </div>
      );
    }

    return (
      <div className="flex-1 min-h-[320px] h-full w-full bg-[#09090B] text-zinc-100 flex items-center justify-center p-6 overflow-auto">
        <div className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-[#111116] p-6 shadow-2xl space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl border border-red-500/30 bg-red-500/10 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-red-400" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-base font-semibold text-zinc-100">
                {scopeLabel} Encountered a Runtime Error
              </h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Your saved projects and original screenshots are preserved. Choose a non-destructive recovery action below.
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div className="rounded-lg border border-red-500/20 bg-red-950/30 px-3 py-2.5 text-xs font-mono text-red-300 break-words">
              {this.state.errorMessage}
            </div>
          )}

          {this.state.backupStatus && (
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              {this.state.backupStatus}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              {this.state.isModuleFetchError ? 'Reload Updated Module' : 'Retry'}
            </button>

            {this.props.onReturnToDashboard && (
              <button
                type="button"
                onClick={this.handleReturnToDashboard}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 bg-[#17171D] hover:bg-zinc-800 text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" aria-hidden="true" />
                Return to Dashboard
              </button>
            )}

            <button
              type="button"
              onClick={this.handleEnableSafeMode}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 text-xs font-medium transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Open in Safe Mode
            </button>

            <button
              type="button"
              onClick={this.handleExportBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 bg-[#17171D] hover:bg-zinc-800 text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Recovery Backup
            </button>

            {this.props.onResetWorkspace && (
              <button
                type="button"
                onClick={this.handleSoftReset}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-transparent hover:bg-zinc-800/70 text-zinc-400 hover:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
              >
                {this.props.resetButtonLabel || 'Reset Current View State'}
              </button>
            )}
          </div>

          {(this.state.errorStack || this.state.componentStack) && (
            <div className="pt-2 border-t border-zinc-800/80">
              <button
                type="button"
                onClick={() => this.setState((s) => ({ showDetails: !s.showDetails }))}
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                {this.state.showDetails ? (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                Technical Error Details
              </button>
              {this.state.showDetails && (
                <pre className="mt-2 p-3 rounded-lg bg-[#09090B] border border-zinc-800 text-[10px] font-mono text-zinc-400 overflow-auto max-h-48 whitespace-pre-wrap break-words">
                  {[this.state.errorStack, this.state.componentStack]
                    .filter(Boolean)
                    .join('\n\n')}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
}
