# Mockup Studio

Universal online website mockup generator built with React, TypeScript, Tailwind CSS, Konva (`react-konva`), Express, and Playwright Headless Chromium.

## Core Capabilities

- **Universal URL Capture**: Captures independent responsive screenshots at Desktop (`1920×1080`), Laptop (`1440×900`), Tablet (`768×1024`), and Smartphone (`390×844`) viewports with configurable dimensions, render delay, and full-page capture.
- **SSRF & Network Security**: Validates `http://` and `https://` URLs, resolves DNS, blocks private/loopback/CGNAT/link-local/cloud metadata IPs (`169.254.169.254`, `127.0.0.1`, `10.x`, `192.168.x`, `::1`, `metadata.google.internal`), revalidates every redirect and subrequest inside an isolated Playwright `BrowserContext`, and applies per-IP rate limiting and concurrency caps.
- **Manual Screenshot Upload**: Drag-and-drop or file picker support for PNG, JPEG, and WebP screenshots per device, working completely offline or when a target website blocks automated access.
- **15 Studio Templates & Interactive Canvas**: Vector-rendered Desktop, Laptop, Tablet, and Smartphone frames with curved screen clipping masks, drag-and-drop, proportional resize, rotation, alignment snap guides, layer ordering, frame finishes (`Silver`, `Space Black`, `Titanium`), screen crop/pan controls, and undo/redo.
- **High-Resolution Export**: Native-resolution export engine supporting `PNG` (including transparent background), `JPEG`, and `WebP` at `720p`, `1080p`, `1440p`, `4K (3840×2160)`, or custom dimensions across `16:9`, `4:3`, `1:1`, and `9:16` aspect ratios.
- **Multi-Project Persistence**: Local browser IndexedDB storage (`mockup-studio-db`) persisting multiple website projects, screenshots, transforms, and backgrounds across reloads.

## Environment Variables

Mockup Studio runs out of the box inside Google AI Studio Build Mode and local development using the built-in Express + Vite full-stack server (`server.ts`) on the same origin (`/api/capture`). **No manual environment variables are required for website screenshot capture, PDF/ZIP export, or deterministic video rendering.**

See `.env.example` for optional overrides:

- `GEMINI_API_KEY` — Optional server-side API key (only needed for AI storyboard generation or paid Google Veo clips; never exposed via `VITE_*`).
- `PORT` — Optional HTTP server port (default `3000`).
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` — Optional path to Chromium binary (auto-detected when unset).
- `CAPTURE_MAX_CONCURRENCY` — Optional max simultaneous Chromium capture jobs (default `2`).
- `CAPTURE_RATE_LIMIT_PER_MIN` — Optional max capture requests per client IP per minute (default `10`).
- `CAPTURE_TIMEOUT_MS` — Optional per-viewport navigation/render timeout in milliseconds (default `60000`).
- `VITE_CAPTURE_API_BASE_URL` — Optional public origin of a separately deployed capture backend (leave unset to use relative same-origin `/api/capture`; never store secrets in `VITE_*`).

## Local Development

```bash
npm install
npm run dev
```

Run unit tests and typecheck:

```bash
npm test
npm run lint
```

## Production Build & Google Cloud Run Deployment

Build and run locally:

```bash
npm run build
npm run start
```

Deploy to Google Cloud Run (with Chromium bundled via `Dockerfile`):

```bash
gcloud run deploy mockup-studio \
  --source . \
  --region europe-west3 \
  --port 3000 \
  --memory 2Gi \
  --cpu 2 \
  --allow-unauthenticated
```
