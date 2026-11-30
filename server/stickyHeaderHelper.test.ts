import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPositionedElement,
  classifyScrollActivatedElement,
  computeAbsoluteAnchorDelta,
  computeBottomAnchorTargetTop,
  computeSafeTileStep,
  isHeaderLikeElement,
  parseZIndex,
} from './stickyHeaderHelper';

test('parseZIndex parses valid integers and defaults auto/invalid to 0', () => {
  assert.equal(parseZIndex('999'), 999);
  assert.equal(parseZIndex('-1'), -1);
  assert.equal(parseZIndex('auto'), 0);
  assert.equal(parseZIndex(null), 0);
  assert.equal(parseZIndex(42), 42);
});

test('isHeaderLikeElement identifies headers, navbars, banners, and rejects modals/dialogs', () => {
  assert.equal(isHeaderLikeElement({ tagName: 'HEADER' }), true);
  assert.equal(isHeaderLikeElement({ tagName: 'NAV' }), true);
  assert.equal(isHeaderLikeElement({ tagName: 'DIV', role: 'banner' }), true);
  assert.equal(isHeaderLikeElement({ tagName: 'DIV', className: 'site-navbar sticky-top' }), true);
  assert.equal(isHeaderLikeElement({ tagName: 'DIV', id: 'announcement-bar' }), true);
  assert.equal(isHeaderLikeElement({ tagName: 'DIV', role: 'dialog', className: 'modal' }), false);
  assert.equal(isHeaderLikeElement({ tagName: 'DIV', className: 'intercom-chat-widget' }), false);
});

test('classifyPositionedElement neutralizes sticky top headers and mid-page sticky navs in-flow', () => {
  const topSticky = classifyPositionedElement({
    position: 'sticky',
    rect: { top: 0, left: 0, right: 1440, bottom: 72, width: 1440, height: 72 },
    viewportWidth: 1440,
    viewportHeight: 900,
    tagName: 'HEADER',
    zIndex: 50,
    opacity: 1,
    visibility: 'visible',
    display: 'flex',
    pointerEvents: 'auto',
  });
  assert.equal(topSticky, 'unstick-in-flow');

  const midPageStickySubnav = classifyPositionedElement({
    position: 'sticky',
    rect: { top: 1450, left: 0, right: 1440, bottom: 1506, width: 1440, height: 56 },
    viewportWidth: 1440,
    viewportHeight: 900,
    tagName: 'NAV',
    className: 'category-subnav',
    zIndex: 30,
    opacity: 1,
    visibility: 'visible',
    display: 'flex',
    pointerEvents: 'auto',
  });
  assert.equal(midPageStickySubnav, 'unstick-in-flow');
});

test('classifyPositionedElement anchors top fixed headers across desktop, tablet, and mobile', () => {
  const desktopFixedHeader = classifyPositionedElement({
    position: 'fixed',
    rect: { top: 0, left: 0, right: 1440, bottom: 80, width: 1440, height: 80 },
    viewportWidth: 1440,
    viewportHeight: 900,
    tagName: 'HEADER',
    zIndex: 100,
    opacity: 1,
    visibility: 'visible',
    display: 'flex',
    pointerEvents: 'auto',
  });
  assert.equal(desktopFixedHeader, 'anchor-fixed-to-top');

  // Stacked fixed navbar sitting below a 36px announcement bar
  const stackedFixedNav = classifyPositionedElement({
    position: 'fixed',
    rect: { top: 36, left: 0, right: 768, bottom: 108, width: 768, height: 72 },
    viewportWidth: 768,
    viewportHeight: 1024,
    tagName: 'NAV',
    zIndex: 90,
    opacity: 1,
    visibility: 'visible',
    display: 'flex',
    pointerEvents: 'auto',
  });
  assert.equal(stackedFixedNav, 'anchor-fixed-to-top');

  // Mobile floating pill header
  const mobilePillHeader = classifyPositionedElement({
    position: 'fixed',
    rect: { top: 12, left: 16, right: 374, bottom: 68, width: 358, height: 56 },
    viewportWidth: 390,
    viewportHeight: 844,
    tagName: 'HEADER',
    zIndex: 50,
    opacity: 1,
    visibility: 'visible',
    display: 'flex',
    pointerEvents: 'auto',
  });
  assert.equal(mobilePillHeader, 'anchor-fixed-to-top');
});

