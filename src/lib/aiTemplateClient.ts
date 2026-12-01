import type {
  AiGeneratedTemplateBundle,
  AiTemplateGenerationSettings,
  AiTemplateGeneratorStatus,
  AiTemplateRefinementScope,
  DeclarativeTemplateConfig,
  TemplateAnimationConfig,
  TemplateManifest,
  TemplateStoryboardDefinition,
} from '../types/customTemplate';

export interface AiTemplateApiErrorPayload {
  error?: string;
  code?: string;
  validationErrors?: Array<{ code: string; field?: string; message: string }>;
}

export class AiTemplateClientError extends Error {
  status: number;
  code: string;
  validationErrors?: Array<{ code: string; field?: string; message: string }>;

  constructor(
    message: string,
    status: number,
    code = 'AI_TEMPLATE_ERROR',
    validationErrors?: Array<{ code: string; field?: string; message: string }>
  ) {
    super(message);
    this.name = 'AiTemplateClientError';
    this.status = status;
    this.code = code;
    this.validationErrors = validationErrors;
  }
}

async function handleApiResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? ((await res.json()) as T & AiTemplateApiErrorPayload)
    : null;

  if (!res.ok) {
    const message =
      data?.error ||
      `AI Template Generator request failed (HTTP ${res.status}).`;
    throw new AiTemplateClientError(
      message,
      res.status,
      data?.code || 'AI_TEMPLATE_HTTP_ERROR',
      data?.validationErrors
    );
  }

  if (!data) {
    throw new AiTemplateClientError(
      'Received unexpected empty response from AI Template Generator.',
      502,
      'EMPTY_RESPONSE'
    );
  }
  return data;
}

export async function fetchAiTemplateGeneratorStatus(): Promise<AiTemplateGeneratorStatus> {
  const res = await fetch('/api/templates/ai-status', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  return handleApiResponse<AiTemplateGeneratorStatus>(res);
}

export async function generateAiTemplateApi(
  settings: AiTemplateGenerationSettings
): Promise<{ bundle: AiGeneratedTemplateBundle; model: string }> {
  const res = await fetch('/api/templates/ai-generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ settings }),
  });
  return handleApiResponse<{ bundle: AiGeneratedTemplateBundle; model: string }>(res);
}

export async function generateAiTemplateVariationsApi(
  settings: AiTemplateGenerationSettings,
  count = 3
): Promise<{ variations: AiGeneratedTemplateBundle[]; model: string }> {
  const res = await fetch('/api/templates/ai-variations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ settings, count }),
  });
  return handleApiResponse<{ variations: AiGeneratedTemplateBundle[]; model: string }>(res);
}

export async function refineAiTemplateApi(params: {
  currentBundle: {
    manifest: TemplateManifest;
    templateConfig: DeclarativeTemplateConfig;
    storyboard: TemplateStoryboardDefinition;
    animationConfig: TemplateAnimationConfig;
    readmeMarkdown?: string;
  };
  instruction: string;
  scope: AiTemplateRefinementScope;
  targetSceneId?: string;
  settings: AiTemplateGenerationSettings;
}): Promise<{ bundle: AiGeneratedTemplateBundle; model: string }> {
  const res = await fetch('/api/templates/ai-refine', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  return handleApiResponse<{ bundle: AiGeneratedTemplateBundle; model: string }>(res);
}

export async function regenerateAiTemplateSceneApi(params: {
  currentBundle: {
    manifest: TemplateManifest;
    templateConfig: DeclarativeTemplateConfig;
    storyboard: TemplateStoryboardDefinition;
    animationConfig: TemplateAnimationConfig;
    readmeMarkdown?: string;
  };
  sceneId: string;
  instruction?: string;
  settings: AiTemplateGenerationSettings;
}): Promise<{ bundle: AiGeneratedTemplateBundle; model: string }> {
  const res = await fetch('/api/templates/ai-regenerate-scene', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
  });
  return handleApiResponse<{ bundle: AiGeneratedTemplateBundle; model: string }>(res);
}
