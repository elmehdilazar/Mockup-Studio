# Mockup Studio — Custom Remotion Video Templates Guide (`MSTP v1.0.0`)

Mockup Studio supports portable, schema-validated **Custom Remotion Video Templates** (`MSTP` — *Mockup Studio Template Package*) alongside its 21 built-in video templates. You can author new creative templates using external AI coding assistants such as **Claude, Codex, Gemini, or Antigravity**, export them as `.mstp.json` or `.mstp.zip` packages, import them into **My Custom Templates**, customize them visually, preview them live in the Remotion Player, render high-quality MP4 videos, and reuse them across **any** website project.

---

## 1. Template Formats

Mockup Studio supports two clearly separated package types:

### Type A — Declarative Template Package (Recommended for AI Assistants)
- **Files**: Single `.mstp.json` (or `.json`) file, or a `.mstp.zip` archive containing `manifest.json`, `template.json`, optional `storyboard.json`, optional `animations.json`, and optional local sanitized static assets (`.svg`, `.png`, `.jpg`, `.webp`).
- **Execution**: **Zero arbitrary JavaScript execution.** Runs deterministically through Mockup Studio's built-in Remotion motion engine (`18` motion components, `10` camera styles, `12` transitions, `21` base visual styles) with custom theme, accent/background/typography overrides, customizable property controls, and sanitized local SVG/image overlays.
- **Best for**: Fast AI generation, instant safe import, live visual customization, and sharing across teams.

### Type B — Advanced Remotion Template Package (Developer Review Required)
- **Files**: `.mstp.zip` containing `manifest.json`, `src/Composition.tsx` (and optional local `.ts`/`.tsx` helpers), plus optional fallback `template.json` / `storyboard.json`.
- **Security Gate**: Mockup Studio **never** calls `eval()`, `new Function()`, or runs unreviewed JavaScript/TypeScript from an uploaded ZIP. Every Type B package undergoes:
  1. Archive & path-traversal validation (`.zip` size/count/ratio limits).
  2. Dependency allowlist verification (`react`, `remotion`, `@remotion/transitions`, `lucide-react` only).
  3. Static security source scan (blocks `eval`, `new Function`, `fetch`, `XMLHttpRequest`, `WebSocket`, `localStorage`, `document.cookie`, `window.open`, `dangerouslySetInnerHTML`, etc.).
  4. Explicit developer source-code review and approval checkbox inside the Import Wizard.
  5. Local component registration in `src/remotion/customRegistry.ts` for native Remotion Player & Web Renderer execution (unregistered Type B packages safely fall back to their declarative storyboard until registered).

---

## 2. Creating Templates with Claude, Codex, Gemini, or Antigravity

1. Open **Video Studio** → click **Templates** → switch to **My Custom Templates**.
2. Click **Download AI Creator Kit** to download `mockup-studio-ai-template-creator-kit.zip`, or click **Copy AI Prompt** to copy the ready-to-use system prompt directly to your clipboard.
3. Give the Creator Kit files (or pasted prompt) to Claude, Codex, Gemini, or Antigravity along with your creative direction, for example:
   > *"Using the Mockup Studio AI Template Creator Kit, create a Type A Declarative MSTP v1.0.0 template called 'Kinetic Brutalist Product Launch' with 6 scenes, 28s total duration, bold Swiss typography, and customizable accent color and headline."*
4. Save the AI-generated `.mstp.json` or `.mstp.zip` file.
5. Import it into Mockup Studio via the **7-Step Import Wizard**.

### What Is Inside the AI Template Creator Kit (`17` Files)
- `README.md` — Quick-start instructions for developers and AI assistants.
- `AI-TEMPLATE-INSTRUCTIONS.md` — Exact authoring rules, forbidden patterns, and creative checklist.
- `TEMPLATE-SPECIFICATION.md` — Full MSTP v1.0.0 package specification.
- `manifest.schema.json`, `template.schema.json`, `storyboard.schema.json` — Machine-readable JSON Schemas.
- `types.ts` — Exact TypeScript contracts (`UniversalTemplateAssetBindings`, `ApprovedAdvancedTemplateProps`).
- `supported-animations.json` — Exact installed enums (18 motion components, 10 camera movements, 12 transitions, 6 easings, 8 background styles, 21 base style presets).
- `asset-bindings.json` — Universal website screenshot and brand metadata binding contract.
- `renderer-compatibility.md` — Exact runtime versions (`React 19.0.1`, `Remotion 4.0.547`, `@remotion/web-renderer`, WebCodecs MP4 guidelines).
- `example-template.json` — Valid Type A declarative reference template.
- `example-advanced-template/` — Complete Type B Remotion reference (`manifest.json`, `template.json`, `src/Composition.tsx`, `README.md`).

