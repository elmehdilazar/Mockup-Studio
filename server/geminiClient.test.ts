import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OMNI_API_VERSION,
  OMNI_INTERACTIONS_ENDPOINT,
  OMNI_MODEL_INFO_ENDPOINT,
  OMNI_VIDEO_MODEL,
  classifyProviderError,
  createServerOmniInteractionsClient,
  extractVideoPartFromInteraction,
  redactSecrets,
  verifyGeminiOmniAccess,
} from './geminiClient';

test('Gemini Omni Interactions client targets v1beta/interactions (never v1/interactions)', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const origFetch = globalThis.fetch;
  const seenUrls: string[] = [];

  process.env.GEMINI_API_KEY = 'test-fake-key-for-url-routing-check';
  globalThis.fetch = (async (req: RequestInfo | URL) => {
    const url = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url;
    seenUrls.push(url);
    return new Response(
      JSON.stringify({ error: { code: 499, message: 'intercepted in unit test' } }),
      { status: 499, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const client = createServerOmniInteractionsClient();
    assert.ok(client, 'Client should initialize when GEMINI_API_KEY is present');

    await (client as unknown as {
      interactions: { create: (req: Record<string, unknown>) => Promise<unknown> };
    }).interactions
      .create({
        model: OMNI_VIDEO_MODEL,
        api_version: OMNI_API_VERSION,
        input: 'Smooth cinematic website interface reveal',
        response_format: { type: 'video', aspect_ratio: '16:9', duration: '6s', resolution: '720p' },
      })
      .catch(() => {});

    assert.ok(seenUrls.length >= 1, 'Expected at least one outgoing fetch request');
    assert.equal(
      seenUrls[0],
      OMNI_INTERACTIONS_ENDPOINT,
      `Expected ${OMNI_INTERACTIONS_ENDPOINT}, got ${seenUrls[0]}`
    );
    assert.ok(
      !seenUrls[0].includes('/v1/interactions'),
      'Must never route gemini-omni-1.2-flash to /v1/interactions'
    );
  } finally {
    globalThis.fetch = origFetch;
    if (prevKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevKey;
    }
  }
});

test('classifyProviderError handles 400, 401, 402, 403, 404, 429, 500, and 503 individually', () => {
  const cases: Array<{ status: number; expectedCode: string; retryable: boolean }> = [
    { status: 400, expectedCode: 'INVALID_REQUEST', retryable: false },
    { status: 401, expectedCode: 'UNAUTHORIZED', retryable: false },
    { status: 402, expectedCode: 'INSUFFICIENT_CREDITS', retryable: false },
    { status: 403, expectedCode: 'PERMISSION_DENIED', retryable: false },
    { status: 404, expectedCode: 'MODEL_OR_ENDPOINT_NOT_FOUND', retryable: false },
    { status: 429, expectedCode: 'RATE_LIMIT_OR_QUOTA_EXCEEDED', retryable: false },
    { status: 500, expectedCode: 'PROVIDER_TEMPORARY_FAILURE', retryable: true },
    { status: 503, expectedCode: 'PROVIDER_TEMPORARY_FAILURE', retryable: true },
  ];

  for (const tc of cases) {
    const err = Object.assign(new Error(`Synthetic provider error ${tc.status}`), {
      status: tc.status,
    });
    const classified = classifyProviderError(err, OMNI_INTERACTIONS_ENDPOINT);
    assert.equal(classified.statusCode, tc.status);
    assert.equal(classified.code, tc.expectedCode);
    assert.equal(classified.retryable, tc.retryable);
    assert.ok(classified.troubleshooting.length > 20);
    assert.equal(classified.detail.apiVersion, 'v1beta');
  }
});

test('redactSecrets strips API keys and query parameters cleanly', () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'AIzaSyFakeExampleSecretKey1234567890';
  try {
    const redacted = redactSecrets(
      'GET https://generativelanguage.googleapis.com/v1beta/models?key=AIzaSyFakeExampleSecretKey1234567890 failed with AIzaSyFakeExampleSecretKey1234567890'
    );
    assert.ok(!redacted.includes('AIzaSyFakeExampleSecretKey1234567890'));
    assert.ok(redacted.includes('[REDACTED_KEY]'));
  } finally {
    if (prevKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevKey;
    }
  }
});

test('extractVideoPartFromInteraction reads output_video, steps, and outputs schemas', () => {
  const fromDirect = extractVideoPartFromInteraction({
    id: 'int-1',
    output_video: { data: 'AAAA', mime_type: 'video/mp4' },
  });
  assert.equal(fromDirect?.data, 'AAAA');
  assert.equal(fromDirect?.mime_type, 'video/mp4');

  const fromSteps = extractVideoPartFromInteraction({
    id: 'int-2',
    steps: [
      {
        type: 'model_output',
        content: [{ type: 'video', uri: 'https://example.com/v.mp4', mime_type: 'video/mp4' }],
      },
    ],
  });
  assert.equal(fromSteps?.uri, 'https://example.com/v.mp4');

  const fromOutputs = extractVideoPartFromInteraction({
    id: 'int-3',
    outputs: [{ type: 'video', data: 'BBBB', mime_type: 'video/webm' }],
  });
  assert.equal(fromOutputs?.data, 'BBBB');
  assert.equal(fromOutputs?.mime_type, 'video/webm');
});

test('verifyGeminiOmniAccess probes v1beta model endpoint without exposing API key', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const origFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedHeaderKey = '';

  process.env.GEMINI_API_KEY = 'AIzaSyTestVerifyKeyOnly0000000000000';
  globalThis.fetch = (async (req: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url;
    const headers = new Headers(init?.headers);
    capturedHeaderKey = headers.get('x-goog-api-key') || '';
    return new Response(
      JSON.stringify({
        name: `models/${OMNI_VIDEO_MODEL}`,
        displayName: 'Gemini Omni 1.2 Flash',
        version: '1.2',
        supportedGenerationMethods: ['createInteraction'],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const diag = await verifyGeminiOmniAccess();
    assert.equal(capturedUrl, OMNI_MODEL_INFO_ENDPOINT);
    assert.equal(capturedHeaderKey, 'AIzaSyTestVerifyKeyOnly0000000000000');
    assert.equal(diag.apiVersion, 'v1beta');
    assert.equal(diag.authStatus, 'authenticated');
    assert.equal(diag.accessStatus, 'accessible');
    assert.equal(diag.lastError, null);
    assert.ok(
      !JSON.stringify(diag).includes('AIzaSyTestVerifyKeyOnly0000000000000'),
      'Diagnostics must never expose the API key'
    );
  } finally {
    globalThis.fetch = origFetch;
    if (prevKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevKey;
    }
  }
});
