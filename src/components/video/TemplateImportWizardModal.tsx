import { useEffect, useMemo, useRef, useState } from 'react';
import { Player } from '@remotion/player';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  FileArchive,
  FileJson,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { MockupProject } from '../../types/mockup';
import type { VideoProjectState } from '../../types/video';
import type {
  ActiveCustomTemplateRuntimePayload,
  DeveloperApprovalRecord,
  StoredCustomTemplate,
  TemplateValidationReport,
} from '../../types/customTemplate';
import { parseAndValidateMstpPackage } from '../../lib/templatePackageValidator';
import {
  buildUniversalTemplateAssetBindings,
  evaluateTemplateAssetRequirements,
} from '../../lib/templateAssetBindings';
import {
  buildSampleCustomTemplateArtifact,
  SAMPLE_CUSTOM_TEMPLATES,
  type BuiltInSampleCustomTemplatePackage,
} from '../../lib/sampleCustomTemplates';
import { installCustomTemplatePackage } from '../../lib/customTemplateStorage';
import {
  ensureApprovedAdvancedTemplateLoaded,
  generateDeveloperRegistrationGuide,
  getApprovedAdvancedTemplateIds,
} from '../../remotion/customRegistry';
import { WebsitePresentationComposition } from '../../remotion/WebsitePresentationComposition';
import {
  buildRemotionInputProps,
  calculateRemotionTimeline,
} from '../../remotion/types';
import { resolveTemplateTextTokens } from '../../lib/customTemplateRuntime';
import { AppErrorBoundary } from '../AppErrorBoundary';

const PLAYER_STYLE = { width: '100%', height: '100%', display: 'block' } as const;

const WIZARD_STEPS = [
  { id: 1, label: 'Select Package' },
  { id: 2, label: 'Validate' },
  { id: 3, label: 'Compatibility' },
  { id: 4, label: 'Preview & Review' },
  { id: 5, label: 'Map Assets' },
  { id: 6, label: 'Install' },
  { id: 7, label: 'Complete' },
] as const;

interface TemplateImportWizardModalProps {
  isOpen: boolean;
  project: MockupProject;
  videoState: VideoProjectState;
  existingTemplates: StoredCustomTemplate[];
  /** Optional pre-selected templateId when clicking "Update" on a specific custom template */
  updatingTemplateId?: string | null;
  onInstalled: (template: StoredCustomTemplate, applyImmediately: boolean) => void;
  onClose: () => void;
}

