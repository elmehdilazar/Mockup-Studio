import React from 'react';
import type { RemotionScreenshotSource } from '../types';
import { SegmentedScreenshotView } from '../SegmentedScreenshotView';
import { clamp01, lerp } from './math';
import { ScanLineTransition } from './MorphPrimitives';

export interface DeviceGeometrySpec {
  width: number;
  height: number;
  borderRadius: number;
  bezelPx: number;
  chromeHeight: number; // Browser top bar height (desktop only)
  deckFactor: number; // 0..1 (laptop aluminum base visibility)
  notchFactor: number; // 0..1 (smartphone Dynamic Island visibility)
  cameraDotFactor: number; // 0..1 (laptop / tablet top camera dot)
}

/**
 * DesktopBrowserMockup:
 * Realistic floating browser window with traffic-light dots, domain URL pill,
 * multi-layer studio shadows, and crisp clipped screen viewport.
 */
export const DesktopBrowserMockup: React.FC<{
  width: number;
  height: number;
  domain: string;
  isLight?: boolean;
  children: React.ReactNode;
}> = ({ width, height, domain, isLight = false, children }) => {
  const chromeH = Math.max(28, Math.round(height * 0.056));
  const screenH = Math.max(40, height - chromeH);

  return (
    <div
      style={{
        width,
        height,
        borderRadius: 16,
        overflow: 'hidden',
        border: `1px solid ${isLight ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.16)'}`,
        backgroundColor: isLight ? '#F8FAFC' : '#11131A',
        boxShadow: isLight
          ? '0 36px 90px rgba(15,23,42,0.18), 0 8px 24px rgba(15,23,42,0.08)'
          : '0 44px 110px rgba(0,0,0,0.72), 0 0 0 1px rgba(255,255,255,0.06) inset',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Browser Top Chrome */}
      <div
        style={{
          height: chromeH,
          flexShrink: 0,
          backgroundColor: isLight ? '#F1F5F9' : '#171923',
          borderBottom: `1px solid ${isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)'}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 14px',
        }}
      >
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#EF4444' }} />
          <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#F59E0B' }} />
          <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#10B981' }} />
        </div>
        <div
          style={{
            padding: '3px 16px',
            borderRadius: 999,
            backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.06)',
            border: `1px solid ${isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)'}`,
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: Math.max(10, Math.round(chromeH * 0.34)),
            color: isLight ? '#334155' : '#CBD5E1',
            maxWidth: '58%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          https://{domain || 'website.com'}
        </div>
        <div style={{ width: 40 }} />
      </div>

      {/* Screen Content */}
      <div style={{ width, height: screenH, position: 'relative', overflow: 'hidden' }}>
        {children}
      </div>
    </div>
  );
};

/**
 * DesktopMonitorMockup:
 * Studio Display aluminum monitor with slim bezel, top webcam dot, and sculpted stand.
 */
export const DesktopMonitorMockup: React.FC<{
  width: number;
  height: number;
  source?: RemotionScreenshotSource;
  scrollProgress?: number;
  fallbackLabel?: string;
}> = ({ width, height, source, scrollProgress = 0, fallbackLabel = 'Desktop' }) => {
  const standH = Math.round(height * 0.13);
  const bodyH = height - standH;
  const bezel = Math.max(8, Math.round(width * 0.014));
  const innerW = Math.max(40, width - bezel * 2);
  const innerH = Math.max(40, bodyH - bezel * 2);

  return (
    <div style={{ width, height, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div
        style={{
          width,
          height: bodyH,
          borderRadius: 16,
          padding: bezel,
          background: 'linear-gradient(145deg, #27272A 0%, #09090B 100%)',
          border: '1px solid rgba(255,255,255,0.16)',
          boxShadow: '0 36px 90px rgba(0,0,0,0.68)',
          position: 'relative',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: Math.max(3, Math.floor(bezel / 2) - 2),
            left: '50%',
            transform: 'translateX(-50%)',
            width: 4,
            height: 4,
            borderRadius: '50%',
            backgroundColor: '#52525B',
          }}
        />
        <div
          style={{
            width: innerW,
            height: innerH,
            borderRadius: 7,
            overflow: 'hidden',
            backgroundColor: '#0A0B0F',
          }}
        >
          <SegmentedScreenshotView
            source={source}
            width={innerW}
            height={innerH}
            scrollProgress={scrollProgress}
            fallbackLabel={fallbackLabel}
          />
        </div>
      </div>
      {/* Sculpted Aluminum Stand */}
      <div
        style={{
          width: Math.round(width * 0.14),
          height: Math.round(standH * 0.72),
          background: 'linear-gradient(90deg, #52525B 0%, #D4D4D8 48%, #52525B 100%)',
        }}
      />
      <div
        style={{
          width: Math.round(width * 0.34),
          height: Math.max(5, Math.round(standH * 0.28)),
          borderRadius: 999,
          background: 'linear-gradient(180deg, #E4E4E7 0%, #71717A 100%)',
          boxShadow: '0 10px 26px rgba(0,0,0,0.55)',
        }}
      />
    </div>
  );
};

/**
 * LaptopMockup:
 * MacBook-proportioned metallic chassis with slim screen bezel, webcam notch, and sculpted aluminum deck.
 */
export const LaptopMockup: React.FC<{
  width: number;
  height: number;
  source?: RemotionScreenshotSource;
  scrollProgress?: number;
  fallbackLabel?: string;
}> = ({ width, height, source, scrollProgress = 0, fallbackLabel = 'Laptop' }) => {
  const deckH = Math.max(12, Math.round(height * 0.058));
  const lidW = Math.round(width * 0.88);
  const lidH = height - deckH;
  const bezel = Math.max(7, Math.round(lidW * 0.015));
  const innerW = Math.max(40, lidW - bezel * 2);
  const innerH = Math.max(40, lidH - bezel * 2);

  return (
    <div style={{ width, height, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div
        style={{
          width: lidW,
          height: lidH,
          borderRadius: '14px 14px 3px 3px',
          padding: bezel,
          background: 'linear-gradient(155deg, #27272A 0%, #09090B 100%)',
          border: '1px solid rgba(255,255,255,0.18)',
          boxShadow: '0 28px 75px rgba(0,0,0,0.65)',
          position: 'relative',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: innerW,
            height: innerH,
            borderRadius: 5,
            overflow: 'hidden',
            backgroundColor: '#0B0C10',
            position: 'relative',
          }}
        >
          <SegmentedScreenshotView
            source={source}
            width={innerW}
            height={innerH}
            scrollProgress={scrollProgress}
            fallbackLabel={fallbackLabel}
          />
          {/* Subtle top webcam notch */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: '50%',
              transform: 'translateX(-50%)',
              width: Math.max(26, Math.round(innerW * 0.085)),
              height: Math.max(6, Math.round(bezel * 0.85)),
              borderRadius: '0 0 6px 6px',
              backgroundColor: '#09090B',
            }}
          />
        </div>
      </div>

      {/* Sculpted Aluminum Deck with Thumb Notch */}
      <div
        style={{
          width,
          height: deckH,
          borderRadius: '3px 3px 12px 12px',
          background: 'linear-gradient(180deg, #D4D4D8 0%, #71717A 58%, #3F3F46 100%)',
          boxShadow: '0 16px 38px rgba(0,0,0,0.6)',
          position: 'relative',
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            width: Math.round(width * 0.14),
            height: Math.max(3, Math.round(deckH * 0.32)),
            borderRadius: '0 0 6px 6px',
            backgroundColor: 'rgba(24,24,27,0.45)',
          }}
        />
      </div>
    </div>
  );
};

/**
 * TabletMockup:
 * Precision anodized tablet chassis with balanced bezel and centered camera dot.
 */
export const TabletMockup: React.FC<{
  width: number;
  height: number;
  source?: RemotionScreenshotSource;
  scrollProgress?: number;
  fallbackLabel?: string;
}> = ({ width, height, source, scrollProgress = 0, fallbackLabel = 'Tablet' }) => {
  const bezel = Math.max(9, Math.round(width * 0.032));
  const innerW = Math.max(40, width - bezel * 2);
  const innerH = Math.max(40, height - bezel * 2);

  return (
    <div
      style={{
        width,
        height,
        borderRadius: 22,
        padding: bezel,
        background: 'linear-gradient(145deg, #2E3038 0%, #0E0F14 100%)',
        border: '1px solid rgba(255,255,255,0.2)',
        boxShadow: '0 28px 72px rgba(0,0,0,0.65)',
        position: 'relative',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: Math.max(3, Math.floor(bezel / 2) - 2),
          left: '50%',
          transform: 'translateX(-50%)',
          width: 4,
          height: 4,
          borderRadius: '50%',
          backgroundColor: '#52525B',
        }}
      />
      <div
        style={{
          width: innerW,
          height: innerH,
          borderRadius: 12,
          overflow: 'hidden',
          backgroundColor: '#0B0C10',
        }}
      >
        <SegmentedScreenshotView
          source={source}
          width={innerW}
          height={innerH}
          scrollProgress={scrollProgress}
          fallbackLabel={fallbackLabel}
        />
      </div>
    </div>
  );
};

/**
 * SmartphoneMockup:
 * Flagship titanium smartphone bezel with rounded corners, Dynamic Island, and crisp screen mask.
 */
export const SmartphoneMockup: React.FC<{
  width: number;
  height: number;
  source?: RemotionScreenshotSource;
  scrollProgress?: number;
  fallbackLabel?: string;
}> = ({ width, height, source, scrollProgress = 0, fallbackLabel = 'Mobile' }) => {
  const bezel = Math.max(6, Math.round(width * 0.042));
  const innerW = Math.max(40, width - bezel * 2);
  const innerH = Math.max(40, height - bezel * 2);
  const radius = Math.max(24, Math.round(width * 0.16));

  return (
    <div
      style={{
        width,
        height,
        borderRadius: radius,
        padding: bezel,
        background: 'linear-gradient(155deg, #3F3F46 0%, #111116 55%, #27272A 100%)',
        border: '1px solid rgba(255,255,255,0.24)',
        boxShadow: '0 26px 68px rgba(0,0,0,0.72)',
        position: 'relative',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          width: innerW,
          height: innerH,
          borderRadius: Math.max(16, radius - bezel),
          overflow: 'hidden',
          backgroundColor: '#0B0C10',
          position: 'relative',
        }}
      >
        <SegmentedScreenshotView
          source={source}
          width={innerW}
          height={innerH}
          scrollProgress={scrollProgress}
          fallbackLabel={fallbackLabel}
        />
        {/* Dynamic Island */}
        <div
          style={{
            position: 'absolute',
            top: Math.max(6, Math.round(innerW * 0.036)),
            left: '50%',
            transform: 'translateX(-50%)',
            width: Math.max(36, Math.round(innerW * 0.28)),
            height: Math.max(10, Math.round(innerW * 0.072)),
            borderRadius: 999,
            backgroundColor: '#050507',
            boxShadow: '0 0 0 1px rgba(255,255,255,0.08)',
          }}
        />
      </div>
    </div>
  );
};

/**
 * MorphingDeviceFrame:
 * Continuously interpolates physical device geometry (width, height, border radius, bezel,
 * browser bar, laptop aluminum deck, and smartphone Dynamic Island) while executing a
 * ghost-free glowing ScanLineTransition between outgoing and incoming real website screenshots.
 */
export const MorphingDeviceFrame: React.FC<{
  fromGeom: DeviceGeometrySpec;
  toGeom: DeviceGeometrySpec;
  morphT: number; // 0..1 eased geometry morph progress
  scanT: number; // 0..1 scan-line wipe progress
  scanLineColor: string;
  domain: string;
  isLight: boolean;
  outgoingContent: React.ReactNode;
  incomingContent: React.ReactNode;
}> = ({
  fromGeom,
  toGeom,
  morphT,
  scanT,
  scanLineColor,
  domain,
  isLight,
  outgoingContent,
  incomingContent,
}) => {
  const t = clamp01(morphT);
  const width = Math.round(lerp(fromGeom.width, toGeom.width, t));
  const height = Math.round(lerp(fromGeom.height, toGeom.height, t));
  const radius = Math.round(lerp(fromGeom.borderRadius, toGeom.borderRadius, t));
  const bezel = Math.round(lerp(fromGeom.bezelPx, toGeom.bezelPx, t));
  const chromeH = Math.round(lerp(fromGeom.chromeHeight, toGeom.chromeHeight, t));
  const deckFactor = clamp01(lerp(fromGeom.deckFactor, toGeom.deckFactor, t));
  const notchFactor = clamp01(lerp(fromGeom.notchFactor, toGeom.notchFactor, t));
  const cameraDotFactor = clamp01(lerp(fromGeom.cameraDotFactor, toGeom.cameraDotFactor, t));

  const innerW = Math.max(60, width - bezel * 2);
  const innerH = Math.max(60, height - bezel * 2 - chromeH);
  const innerRadius = Math.max(4, radius - bezel);
  const deckH = Math.round(16 * deckFactor);
  const deckW = Math.round(width * lerp(1.0, 1.13, deckFactor));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      {/* Main Morphing Chassis */}
      <div
        style={{
          width,
          height,
          borderRadius: deckFactor > 0.5 ? `${radius}px ${radius}px 4px 4px` : radius,
          padding: bezel,
          boxSizing: 'border-box',
          background:
            chromeH > 12 && isLight
              ? '#F8FAFC'
              : 'linear-gradient(150deg, #2C2E37 0%, #0D0E13 56%, #1D1F27 100%)',
          border: `1px solid ${isLight && chromeH > 12 ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.2)'}`,
          boxShadow: isLight
            ? '0 36px 96px rgba(15,23,42,0.22), 0 8px 24px rgba(15,23,42,0.1)'
            : '0 44px 120px rgba(0,0,0,0.78), 0 0 0 1px rgba(255,255,255,0.06) inset',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Top Browser Chrome (fades smoothly out as desktop morphs into laptop) */}
        {chromeH > 2 && (
          <div
            style={{
              height: chromeH,
              flexShrink: 0,
              backgroundColor: isLight ? '#F1F5F9' : '#171923',
              borderBottom: `1px solid ${isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 14px',
              opacity: clamp01(chromeH / 26),
              overflow: 'hidden',
            }}
          >
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#EF4444' }} />
              <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#F59E0B' }} />
              <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#10B981' }} />
            </div>
            <div
              style={{
                padding: '3px 16px',
                borderRadius: 999,
                backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.06)',
                border: `1px solid ${isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)'}`,
                fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                fontSize: 11,
                color: isLight ? '#334155' : '#CBD5E1',
                maxWidth: '58%',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              https://{domain || 'website.com'}
            </div>
            <div style={{ width: 40 }} />
          </div>
        )}

        {/* Camera Dot for Laptop / Tablet */}
        {cameraDotFactor > 0.1 && bezel >= 6 && (
          <div
            style={{
              position: 'absolute',
              top: Math.max(3, Math.floor(bezel / 2) - 2),
              left: '50%',
              transform: 'translateX(-50%)',
              width: 5,
              height: 5,
              borderRadius: '50%',
              backgroundColor: '#52525B',
              opacity: cameraDotFactor,
              zIndex: 10,
            }}
          />
        )}

        {/* Active Screen Viewport with Ghost-Free ScanLineTransition */}
        <div
          style={{
            width: innerW,
            height: innerH,
            borderRadius: chromeH > 10 ? 0 : innerRadius,
            overflow: 'hidden',
            backgroundColor: '#0A0B0F',
            position: 'relative',
          }}
        >
          <ScanLineTransition
            outgoing={outgoingContent}
            incoming={incomingContent}
            progress={scanT}
            scanLineColor={scanLineColor}
          />

          {/* Smartphone Dynamic Island emerging smoothly */}
          {notchFactor > 0.05 && (
            <div
              style={{
                position: 'absolute',
                top: Math.max(8, Math.round(innerW * 0.032)),
                left: '50%',
                transform: `translateX(-50%) scale(${lerp(0.65, 1, notchFactor).toFixed(3)})`,
                width: Math.max(54, Math.round(innerW * 0.3)),
                height: Math.max(14, Math.round(innerW * 0.072)),
                borderRadius: 999,
                backgroundColor: '#050507',
                boxShadow: '0 0 0 1px rgba(255,255,255,0.1)',
                opacity: notchFactor,
                zIndex: 12,
              }}
            />
          )}
        </div>
      </div>

      {/* Laptop Sculpted Aluminum Deck (emerges in Scene 03, retracts in Scene 04) */}
      {deckH > 1 && (
        <div
          style={{
            width: deckW,
            height: deckH,
            borderRadius: '2px 2px 14px 14px',
            background: 'linear-gradient(180deg, #E4E4E7 0%, #82828C 55%, #3F3F46 100%)',
            boxShadow: '0 18px 44px rgba(0,0,0,0.68)',
            opacity: deckFactor,
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: Math.round(deckW * 0.14),
              height: Math.max(3, Math.round(deckH * 0.34)),
              borderRadius: '0 0 6px 6px',
              backgroundColor: 'rgba(24,24,27,0.45)',
            }}
          />
        </div>
      )}
    </div>
  );
};
