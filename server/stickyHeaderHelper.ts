export interface ElementRectLike {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface PositionedElementSnapshot {
  position: string;
  rect: ElementRectLike;
  viewportWidth: number;
  viewportHeight: number;
  tagName: string;
  role?: string | null;
  id?: string | null;
  className?: string | null;
  zIndex: number;
  opacity: number;
  visibility: string;
  display: string;
  pointerEvents: string;
  hasClippingAncestor?: boolean;
  bottomCss?: string;
  topCss?: string;
}

export type StickyNeutralizationAction =
  | 'ignore'
  | 'unstick-in-flow'
  | 'anchor-fixed-to-top'
  | 'anchor-fixed-to-bottom'
  | 'hide-on-scroll';

export interface ScrollActivatedSnapshot {
  position: string;
  rect: ElementRectLike;
  viewportWidth: number;
  viewportHeight: number;
  tagName: string;
  role?: string | null;
  id?: string | null;
  className?: string | null;
  zIndex: number;
  opacity: number;
  visibility: string;
  display: string;
  pointerEvents: string;
  wasInitiallyInFlow: boolean;
  wasAlreadyNeutralized: boolean;
  docHeightShrank?: boolean;
}

export type ScrollGuardAction = 'ignore' | 'unstick-in-flow' | 'restore-in-flow' | 'hide-now';

const HEADER_TOKEN_RE =
  /(?:^|[\s_-])(header|navbar|nav-bar|topbar|top-bar|masthead|announcement|promo-bar|banner|site-nav|main-nav|primary-nav|sticky-nav|sticky-header|fixed-header|toolbar|menubar|subnav|sub-nav)(?:$|[\s_-])/i;

const MODAL_OR_BACKDROP_RE =
  /(?:^|[\s_-])(modal|dialog|drawer|backdrop|overlay|lightbox|cookie|consent|toast|snackbar|chat|intercom|crisp|drift|zendesk|hubspot)(?:$|[\s_-])/i;

export function parseZIndex(raw: string | number | null | undefined): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw !== 'string') return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function isVisibleRect(
  rect: ElementRectLike,
  display: string,
  visibility: string,
  opacity: number
): boolean {
  if (display === 'none' || visibility === 'hidden' || visibility === 'collapse') {
    return false;
  }
  if (!Number.isFinite(opacity) || opacity <= 0.01) {
    return false;
  }
  return rect.width > 0.5 && rect.height > 0.5;
}

export function isHeaderLikeElement(meta: {
  tagName: string;
  role?: string | null;
  id?: string | null;
  className?: string | null;
}): boolean {
  const tag = (meta.tagName || '').toLowerCase();
  const role = (meta.role || '').toLowerCase();
  const tokens = `${meta.id || ''} ${meta.className || ''}`;

  if (role === 'dialog' || role === 'alertdialog') {
    return false;
  }
  if (tag === 'header' || tag === 'nav' || role === 'banner' || role === 'navigation') {
    return true;
  }
  if (MODAL_OR_BACKDROP_RE.test(tokens) && !HEADER_TOKEN_RE.test(tokens)) {
    return false;
  }
  return HEADER_TOKEN_RE.test(tokens);
}

/**
 * Identifies full-viewport background layers (e.g. `position: fixed; inset: 0; z-index: -1`)
 * that should remain intact during capture so page backgrounds do not turn blank on scrolled tiles.
 */
export function isFullViewportBackgroundLayer(snapshot: {
  position: string;
  rect: ElementRectLike;
  viewportWidth: number;
  viewportHeight: number;
  zIndex: number;
  pointerEvents: string;
  tagName: string;
  role?: string | null;
  id?: string | null;
  className?: string | null;
}): boolean {
  if (snapshot.position !== 'fixed') return false;
  const coversWidth = snapshot.rect.width >= snapshot.viewportWidth * 0.9;
  const coversHeight = snapshot.rect.height >= snapshot.viewportHeight * 0.9;
  if (!coversWidth || !coversHeight) return false;
  if (snapshot.zIndex < 0) return true;
  if (
    snapshot.pointerEvents === 'none' &&
    snapshot.zIndex <= 0 &&
    !isHeaderLikeElement(snapshot)
  ) {
    return true;
  }
  return false;
}