export function TemplateImportWizardModal({
  isOpen,
  project,
  videoState,
  existingTemplates,
  updatingTemplateId,
  onInstalled,
  onClose,
}: TemplateImportWizardModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<number>(1);
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [isValidating, setIsValidating] = useState(false);
  const [validation, setValidation] = useState<TemplateValidationReport | null>(null);
  const [developerApprovedChecked, setDeveloperApprovedChecked] = useState(false);
  const [selectedSourcePath, setSelectedSourcePath] = useState<string>('');
  const [duplicateStrategy, setDuplicateStrategy] = useState<'update' | 'clone'>('update');
  const [versionNote, setVersionNote] = useState('');
  const [isInstalling, setIsInstalling] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);
  const [installedTemplate, setInstalledTemplate] = useState<StoredCustomTemplate | null>(null);
  const [copiedGuide, setCopiedGuide] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setSelectedFileName('');
    setValidation(null);
    setDeveloperApprovedChecked(false);
    setSelectedSourcePath('');
    setDuplicateStrategy('update');
    setVersionNote('');
    setInstallError(null);
    setInstalledTemplate(null);
    setCopiedGuide(false);
  }, [isOpen, updatingTemplateId]);

  const assetBindings = useMemo(
    () => buildUniversalTemplateAssetBindings(project, videoState),
    [project, videoState]
  );

  const assetMapping = useMemo(() => {
    if (!validation?.parsed) return null;
    return evaluateTemplateAssetRequirements(validation.parsed.manifest, assetBindings);
  }, [validation, assetBindings]);

  const parsed = validation?.parsed || null;
  const isTypeB = parsed?.manifest.templateType === 'advanced-remotion';
  const isRegisteredTypeB = Boolean(isTypeB && validation?.compatibility.renderer.registeredInApp);

  // Preload registered Type B composition before Step 4 preview
  useEffect(() => {
    if (isRegisteredTypeB && parsed?.manifest.templateId) {
      void ensureApprovedAdvancedTemplateLoaded(parsed.manifest.templateId);
    }
  }, [isRegisteredTypeB, parsed?.manifest.templateId]);

  const previewPayload = useMemo(() => {
    if (!parsed) return null;
    const decorativeAsset = parsed.templateConfig.theme.decorativeSvgAssetPath
      ? parsed.assets.find((a) => a.path === parsed.templateConfig.theme.decorativeSvgAssetPath)
      : undefined;

    const runtimeCustom: ActiveCustomTemplateRuntimePayload = {
      templateId: parsed.manifest.templateId,
      name: parsed.manifest.name,
      version: parsed.manifest.version,
      templateType: parsed.manifest.templateType,
      compositionEntry: parsed.manifest.compositionEntry,
      approvedForExecution:
        parsed.manifest.templateType === 'declarative' ||
        (isRegisteredTypeB && developerApprovedChecked),
      registeredInApp: isRegisteredTypeB,
      theme: parsed.templateConfig.theme,
      animationConfig: parsed.animationConfig,
      customization: {},
      decorativeSvgDataUrl: decorativeAsset?.dataUrl,
    };

    const previewScenes = parsed.storyboard.scenes.map((s, idx) => ({
      id: s.id || `preview-${idx + 1}`,
      sceneNumber: idx + 1,
      name: s.name,
      component: s.component,
      durationSec: s.durationSec,
      websiteElements: [s.name],
      animationDescription: s.emphasisNote || s.name,
      overlayTitle: resolveTemplateTextTokens(s.overlayTitle, assetBindings),
      overlaySubtitle: resolveTemplateTextTokens(s.overlaySubtitle, assetBindings),
      deviceFocus: s.deviceFocus,
      cameraMovement: s.cameraMovement,
      transition: s.transition,
      easing: s.easing,
      backgroundStyle: s.backgroundStyle,
      sfxCue: s.sfxCue,
      renderEngine: 'deterministic' as const,
    }));

    const previewState: VideoProjectState = {
      ...videoState,
      stylePreset: parsed.templateConfig.theme.baseStylePreset || 'complete-creative-portfolio',
      scenes: previewScenes,
      motionSpeed: parsed.animationConfig.defaultMotionSpeed,
      animationIntensity: parsed.animationConfig.defaultAnimationIntensity,
      typographyStyle: parsed.animationConfig.defaultTypographyStyle,
      showDescriptions: parsed.animationConfig.showDescriptionsByDefault,
    };

    const inputProps = buildRemotionInputProps(project, previewState, {
      customTemplate: runtimeCustom,
    });
    const tl = calculateRemotionTimeline(previewScenes, 30, previewState.stylePreset);
    return {
      inputProps,
      totalFrames: tl.totalFrames,
    };
  }, [parsed, isRegisteredTypeB, developerApprovedChecked, assetBindings, videoState, project]);

  const developerGuide = useMemo(() => {
    if (!parsed || !isTypeB) return '';
    return generateDeveloperRegistrationGuide(parsed.manifest, parsed.sourceFiles);
  }, [parsed, isTypeB]);

  if (!isOpen) return null;

  const runValidation = async (data: Blob | Uint8Array | string, fileName: string) => {
    setIsValidating(true);
    setSelectedFileName(fileName);
    setInstallError(null);
    setDeveloperApprovedChecked(false);
    try {
      const report = await parseAndValidateMstpPackage(data, fileName, {
        existingTemplates: existingTemplates.map((t) => ({
          templateId: t.templateId,
          version: t.manifest.version,
        })),
        approvedRegistryIds: getApprovedAdvancedTemplateIds(),
      });
      setValidation(report);
      if (report.parsed?.sourceFiles?.length) {
        setSelectedSourcePath(report.parsed.sourceFiles[0].path);
      }
      setStep(2);
    } catch (err) {
      setValidation({
        ok: false,
        errors: [
          {
            severity: 'error',
            code: 'INVALID_JSON',
            message: err instanceof Error ? err.message : 'Unable to parse template package.',
          },
        ],
        warnings: [],
        securityFindings: [],
        compatibility: {
          status: 'incompatible',
          appVersionCompatible: false,
          remotionVersionCompatible: false,
          schemaCompatible: false,
          dependenciesValid: false,
          renderer: {
            webRendererCompatible: false,
            recommendedRenderer: 'native-local-remotion',
            registeredInApp: false,
            summary: 'Validation error',
            notes: [],
          },
        },
        parsed: null,
        isDuplicateId: false,
      });
      setStep(2);
    } finally {
      setIsValidating(false);
    }
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    await runValidation(file, file.name);
  };

  const handleLoadSample = async (sampleId: BuiltInSampleCustomTemplatePackage['id']) => {
    setIsValidating(true);
    try {
      const artifact = await buildSampleCustomTemplateArtifact(sampleId);
      await runValidation(artifact.data, artifact.fileName);
    } finally {
      setIsValidating(false);
    }
  };

  const handleInstall = async () => {
    if (!validation?.ok || !validation.parsed) return;
    setIsInstalling(true);
    setInstallError(null);
    try {
      let approval: DeveloperApprovalRecord | undefined;
      if (isTypeB) {
        approval = {
          approved: developerApprovedChecked,
          approvedAt: developerApprovedChecked ? Date.now() : undefined,
          approvedVersion: validation.parsed.manifest.version,
          sourceDigest: validation.parsed.sourceDigest || '',
          registeredInApp: validation.compatibility.renderer.registeredInApp,
          reviewerNote: validation.compatibility.renderer.registeredInApp
            ? 'Reviewed source & matched approved composition in customRegistry.ts'
            : 'Reviewed source; awaiting local registration in customRegistry.ts',
        };
      }

      const saved = await installCustomTemplatePackage(
        validation.parsed,
        validation.compatibility,
        {
          duplicateStrategy: validation.isDuplicateId ? duplicateStrategy : 'update',
          developerApproval: approval,
          versionNote: versionNote.trim() || undefined,
        }
      );
      setInstalledTemplate(saved);
      setStep(7);
      onInstalled(saved, false);
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : 'Failed to install custom template.');
    } finally {
      setIsInstalling(false);
    }
  };

  const canAdvanceFromStep = () => {
    if (step === 1) return Boolean(validation);
    if (step === 2) return Boolean(validation?.ok && validation.parsed);
    if (step === 3) return Boolean(validation?.ok && validation.parsed);
    if (step === 4) {
      if (isTypeB && !developerApprovedChecked) return false;
      return true;
    }
    if (step === 5) return true;
    return false;
  };

  const activeSourceFile = parsed?.sourceFiles.find((f) => f.path === selectedSourcePath);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import Custom Remotion Template Wizard"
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
            <div className="w-9 h-9 rounded-lg border border-blue-500/30 bg-blue-600/15 flex items-center justify-center shrink-0">
              <Upload className="w-4 h-4 text-blue-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-zinc-100">
                {updatingTemplateId
                  ? `Update Custom Template (${updatingTemplateId})`
                  : 'Import Custom Remotion Template (MSTP)'}
              </h2>
              <p className="text-xs text-zinc-400 truncate">
                7-step validated import for Type A Declarative (.json/.zip) &amp; Type B Advanced Remotion (.zip)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Import Wizard"
            className="p-2 rounded-lg border border-zinc-800 bg-[#17171E] text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* 7-Step Stepper */}
        <nav
          aria-label="Import wizard steps"
          className="shrink-0 px-5 py-2.5 border-b border-zinc-800/80 bg-[#0D0D12] flex items-center gap-1.5 overflow-x-auto"
        >
          {WIZARD_STEPS.map((s) => {
            const done = step > s.id;
            const current = step === s.id;
            return (
              <div
                key={s.id}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                  current
                    ? 'bg-blue-600 text-white'
                    : done
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'text-zinc-500 bg-zinc-900/60 border border-zinc-800/80'
                }`}
              >
                <span className="font-mono text-[10px]">
                  {done ? '✓' : s.id}
                </span>
                <span>{s.label}</span>
              </div>
            );
          })}
        </nav>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* STEP 1: Select JSON or ZIP Package */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="rounded-xl border-2 border-dashed border-zinc-700/90 bg-[#121218] p-7 text-center space-y-3">
                <div className="w-12 h-12 rounded-xl border border-zinc-700 bg-[#181822] mx-auto flex items-center justify-center">
                  <FileArchive className="w-6 h-6 text-blue-400" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Select an MSTP Template Package (.zip or .json)
                  </h3>
                  <p className="text-xs text-zinc-400 max-w-lg mx-auto">
                    Import templates created with Claude, Codex, Gemini, Antigravity, or exported from Mockup Studio. All files are schema-validated and security-scanned before preview or install.
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.zip,application/json,application/zip"
                  aria-label="Choose MSTP JSON or ZIP template file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    void handleFileChange(f);
                    e.target.value = '';
                  }}
                />
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={isValidating}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    {isValidating ? 'Validating Package…' : 'Choose .zip or .json Package'}
                  </button>
                </div>
                <p className="text-[11px] font-mono text-zinc-500">
                  Max 25 MB archive · Zero arbitrary JS execution · Automatic SVG sanitization
                </p>
              </div>

              {/* 3 Ready-to-Import Reference Custom Templates */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Or Import a Reference Custom Template (3 Formats)
                  </h3>
                  <span className="text-[11px] text-zinc-500">
                    Runs through the full MSTP validator &amp; wizard
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {SAMPLE_CUSTOM_TEMPLATES.map((sample) => (
                    <div
                      key={sample.id}
                      className="rounded-xl border border-zinc-800 bg-[#121218] p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-mono uppercase tracking-wider text-blue-400">
                            {sample.badge}
                          </span>
                          {sample.format === 'json' ? (
                            <FileJson className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                          ) : (
                            <FileArchive className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                          )}
                        </div>
                        <div className="text-xs font-semibold text-zinc-100">{sample.label}</div>
                        <p className="text-[11px] text-zinc-400 leading-relaxed">{sample.summary}</p>
                      </div>
                      <button
                        type="button"
                        disabled={isValidating}
                        onClick={() => void handleLoadSample(sample.id)}
                        className="w-full px-3 py-1.5 rounded-lg border border-zinc-700 bg-[#1A1A22] hover:border-blue-500 hover:text-white text-zinc-200 text-xs font-medium cursor-pointer transition-colors"
                      >
                        Load &amp; Validate Sample
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Manifest & Security Validation */}
          {step === 2 && validation && (
            <div className="space-y-4">
              <div
                className={`rounded-xl border p-4 flex items-start gap-3 ${
                  validation.ok
                    ? 'border-emerald-500/35 bg-emerald-500/10'
                    : 'border-red-500/40 bg-red-500/10'
                }`}
              >
                {validation.ok ? (
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm font-semibold text-zinc-100">
                    {validation.ok
                      ? `Package "${selectedFileName}" Passed MSTP Security & Schema Validation`
                      : `Package "${selectedFileName}" Failed Validation`}
                  </h3>
                  <p className="text-xs text-zinc-300">
                    {validation.ok && parsed
                      ? `${parsed.manifest.name} v${parsed.manifest.version} (${parsed.manifest.templateType === 'declarative' ? 'Type A · Declarative' : 'Type B · Advanced Remotion'}) · ${(parsed.packageSizeBytes / 1024).toFixed(1)} KB`
                      : 'Resolve the blocking errors below and re-import the package.'}
                  </p>
                </div>
              </div>

              {validation.errors.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-red-300 uppercase tracking-wider">
                    Blocking Errors ({validation.errors.length})
                  </h4>
                  {validation.errors.map((err, idx) => (
                    <div
                      key={`err-${idx}`}
                      className="rounded-lg border border-red-500/30 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <span className="font-mono text-[10px] text-red-300 mr-2">[{err.code}]</span>
                        <span>{err.message}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {validation.warnings.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-amber-300 uppercase tracking-wider">
                    Notices &amp; Warnings ({validation.warnings.length})
                  </h4>
                  {validation.warnings.map((warn, idx) => (
                    <div
                      key={`warn-${idx}`}
                      className="rounded-lg border border-amber-500/30 bg-amber-950/25 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <span className="font-mono text-[10px] text-amber-300 mr-2">[{warn.code}]</span>
                        <span>{warn.message}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {parsed && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-lg border border-zinc-800 bg-[#121218] p-3">
                    <div className="text-[10px] uppercase text-zinc-500 font-mono">Template ID</div>
                    <div className="font-mono text-zinc-100 truncate mt-1">{parsed.manifest.templateId}</div>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-[#121218] p-3">
                    <div className="text-[10px] uppercase text-zinc-500 font-mono">Schema</div>
                    <div className="font-mono text-emerald-300 mt-1">MSTP v{parsed.manifest.schemaVersion}</div>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-[#121218] p-3">
                    <div className="text-[10px] uppercase text-zinc-500 font-mono">Scenes</div>
                    <div className="font-mono text-zinc-100 mt-1">{parsed.storyboard.scenes.length} scenes</div>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-[#121218] p-3">
                    <div className="text-[10px] uppercase text-zinc-500 font-mono">Bundled Assets</div>
                    <div className="font-mono text-zinc-100 mt-1">
                      {parsed.assets.length} asset{parsed.assets.length === 1 ? '' : 's'}
                      {parsed.sourceFiles.length > 0 ? ` · ${parsed.sourceFiles.length} src` : ''}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: Details, Dependencies, Required Assets & Compatibility */}
          {step === 3 && validation && parsed && (
            <div className="space-y-4">
              <div className="rounded-xl border border-zinc-800 bg-[#121218] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100">{parsed.manifest.name}</h3>
                    <p className="text-xs text-zinc-400">
                      by {parsed.manifest.author} · v{parsed.manifest.version} · {parsed.manifest.category}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] px-2.5 py-1 rounded-md border border-zinc-700 bg-[#1A1A22] text-zinc-200">
                    {parsed.manifest.defaultDurationSec}s · {parsed.manifest.defaultResolution} · {parsed.manifest.defaultFps} FPS
                  </span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">{parsed.manifest.description}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Compatibility Matrix */}
                <div className="rounded-xl border border-zinc-800 bg-[#121218] p-4 space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Compatibility &amp; Renderer
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">App Version ({parsed.manifest.compatibleAppVersions})</span>
                      <span className="text-emerald-400 font-mono">Compatible</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Remotion ({parsed.manifest.compatibleRemotionVersions})</span>
                      <span className="text-emerald-400 font-mono">Compatible</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Aspect Ratios</span>
                      <span className="text-zinc-200 font-mono">
                        {parsed.manifest.supportedAspectRatios.join(' · ')}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-zinc-800/80">
                      <div className="text-[11px] font-medium text-blue-300">
                        {validation.compatibility.renderer.summary}
                      </div>
                      {validation.compatibility.renderer.notes.map((note, idx) => (
                        <p key={idx} className="text-[11px] text-zinc-400 mt-1">
                          {note}
                        </p>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Dependencies & Customizable Properties */}
                <div className="rounded-xl border border-zinc-800 bg-[#121218] p-4 space-y-3">
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                      Verified Dependencies ({parsed.manifest.dependencies.length})
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {parsed.manifest.dependencies.map((dep) => (
                        <span
                          key={dep}
                          className="font-mono text-[11px] px-2 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        >
                          {dep}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                      Customizable Controls ({parsed.manifest.customizableProperties.length})
                    </h4>
                    <div className="text-[11px] font-mono text-zinc-300 leading-relaxed">
                      {parsed.manifest.customizableProperties.join(' · ') || 'Fixed template layout'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Safe Live Preview + Developer Source Review Gate for Type B */}
          {step === 4 && validation && parsed && previewPayload && (
            <div className="space-y-4">
              {isTypeB && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Code2 className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1 min-w-0 flex-1">
                      <h3 className="text-xs font-semibold text-amber-200">
                        Type B Advanced Remotion Code Review Required
                      </h3>
                      <p className="text-[11px] text-amber-100/80 leading-relaxed">
                        {isRegisteredTypeB
                          ? 'This template matches a developer-approved composition compiled in src/remotion/customRegistry.ts. Inspect the source code below and confirm explicit approval to enable full Type B execution.'
                          : 'Mockup Studio never executes untrusted TSX via eval() or new Function(). Inspect the source below, approve storage in My Custom Templates, and follow the Developer Registration Guide to compile it into src/remotion/customRegistry.ts. Safe declarative preview is shown below in the meantime.'}
                      </p>
                      <div className="text-[10px] font-mono text-zinc-400">
                        Source SHA-256: {parsed.sourceDigest?.slice(0, 24)}… · Static Scan: 0 blocking security findings
                      </div>
                    </div>
                  </div>

                  {/* Source Inspector */}
                  {parsed.sourceFiles.length > 0 && (
                    <div className="rounded-lg border border-zinc-800 bg-[#09090D] overflow-hidden">
                      <div className="px-3 py-1.5 border-b border-zinc-800 flex items-center gap-2 overflow-x-auto bg-[#111118]">
                        {parsed.sourceFiles.map((sf) => (
                          <button
                            key={sf.path}
                            type="button"
                            onClick={() => setSelectedSourcePath(sf.path)}
                            className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                              selectedSourcePath === sf.path
                                ? 'bg-blue-600 text-white'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {sf.path}
                          </button>
                        ))}
                      </div>
                      <pre className="p-3 text-[11px] font-mono text-zinc-300 overflow-x-auto max-h-44 leading-relaxed">
                        {activeSourceFile?.content || ''}
                      </pre>
                    </div>
                  )}

                  {!isRegisteredTypeB && developerGuide && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-zinc-400">
                        Need to compile this Type B template locally?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(developerGuide);
                          setCopiedGuide(true);
                          setTimeout(() => setCopiedGuide(false), 2000);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-zinc-700 bg-[#171720] hover:bg-zinc-800 text-zinc-200 text-[11px] font-medium cursor-pointer"
                      >
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        {copiedGuide ? 'Copied Registration Guide!' : 'Copy Developer Registration Guide'}
                      </button>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-xs text-amber-100 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={developerApprovedChecked}
                      onChange={(e) => setDeveloperApprovedChecked(e.target.checked)}
                      className="rounded border-zinc-600 accent-blue-600"
                    />
                    I have inspected the source code and static security scan, and explicitly approve installing this Type B template.
                  </label>
                </div>
              )}

              {/* Live Safe Remotion Player Preview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                    Safe Remotion Live Preview — Bound to "{project.name}"
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500">
                    {isTypeB && isRegisteredTypeB && developerApprovedChecked
                      ? 'Executing Approved Type B Composition'
                      : 'Safe Declarative Composition Preview'}
                  </span>
                </div>
                <div className="aspect-video w-full rounded-xl border border-zinc-800 bg-black overflow-hidden">
                  <AppErrorBoundary compact scopeLabel={`${parsed.manifest.name} Preview`}>
                    <Player
                      component={WebsitePresentationComposition}
                      inputProps={previewPayload.inputProps}
                      durationInFrames={previewPayload.totalFrames}
                      fps={30}
                      compositionWidth={1280}
                      compositionHeight={720}
                      style={PLAYER_STYLE}
                      controls
                      loop
                      acknowledgeRemotionLicense
                    />
                  </AppErrorBoundary>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Map Website Project Assets */}
          {step === 5 && parsed && assetMapping && (
            <div className="space-y-4">
              <div className="rounded-xl border border-zinc-800 bg-[#121218] p-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Universal Website Asset Mapping — "{project.name}"
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Mockup Studio automatically binds this template to your selected website project. Missing optional screenshots degrade gracefully without inventing fake websites.
                  </p>
                </div>
                <span
                  className={`font-mono text-xs px-2.5 py-1 rounded-md border shrink-0 ${
                    assetMapping.allRequiredSatisfied
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                      : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {assetMapping.allRequiredSatisfied
                    ? 'All Required Assets Ready'
                    : `${assetMapping.missingRequired.length} Required Missing`}
                </span>
              </div>

              <div className="divide-y divide-zinc-800/80 rounded-xl border border-zinc-800 bg-[#111117] overflow-hidden">
                {assetMapping.entries.map((entry) => (
                  <div key={entry.key} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-zinc-100">{entry.label}</span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          ({entry.required ? 'required' : 'optional'})
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate mt-0.5">{entry.detail}</div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-[11px] shrink-0 ${
                        entry.available
                          ? 'text-emerald-400'
                          : entry.required
                            ? 'text-amber-300'
                            : 'text-zinc-500'
                      }`}
                    >
                      {entry.available ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Bound
                        </>
                      ) : entry.required ? (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          Capture Recommended
                        </>
                      ) : (
                        'Optional · Graceful Fallback'
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STEP 6: Install Options & Duplicate/Version Handling */}
          {step === 6 && validation && parsed && (
            <div className="space-y-4">
              <div className="rounded-xl border border-zinc-800 bg-[#121218] p-4 space-y-3">
                <div className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4 text-blue-400" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Ready to Install "{parsed.manifest.name}" v{parsed.manifest.version}
                  </h3>
                </div>
                <p className="text-xs text-zinc-400">
                  The validated package, storyboard, local assets, and version snapshot will be saved to your browser&apos;s IndexedDB custom template library.
                </p>

                {validation.isDuplicateId && (
                  <div className="rounded-lg border border-amber-500/35 bg-amber-950/20 p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-amber-200">
                      Template ID &quot;{parsed.manifest.templateId}&quot; is already installed (v{validation.existingVersion})
                    </div>
                    <div className="space-y-2 text-xs text-zinc-200">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="duplicateStrategy"
                          checked={duplicateStrategy === 'update'}
                          onChange={() => setDuplicateStrategy('update')}
                          className="accent-blue-600"
                        />
                        Update existing template to v{parsed.manifest.version} (archives v{validation.existingVersion} in Version History)
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="duplicateStrategy"
                          checked={duplicateStrategy === 'clone'}
                          onChange={() => setDuplicateStrategy('clone')}
                          className="accent-blue-600"
                        />
                        Install as a separate copy with a new unique Template ID
                      </label>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="mstp-version-note" className="block text-xs text-zinc-300 font-medium">
                    Version Note (optional)
                  </label>
                  <input
                    id="mstp-version-note"
                    type="text"
                    value={versionNote}
                    onChange={(e) => setVersionNote(e.target.value)}
                    placeholder="e.g. Imported refined Swiss pacing from Claude"
                    className="w-full rounded-lg border border-zinc-800 bg-[#181822] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
                  />
                </div>

                {installError && (
                  <div className="rounded-lg border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-200">
                    {installError}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 7: Saved to My Custom Templates */}
          {step === 7 && installedTemplate && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-400/40 mx-auto flex items-center justify-center">
                <Check className="w-6 h-6 text-emerald-300" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-zinc-100">
                  Saved to &quot;My Custom Templates&quot;
                </h3>
                <p className="text-xs text-zinc-300 max-w-md mx-auto">
                  &quot;{installedTemplate.manifest.name}&quot; (v{installedTemplate.manifest.version}) is now stored locally in IndexedDB and ready to use with any website project.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onInstalled(installedTemplate, true);
                    onClose();
                  }}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Apply to &quot;{project.name}&quot; Now
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-zinc-700 bg-[#171720] hover:bg-zinc-800 text-zinc-200 text-xs font-medium cursor-pointer"
                >
                  Back to My Custom Templates
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        {step < 7 && (
          <div className="shrink-0 px-5 py-3.5 border-t border-zinc-800 bg-[#101016] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                if (step === 1) onClose();
                else setStep((s) => Math.max(1, s - 1));
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-[#171720] hover:bg-zinc-800 text-zinc-300 text-xs font-medium cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              {step === 1 ? 'Cancel' : 'Back'}
            </button>

            <div className="flex items-center gap-2">
              {step === 2 && !validation?.ok && (
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-3.5 py-1.5 rounded-lg border border-zinc-700 bg-[#1A1A24] text-zinc-200 text-xs font-medium cursor-pointer"
                >
                  Choose Another File
                </button>
              )}

              {step < 6 ? (
                <button
                  type="button"
                  disabled={!canAdvanceFromStep()}
                  onClick={() => setStep((s) => Math.min(6, s + 1))}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Continue
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isInstalling || !validation?.ok}
                  onClick={() => void handleInstall()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  {isInstalling ? 'Installing…' : 'Install & Save Template'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