---

## 3. Universal Website Asset Bindings (Reuse with Any Project)

Custom templates never hardcode client screenshots or invent fake website designs. At preview and render time, Mockup Studio automatically injects real project captures via `UniversalTemplateAssetBindings`:

| Binding Key | Description | Fallback if Missing |
|---|---|---|
| `desktopScreenshot` | Captured desktop viewport screenshot | `null` (graceful fallback) |
| `laptopScreenshot` | Captured laptop viewport screenshot | `null` |
| `tabletScreenshot` | Captured tablet viewport screenshot | `null` |
| `mobileScreenshot` | Captured smartphone viewport screenshot | `null` |
| `fullPageSegments` | Ordered full-page screenshot segments (`desktop`, `laptop`, `tablet`, `smartphone`) | `[]` |
| `websiteMetadata.brandName` | Project / site display name | Project name |
| `websiteMetadata.websiteUrl` | Normalized website URL & domain | Project URL |
| `websiteMetadata.primaryColor` / `secondaryColor` / `accentColor` | Extracted brand palette | Theme fallback |
| `websiteMetadata.typography` | Extracted heading & body fonts | Clean sans-serif |
| `websiteMetadata.headline` / `subheadline` / `sections` | Extracted hero & section headings | Project defaults |

You can use dynamic text tokens in declarative scene titles and subtitles:
- `{siteName}` — Brand/project name
- `{domain}` — Website domain (e.g., `acme.com`)
- `{headline}` — Extracted or custom hero headline
- `{subheadline}` — Extracted or custom subheadline

---

## 4. Importing a Template (7-Step Import Wizard)

Open **Templates → My Custom Templates → Import Template**:

1. **Select Package**: Drop a `.mstp.json` or `.mstp.zip` file, or load one of the 3 built-in reference packages (*Premium Swiss Editorial*, *Cinematic Website Construction*, *Advanced Architectural Motion Design*) to test immediately.
2. **Validate Package**: Verifies JSON schemas, archive limits, path safety, sanitized SVG assets, dependency allowlist, and static security rules.
3. **Compatibility Check**: Verifies MSTP schema version (`1.0.0`), Remotion semver range (`^4.0.0`), composition dimensions, FPS, and required vs optional website assets.
4. **Live Preview & Security Review**:
   - **Type A**: Renders a live interactive Remotion Player preview using your active project's real screenshots.
   - **Type B**: Displays read-only source files, SHA-256 digest, security scan report, and requires explicit developer review confirmation before installation.
5. **Universal Asset Mapping**: Shows which captured screenshots from your active project satisfy each template slot and flags any missing optional devices.
6. **Install / Version Handling**: If a template with the same `templateId` already exists, choose **Update Existing (Keep Version History)** or **Install as Duplicate Copy**.
7. **Saved**: Stored locally in dedicated IndexedDB (`mockup-studio-custom-templates-v1`) and ready to apply to any project.

---

## 5. Registering a Developer-Approved Type B Remotion Template

To enable full native TSX rendering for a newly audited Type B template:

1. Review the package source code inside the Import Wizard and verify zero critical security findings.
2. Place the audited composition under `src/remotion/customTemplates/<YourTemplateComposition>.tsx`.
3. Register a lazy dynamic import entry in `src/remotion/customRegistry.ts` under `APPROVED_ADVANCED_TEMPLATE_REGISTRY` matching `manifest.templateId`.
4. Ensure the composition accepts `ApprovedAdvancedTemplateProps` (`inputProps`, `runtime`, `assetBindings`, `totalFrames`, `fps`, `width`, `height`) and handles missing optional screenshots (`null`) gracefully without fabricating UI.
5. Note: `custom-architectural-motion-v1` (*Advanced Architectural Motion Design*) is pre-registered as a working Type B reference example.

---

## 6. Customizing, Versioning & Exporting Templates

Click **Edit / Customize** on any card in **My Custom Templates** (or **Customize & Export** in the active custom template bar):