test('classifyPositionedElement falls back to hide-on-scroll for clipped headers, bottom bars, chat widgets, and offscreen clones', () => {
  // Top fixed header inside a clipping overflow ancestor
  assert.equal(
    classifyPositionedElement({
      position: 'fixed',
      rect: { top: 0, left: 0, right: 1440, bottom: 72, width: 1440, height: 72 },
      viewportWidth: 1440,
      viewportHeight: 900,
      tagName: 'HEADER',
      zIndex: 100,
      opacity: 1,
      visibility: 'visible',
      display: 'flex',
      pointerEvents: 'auto',
      hasClippingAncestor: true,
    }),
    'hide-on-scroll'
  );

  // Mobile bottom-fixed tab bar -> anchored once at the bottom of the full document
  assert.equal(
    classifyPositionedElement({
      position: 'fixed',
      rect: { top: 784, left: 0, right: 390, bottom: 844, width: 390, height: 60 },
      viewportWidth: 390,
      viewportHeight: 844,
      tagName: 'NAV',
      className: 'mobile-bottom-nav',
      zIndex: 100,
      opacity: 1,
      visibility: 'visible',
      display: 'flex',
      pointerEvents: 'auto',
    }),
    'anchor-fixed-to-bottom'
  );

  // Floating bottom-right chat bubble -> anchored once at the bottom of the full document
  assert.equal(
    classifyPositionedElement({
      position: 'fixed',
      rect: { top: 820, left: 1360, right: 1416, bottom: 876, width: 56, height: 56 },
      viewportWidth: 1440,
      viewportHeight: 900,
      tagName: 'BUTTON',
      className: 'chat-launcher',
      zIndex: 999,
      opacity: 1,
      visibility: 'visible',
      display: 'flex',
      pointerEvents: 'auto',
    }),
    'anchor-fixed-to-bottom'
  );

  // Mid-viewport floating side bar (neither near top nor near bottom) -> hide-on-scroll
  assert.equal(
    classifyPositionedElement({
      position: 'fixed',
      rect: { top: 380, left: 1380, right: 1432, bottom: 540, width: 52, height: 160 },
      viewportWidth: 1440,
      viewportHeight: 900,
      tagName: 'ASIDE',
      className: 'floating-social-bar',
      zIndex: 90,
      opacity: 1,
      visibility: 'visible',
      display: 'flex',
      pointerEvents: 'auto',
    }),
    'hide-on-scroll'
  );

  // Offscreen hidden sticky clone translated above the viewport at y = 0
  assert.equal(
    classifyPositionedElement({
      position: 'fixed',
      rect: { top: -80, left: 0, right: 1440, bottom: 0, width: 1440, height: 80 },
      viewportWidth: 1440,
      viewportHeight: 900,
      tagName: 'HEADER',
      className: 'sticky-clone',
      zIndex: 99,
      opacity: 1,
      visibility: 'visible',
      display: 'flex',
      pointerEvents: 'auto',
    }),
    'hide-on-scroll'
  );
});

test('classifyPositionedElement preserves full-viewport fixed background layers and ignores invisible nodes', () => {
  assert.equal(
    classifyPositionedElement({
      position: 'fixed',
      rect: { top: 0, left: 0, right: 1440, bottom: 900, width: 1440, height: 900 },
      viewportWidth: 1440,
      viewportHeight: 900,
      tagName: 'DIV',
      className: 'gradient-bg',
      zIndex: -1,
      opacity: 1,
      visibility: 'visible',
      display: 'block',
      pointerEvents: 'none',
    }),
    'ignore'
  );

  assert.equal(
    classifyPositionedElement({
      position: 'fixed',
      rect: { top: 0, left: 0, right: 1440, bottom: 72, width: 1440, height: 72 },
      viewportWidth: 1440,
      viewportHeight: 900,
      tagName: 'HEADER',
      zIndex: 50,
      opacity: 0,
      visibility: 'visible',
      display: 'flex',
      pointerEvents: 'auto',
    }),
    'ignore'
  );
});