/**
 * Classifies how a `position: sticky` or `position: fixed` element detected at `scrollY = 0`
 * should be neutralized during full-page screenshot capture so that:
 * - Sticky elements stay once at their natural in-flow document position (never repeat, never disappear)
 * - Top fixed headers/navbars stay once at the exact top of the document with zero layout shift
 * - Bottom/side floating fixed overlays and clipped fixed headers are hidden on scrolled tiles (y > 0)
 * - Full-viewport background layers remain untouched
 */
export function classifyPositionedElement(
  snapshot: PositionedElementSnapshot
): StickyNeutralizationAction {
  const pos = (snapshot.position || '').toLowerCase();
  if (pos !== 'fixed' && pos !== 'sticky') {
    return 'ignore';
  }

  if (!isVisibleRect(snapshot.rect, snapshot.display, snapshot.visibility, snapshot.opacity)) {
    return 'ignore';
  }

  if (pos === 'sticky') {
    return 'unstick-in-flow';
  }

  if (isFullViewportBackgroundLayer(snapshot)) {
    return 'ignore';
  }

  const vpW = Math.max(1, snapshot.viewportWidth);
  const vpH = Math.max(1, snapshot.viewportHeight);
  const { rect } = snapshot;

  // Completely offscreen above/below/left/right viewport at y=0 (e.g. hidden slide-in clone):
  // hide on scrolled tiles in case JS reveals it later, do not anchor into view.
  if (rect.bottom <= 0 || rect.top >= vpH || rect.right <= 0 || rect.left >= vpW) {
    return 'hide-on-scroll';
  }

  // Full-height fixed sidebars / full-viewport overlays (height > 65% of viewport):
  // do not stretch/misplace across full document; keep at y=0 and hide on scrolled tiles.
  if (rect.height >= vpH * 0.65 && rect.height > 260) {
    return 'hide-on-scroll';
  }

  const headerLike = isHeaderLikeElement(snapshot);
  const topThreshold = Math.max(240, vpH * 0.38);
  const nearTop = rect.top >= -4 && rect.top <= topThreshold;
  const spansMeaningfulWidth = rect.width >= vpW * 0.35 || headerLike;

  // Detect bottom-anchored fixed bars/widgets (e.g. mobile bottom tab bar, cookie bar, chat bubble):
  // anchor them once at the bottom of the full document (matching native Chromium fullPage: true)
  // so they never sit mid-page covering content or repeat across scrolled tiles.
  const nearBottom = rect.bottom >= vpH - 64 && rect.top >= vpH * 0.5;
  if (nearBottom) {
    if (snapshot.hasClippingAncestor) {
      return 'hide-on-scroll';
    }
    return 'anchor-fixed-to-bottom';
  }

  if (nearTop && spansMeaningfulWidth && rect.height <= Math.max(360, vpH * 0.5)) {
    if (snapshot.hasClippingAncestor) {
      return 'hide-on-scroll';
    }
    return 'anchor-fixed-to-top';
  }

  return 'hide-on-scroll';
}

/**
 * Classifies a `position: fixed` or `position: sticky` element detected AFTER scrolling to `y > 0`.
 * Handles JS scroll listeners and IntersectionObservers that dynamically toggle `.is-fixed`,
 * reveal hidden `.sticky-clone` headers, or re-apply inline `position: fixed` during scroll.
 */
