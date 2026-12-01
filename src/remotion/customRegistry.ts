import type React from 'react';
import type { TemplateManifest, TemplateSourceFile } from '../types/customTemplate';
import {
  ArchitecturalMotionComposition,
  type ApprovedAdvancedTemplateProps,
} from './customTemplates/ArchitecturalMotionComposition';

export interface ApprovedAdvancedTemplateRegistryEntry {
  templateId: string;
  name: string;
  approvedVersion: string;
  compositionEntry: string;
  webRendererCompatible: boolean;
  /** Lazy loader for on-demand initialization (keeps startup fast) */
  loadComponent: () => Promise<React.ComponentType<ApprovedAdvancedTemplateProps>>;
}

// In-memory resolved component cache populated on demand when a Type B template is previewed or rendered
const resolvedComponentCache = new Map<
  string,
  React.ComponentType<ApprovedAdvancedTemplateProps>
>();

/**
 * Approved Advanced Remotion Template Registry (Type B).
 *
 * SECURITY MODEL:
 * Mockup Studio NEVER executes untrusted imported TSX/JS via eval() or new Function().
 * Advanced Remotion templates created by AI assistants (Claude, Codex, Gemini, Antigravity)
 * are inspected, security-scanned, and explicitly registered here by a developer before
 * executing custom Remotion code inside <Player> and renderMediaOnWeb().
 */
export const APPROVED_ADVANCED_TEMPLATE_REGISTRY: Record<
  string,
  ApprovedAdvancedTemplateRegistryEntry
> = {
  'custom-architectural-motion-v1': {
    templateId: 'custom-architectural-motion-v1',
    name: 'Advanced Architectural Motion Design',
    approvedVersion: '1.0.0',
    compositionEntry: 'src/Composition.tsx',
    webRendererCompatible: true,
    loadComponent: async () => ArchitecturalMotionComposition,
  },
};

export function getApprovedAdvancedTemplateIds(): string[] {
  return Object.keys(APPROVED_ADVANCED_TEMPLATE_REGISTRY);
}

export function isAdvancedTemplateRegistered(templateId: string): boolean {
  return Boolean(APPROVED_ADVANCED_TEMPLATE_REGISTRY[templateId]);
}

export function getApprovedAdvancedTemplateEntry(
  templateId: string
): ApprovedAdvancedTemplateRegistryEntry | null {
  return APPROVED_ADVANCED_TEMPLATE_REGISTRY[templateId] || null;
}

/**
 * Loads an approved Type B component on demand and caches it for synchronous Remotion rendering.
 */
export async function ensureApprovedAdvancedTemplateLoaded(
  templateId: string
): Promise<React.ComponentType<ApprovedAdvancedTemplateProps> | null> {
  const cached = resolvedComponentCache.get(templateId);
  if (cached) return cached;
  const entry = APPROVED_ADVANCED_TEMPLATE_REGISTRY[templateId];
  if (!entry) return null;
  const comp = await entry.loadComponent();
  resolvedComponentCache.set(templateId, comp);
  return comp;
}

/**
 * Synchronous lookup used inside Remotion compositions after preloading (or immediate fallback for built-in approved entries).
 */
export function getLoadedApprovedAdvancedTemplate(
  templateId: string
): React.ComponentType<ApprovedAdvancedTemplateProps> | null {
  const cached = resolvedComponentCache.get(templateId);
  if (cached) return cached;
  if (templateId === 'custom-architectural-motion-v1') {
    resolvedComponentCache.set(templateId, ArchitecturalMotionComposition);
    return ArchitecturalMotionComposition;
  }
  return null;
}

/**
 * Generates clear, developer-assisted local installation instructions and registry snippet
 * for a newly imported Type B Advanced Remotion package that is not yet compiled into the app.
 */
export function generateDeveloperRegistrationGuide(
  manifest: TemplateManifest,
  sourceFiles: TemplateSourceFile[]
): string {
  const safeFolder = manifest.templateId.replace(/[^a-z0-9-_]/gi, '-');
  const exportName =
    manifest.name
      .replace(/[^a-zA-Z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join('') + 'Composition';

  const fileList = sourceFiles.map((f) => `- src/remotion/customTemplates/${safeFolder}/${f.path.replace(/^src\//, '')}`).join('\n');

  return [
    `# Developer Registration Guide — ${manifest.name} (${manifest.templateId} v${manifest.version})`,
    '',
    'For security, Mockup Studio never executes arbitrary imported TSX with eval() or new Function().',
    'Follow these 3 steps after reviewing the static security scan and source files:',
    '',
    '1. Copy the reviewed source files into:',
    fileList || `- src/remotion/customTemplates/${safeFolder}/Composition.tsx`,
    '',
    '2. Register the composition in `src/remotion/customRegistry.ts`:',
    '```ts',
    `'${manifest.templateId}': {`,
    `  templateId: '${manifest.templateId}',`,
    `  name: '${manifest.name.replace(/'/g, "\\'")}',`,
    `  approvedVersion: '${manifest.version}',`,
    `  compositionEntry: '${manifest.compositionEntry}',`,
    `  webRendererCompatible: ${manifest.rendererCompatibility?.webRenderer !== false ? 'true' : 'false'},`,
    `  loadComponent: async () => (await import('./customTemplates/${safeFolder}/Composition')).${exportName},`,
    `},`,
    '```',
    '',
    '3. Rebuild the app (`npm run build`). Once registered, this template will run natively in both Remotion Player and Remotion Web Renderer.',
  ].join('\n');
}