- **Customize Tab**: Renders controls strictly declared in `manifest.customizableProperties` (colors, text, numbers, selects, booleans).
- **Metadata & Scenes Tab**: Rename, edit description/category, adjust scene durations, motion components, transitions, titles, and subtitles.
- **Version History Tab**: Every update automatically archives the previous snapshot; restore any prior version in one click.
- **Export Tab**:
  - **Reusable Template Package (Default — Privacy-Safe)**: Strips all client screenshots, project URLs, and personal project data. Never exports OAuth tokens, Firebase credentials, or API keys. Ready to share or re-import into any project.
  - **Project-Specific Backup (Optional)**: Preserves current text/customization overrides for project archival (still excludes credentials/tokens).
  - Choose `.mstp.zip` (recommended when bundled SVG/image assets or Type B source exist) or `.mstp.json` (Type A without binary assets).

You can also export any of the **21 Built-In Templates** as a customizable Type A `.mstp.zip` starter directly from its card in the Built-In gallery.

---

## 7. Storage & Optional Google Drive Backup

- **Local Storage**: Installed custom templates, sanitized binary assets, customizations, and version history are stored in a dedicated browser IndexedDB database (`mockup-studio-custom-templates-v1`), completely isolated from project screenshots (`mockup-studio-db` v3).
- **Project Reference**: When you apply a custom template to a project, only its lightweight `activeCustomTemplateId` and `activeCustomTemplateName` are saved inside the project's `videoStoryboard` metadata (compatible with existing Cloud Firestore sync rules).
- **Google Drive Backup (Optional)**: When connected to Google Drive, click the cloud icon on any custom template card to back up its portable `.mstp.zip` to `Mockup Studio / Custom Templates`, or click **Restore from Drive** to re-validate and restore backups on another device (Type B packages restored from Drive still require explicit developer review).

---

## 8. Rendering to MP4

Custom templates use the exact same Remotion composition pipeline in both live `<Player>` preview and `@remotion/web-renderer` MP4 export:

1. Apply your custom template to any website project.
2. Adjust resolution (`1080p`, `4K`, `Vertical 9:16`, `Square 1:1`), FPS (`30`/`60`), and bitrate in **Export Quality**.
3. Click **Export MP4**. Mockup Studio renders your custom template deterministically frame-by-frame using your project's cached screenshots and validates the resulting MP4 container before download.

---

## 9. Native AI Template Generator (Built-In Gemini Studio)

You no longer have to leave Mockup Studio or upload technical specs to create brand-new templates:

1. Open **Video Studio → Templates → My Custom Templates** and choose one of the three creation methods:
   - **Generate with AI**: Opens the built-in **Native AI Template Generator**.
   - **Import Template**: Opens the 7-Step MSTP Import Wizard.
   - **Create Manually**: Opens the declarative manual template editor.
2. Describe your desired video style in plain language (e.g., *Cinematic Architecture*, *Swiss Editorial*, or *Futuristic Tech*), choose **Creative Intensity**, **Duration**, **Aspect Ratio**, **Animation Complexity**, **Language**, optional **Reference Template**, and up to 3 optional **Reference Moodboard Images**.
3. Click **Generate Template** (or **Generate Creative Variations** for 3 contrasting concepts). Mockup Studio automatically supplies Gemini (`gemini-4-hydrogen`) with the live 18-component animation library, 10 transitions, camera movements, universal asset bindings, and strict JSON schema, then validates the generated package through the real MSTP validator with an automatic self-healing retry loop (up to 3 attempts).
4. **Live Preview & Project Switcher**: Play the generated template immediately in the Remotion Player, jump to individual scenes, regenerate any single scene, and switch across all your website projects (or preview with clearly labeled demonstration plates if a project has no captured screenshots yet).
5. **Refine with AI & Undo**: Iterate in natural language across 8 scopes (entire template, selected scene, storyboard, animation sequence, device composition, typography, background, transitions) with an undo history stack to revert any change.
6. **Advanced Capabilities (Type B Spec Export)**: If your description asks for effects beyond the sandboxed declarative engine (such as custom WebGL/GLSL shaders, fluid physics, or Lottie/Rive runtimes), Mockup Studio transparently explains the limitation and lets you export a **Type B Developer Technical Specification (`.md`)** for Claude, Codex, or Antigravity—never `eval()`-executing unreviewed code.
7. **Save & Export**: Save to **My Custom Templates** (persisted in IndexedDB with original prompt, settings, and refinement history) and export portable `.mstp.zip` / `.mstp.json` packages anytime.

