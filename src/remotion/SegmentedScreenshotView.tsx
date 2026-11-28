import React, { useMemo } from 'react';
import { Img, useRemotionEnvironment } from 'remotion';
import type { RemotionScreenshotSource } from './types';

export interface SegmentedViewportWindow {
  scrollY: number;
  maxScrollY: number;
  visibleSourceHeight: number;
  scaleToFitWidth: number;
  visibleSegmentIndices: number[];
}

/**
 * Pure geometry helper computing which ordered segments intersect the visible scroll viewport
 * (plus a tiny neighbor prefetch margin) so multi-segment full-page screenshots (>4000px)
 * scroll seamlessly with zero gaps while never mounting unnecessary offscreen bitmaps.
 */
export function computeSegmentedViewportWindow(params: {
  source: RemotionScreenshotSource;
  viewportWidth: number;
  viewportHeight: number;
  scrollProgress: number; // 0..1
  prefetchMarginPx?: number;
}): SegmentedViewportWindow {
  const { source, viewportWidth, viewportHeight } = params;
  const safeSrcW = Math.max(1, source.width);
  const scaleToFitWidth = viewportWidth / safeSrcW;
  const visibleSourceHeight = Math.max(1, viewportHeight / Math.max(0.0001, scaleToFitWidth));
  const maxScrollY = Math.max(0, source.totalHeight - visibleSourceHeight);
  const clampedProgress = Math.max(0, Math.min(1, params.scrollProgress));
  const scrollY = clampedProgress * maxScrollY;
  const margin = params.prefetchMarginPx ?? visibleSourceHeight * 0.35;

  const winTop = Math.max(0, scrollY - margin);
  const winBottom = scrollY + visibleSourceHeight + margin;

  const visibleSegmentIndices: number[] = [];
  for (let i = 0; i < source.segments.length; i++) {
    const seg = source.segments[i];
    const segTop = seg.offsetY;
    const segBottom = segTop + seg.height;
    if (segBottom >= winTop && segTop <= winBottom) {
      visibleSegmentIndices.push(i);
    }
  }

  if (visibleSegmentIndices.length === 0 && source.segments.length > 0) {
    visibleSegmentIndices.push(0);
  }

  return {
    scrollY,
    maxScrollY,
    visibleSourceHeight,
    scaleToFitWidth,
    visibleSegmentIndices,
  };
}

interface SegmentedScreenshotViewProps {
  source: RemotionScreenshotSource | undefined;
  width: number;
  height: number;
  scrollProgress?: number; // 0..1
  fallbackBg?: string;
  fallbackLabel?: string;
  zoom?: number;
  focalX?: number; // 0..1
  focalY?: number; // 0..1
}

/**
 * Renders a real website screenshot (single or multi-segment >4000px) inside a clipped viewport.
 * - Preserves exact native aspect ratio (fit-to-width, proportional height; zero stretching)
 * - Joins ordered segments seamlessly with subpixel-safe rounding (zero seam gaps)
 * - Uses Remotion <Img> during renderMediaOnWeb()/SSR so every exported frame waits for decode,
 *   and native <img> during interactive <Player>/<Thumbnail> previews to prevent React 19
 *   useLayoutEffect setIsLoading(true) update-depth cascades across multi-card galleries.
 */
export const SegmentedScreenshotView: React.FC<SegmentedScreenshotViewProps> = ({
  source,
  width,
  height,
  scrollProgress = 0,
  fallbackBg = '#12131A',
  fallbackLabel = 'No Screenshot Captured',
  zoom = 1,
  focalX = 0.5,
  focalY = 0.5,
}) => {
  const env = useRemotionEnvironment();
  const useBlockingRemotionImg = Boolean(env.isRendering || env.isClientSideRendering);

  const layout = useMemo(() => {
    if (!source || source.segments.length === 0) return null;
    return computeSegmentedViewportWindow({
      source,
      viewportWidth: width,
      viewportHeight: height,
      scrollProgress,
    });
  }, [source, width, height, scrollProgress]);

  if (!source || !layout) {
    return (
      <div
        style={{
          width,
          height,
          backgroundColor: fallbackBg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'rgba(255,255,255,0.45)',
          fontSize: Math.max(12, Math.round(width * 0.022)),
          fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
          letterSpacing: '0.02em',
        }}
      >
        {fallbackLabel}
      </div>
    );
  }

  const translateY = -layout.scrollY * layout.scaleToFitWidth;
  const transformOrigin = `${Math.round(focalX * 100)}% ${Math.round(focalY * 100)}%`;

  return (
    <div
      style={{
        position: 'relative',
        width,
        height,
        overflow: 'hidden',
        backgroundColor: fallbackBg,
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: zoom !== 1 ? `scale(${zoom})` : undefined,
          transformOrigin,
        }}
      >
        {layout.visibleSegmentIndices.map((segIdx) => {
          const seg = source.segments[segIdx];
          if (!seg?.dataUrl) return null;
          const topPx = seg.offsetY * layout.scaleToFitWidth + translateY;
          // Add 0.75px overlap on multi-part seams to eliminate fractional-pixel hairlines
          const seamOverlap = source.segments.length > 1 ? 0.75 : 0;
          const drawHeight = seg.height * layout.scaleToFitWidth + seamOverlap;
          const imgStyle: React.CSSProperties = {
            position: 'absolute',
            left: 0,
            top: topPx,
            width,
            height: drawHeight,
            display: 'block',
            objectFit: 'fill', // Exact proportional dimensions already computed from seg.width/seg.height
          };

          if (useBlockingRemotionImg) {
            return (
              <Img
                key={`${source.device}-seg-${seg.partNumber}`}
                src={seg.dataUrl}
                style={imgStyle}
              />
            );
          }

          return (
            <img
              key={`${source.device}-seg-${seg.partNumber}`}
              src={seg.dataUrl}
              alt=""
              decoding="async"
              draggable={false}
              style={imgStyle}
            />
          );
        })}
      </div>
    </div>
  );
};