test('classifyScrollActivatedElement distinguishes spacer-less vs spacer-compensated scroll-fixed headers and sticky clones', () => {
  // Spacer-less in-flow header toggled to position: fixed on scroll -> restore-in-flow
  assert.equal(
    classifyScrollActivatedElement({
      position: 'fixed',
      rect: { top: 0, left: 0, right: 1440, bottom: 72, width: 1440, height: 72 },
      viewportWidth: 1440,
      viewportHeight: 900,
      tagName: 'HEADER',
      zIndex: 50,
      opacity: 1,
      visibility: 'visible',
      display: 'flex',
      pointerEvents: 'auto',
      wasInitiallyInFlow: true,
      wasAlreadyNeutralized: false,
      docHeightShrank: true,
    }),
    'restore-in-flow'
  );

  // Spacer-compensated in-flow header toggled to position: fixed on scroll -> hide-now
  assert.equal(
    classifyScrollActivatedElement({
      position: 'fixed',
      rect: { top: 0, left: 0, right: 1440, bottom: 72, width: 1440, height: 72 },
      viewportWidth: 1440,
      viewportHeight: 900,
      tagName: 'HEADER',
      zIndex: 50,
      opacity: 1,
      visibility: 'visible',
      display: 'flex',
      pointerEvents: 'auto',
      wasInitiallyInFlow: true,
      wasAlreadyNeutralized: false,
      docHeightShrank: false,
    }),
    'hide-now'
  );

  // Hidden `.sticky-clone` revealed on scroll -> hide-now
  assert.equal(
    classifyScrollActivatedElement({
      position: 'fixed',
      rect: { top: 0, left: 0, right: 1440, bottom: 64, width: 1440, height: 64 },
      viewportWidth: 1440,
      viewportHeight: 900,
      tagName: 'HEADER',
      className: 'sticky-clone visible',
      zIndex: 200,
      opacity: 1,
      visibility: 'visible',
      display: 'flex',
      pointerEvents: 'auto',
      wasInitiallyInFlow: false,
      wasAlreadyNeutralized: false,
    }),
    'hide-now'
  );

  // Scroll-activated `position: sticky` -> unstick-in-flow
  assert.equal(
    classifyScrollActivatedElement({
      position: 'sticky',
      rect: { top: 0, left: 0, right: 1440, bottom: 52, width: 1440, height: 52 },
      viewportWidth: 1440,
      viewportHeight: 900,
      tagName: 'NAV',
      zIndex: 40,
      opacity: 1,
      visibility: 'visible',
      display: 'flex',
      pointerEvents: 'auto',
      wasInitiallyInFlow: true,
      wasAlreadyNeutralized: false,
    }),
    'unstick-in-flow'
  );
});

test('computeAbsoluteAnchorDelta cancels offsetParent offsets, margins, and scale transforms', () => {
  // Element inside positioned wrapper shifted by (20, 40) with margin
  const delta = computeAbsoluteAnchorDelta({
    targetRect: { top: 36, left: 270, right: 1170, bottom: 100, width: 900, height: 64 },
    probeRect: { top: 56, left: -180, right: 720, bottom: 120, width: 900, height: 64 },
    offsetWidth: 900,
    offsetHeight: 64,
    hasTransform: true,
  });
  assert.deepEqual(delta, {
    topPx: -20,
    leftPx: 450,
    widthPx: 900,
    heightPx: 64,
  });

  // Element with transform: scale(0.9) uses untransformed offsetWidth/offsetHeight to avoid double-scaling
  const scaled = computeAbsoluteAnchorDelta({
    targetRect: { top: 10, left: 50, right: 950, bottom: 64, width: 900, height: 54 },
    probeRect: { top: 0, left: 0, right: 900, bottom: 54, width: 900, height: 54 },
    offsetWidth: 1000,
    offsetHeight: 60,
    hasTransform: true,
  });
  assert.equal(scaled.widthPx, 1000);
  assert.equal(scaled.heightPx, 60);
  assert.equal(scaled.topPx, 10);
  assert.equal(scaled.leftPx, 50);
});

test('computeBottomAnchorTargetTop places bottom-fixed bars at the bottom of tall documents', () => {
  const mobileBarTop = computeBottomAnchorTargetTop({
    rect: { top: 788, left: 0, right: 390, bottom: 844, width: 390, height: 56 },
    viewportHeight: 844,
    documentHeight: 5600,
  });
  assert.equal(mobileBarTop, 5544);

  const chatBubbleTop = computeBottomAnchorTargetTop({
    rect: { top: 824, left: 1364, right: 1416, bottom: 876, width: 52, height: 52 },
    viewportHeight: 900,
    documentHeight: 4800,
  });
  assert.equal(chatBubbleTop, 4724);
});

test('computeSafeTileStep prevents duplicate strips during normal scroll and bottom scroll clamping', () => {
  // Tile 1 at top
  assert.deepEqual(
    computeSafeTileStep({
      desiredDocY: 0,
      segmentEndDocY: 2500,
      actualScrollY: 0,
      viewportHeight: 900,
    }),
    { clipY: 0, clipHeight: 900, nextDocY: 900 }
  );

  // Tile 3 at bottom where max scrollY clamped to 1600 for a 2500px document
  assert.deepEqual(
    computeSafeTileStep({
      desiredDocY: 1800,
      segmentEndDocY: 2500,
      actualScrollY: 1600,
      viewportHeight: 900,
    }),
    { clipY: 200, clipHeight: 700, nextDocY: 2500 }
  );
});