export function classifyScrollActivatedElement(
  snapshot: ScrollActivatedSnapshot
): ScrollGuardAction {
  const pos = (snapshot.position || '').toLowerCase();
  if (pos !== 'fixed' && pos !== 'sticky') {
    return 'ignore';
  }

  if (!isVisibleRect(snapshot.rect, snapshot.display, snapshot.visibility, snapshot.opacity)) {
    return 'ignore';
  }

  if (isFullViewportBackgroundLayer(snapshot)) {
    return 'ignore';
  }

  if (pos === 'sticky') {
    return 'unstick-in-flow';
  }

  // `position === 'fixed'` detected at scrollY > 0:
  if (snapshot.wasInitiallyInFlow) {
    // If the document height shrank when this in-flow element switched to `position: fixed`,
    // the site did not insert a spacer — restore it to normal flow so content never shifts up.
    // If the site already added a spacer/padding-top (docHeightShrank === false), simply hide it
    // on scrolled tiles so we don't double-count height with the spacer.
    if (snapshot.docHeightShrank !== false) {
      return 'restore-in-flow';
    }
    return 'hide-now';
  }

  // Either already neutralized (and JS re-forced `position: fixed`), a hidden `.sticky-clone`
  // revealed on scroll, or a floating widget/button appearing on scroll: hide for y > 0.
  return 'hide-now';
}

/**
 * Computes the exact CSS `top`/`left` offset and safe border-box dimensions when converting a
 * `position: fixed` element to `position: absolute`, using the 2-step probe measurement so
 * margins, transforms (like `translateX(-50%)`), RTL layouts, and positioned ancestors cancel out.
 */
export function computeAbsoluteAnchorDelta(params: {
  targetRect: ElementRectLike;
  probeRect: ElementRectLike;
  offsetWidth: number;
  offsetHeight: number;
  hasTransform: boolean;
}): {
  topPx: number;
  leftPx: number;
  widthPx: number;
  heightPx: number;
} {
  const topPx = Math.round((params.targetRect.top - params.probeRect.top) * 100) / 100;
  const leftPx = Math.round((params.targetRect.left - params.probeRect.left) * 100) / 100;

  const widthPx =
    params.hasTransform && params.offsetWidth > 0
      ? params.offsetWidth
      : Math.round(params.targetRect.width * 100) / 100;
  const heightPx =
    params.hasTransform && params.offsetHeight > 0
      ? params.offsetHeight
      : Math.round(params.targetRect.height * 100) / 100;

  return { topPx, leftPx, widthPx, heightPx };
}

/**
 * Computes the document Y coordinate for anchoring a bottom-fixed bar/widget at the bottom
 * of the full document (preserving its original bottom margin from the viewport edge).
 */
export function computeBottomAnchorTargetTop(params: {
  rect: ElementRectLike;
  viewportHeight: number;
  documentHeight: number;
}): number {
  const bottomMargin = Math.max(0, params.viewportHeight - params.rect.bottom);
  const candidateTop = params.documentHeight - bottomMargin - params.rect.height;
  return Math.round(Math.max(params.rect.top, candidateTop) * 100) / 100;
}

/**
 * Computes exact non-overlapping viewport clip coordinates for a vertical capture tile
 * inside a segmented full-page screenshot, accounting for bottom-of-document scroll clamping.
 */
export function computeSafeTileStep(params: {
  desiredDocY: number;
  segmentEndDocY: number;
  actualScrollY: number;
  viewportHeight: number;
}): {
  clipY: number;
  clipHeight: number;
  nextDocY: number;
} {
  const remainingCss = Math.max(0, params.segmentEndDocY - params.desiredDocY);
  const desiredTileCss = Math.min(params.viewportHeight, remainingCss);
  const clipY = Math.max(0, params.desiredDocY - params.actualScrollY);
  const maxAvailableInViewport = Math.max(0, params.viewportHeight - clipY);
  const clipHeight = Math.min(desiredTileCss, maxAvailableInViewport);
  return {
    clipY,
    clipHeight,
    nextDocY: params.desiredDocY + clipHeight,
  };
}
