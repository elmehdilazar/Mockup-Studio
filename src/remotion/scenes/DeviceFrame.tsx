import React from 'react';
import type { DeviceKind } from '../../types/mockup';
import type { RemotionPresetVisualProfile } from '../presets';
import type { RemotionScreenshotSource } from '../types';
import { SegmentedScreenshotView } from '../SegmentedScreenshotView';

interface DeviceFrameProps {
  device: DeviceKind;
  source: RemotionScreenshotSource | undefined;
  width: number;
  height: number;
  profile: RemotionPresetVisualProfile;
  accent: string;
  domain?: string;
  scrollProgress?: number;
  zoom?: number;
  focalX?: number;
  focalY?: number;
  showBrowserChrome?: boolean;
  showDesktopStand?: boolean;
  showGlassReflection?: boolean;
  label?: string;
}

/**
 * Studio-grade realistic device hardware & editorial browser frames for Remotion scenes.
 * Features anodized metallic chassis finishes, realistic micro-bezels, Dynamic Island / camera dots,
 * subtle diagonal glass reflection sheen, studio floor contact shadows, and native-proportion
 * multi-segment screenshot rendering with zero stretching or distortion.
 */
export const DeviceFrame: React.FC<DeviceFrameProps> = ({
  device,
  source,
  width,
  height,
  profile,
  accent,
  domain = '',
  scrollProgress = 0,
  zoom = 1,
  focalX = 0.5,
  focalY = 0.5,
  showBrowserChrome,
  showDesktopStand = false,
  showGlassReflection = true,
  label,
}) => {
  const isMobile = device === 'smartphone';
  const isTablet = device === 'tablet';
  const isLaptop = device === 'laptop';
  const isDesktop = device === 'desktop';
  const isLight = profile.isLightTheme;

  const bezelPx = isMobile
    ? Math.max(7, Math.round(width * 0.038))
    : isTablet
      ? Math.max(9, Math.round(width * 0.026))
      : profile.frameStyle === 'architectural-wire'
        ? 1
        : profile.frameStyle === 'metallic-bezel'
          ? Math.max(9, Math.round(width * 0.012))
          : isLaptop
            ? Math.max(7, Math.round(width * 0.011))
            : 2;

  const wantBrowserBar =
    !isMobile &&
    !isTablet &&
    (showBrowserChrome ??
      (profile.frameStyle === 'browser-dark' || profile.frameStyle === 'browser-light'));

  const browserBarHeight = wantBrowserBar ? Math.max(26, Math.round(height * 0.052)) : 0;
  const innerWidth = Math.max(40, Math.round(width - bezelPx * 2));
  const innerHeight = Math.max(40, Math.round(height - bezelPx * 2 - browserBarHeight));

  const outerRadius = isMobile
    ? Math.round(width * 0.13)
    : isTablet
      ? Math.round(width * 0.052)
      : isLaptop
        ? Math.max(12, Math.round(width * 0.018))
        : profile.frameRadiusPx;

  const innerRadius = Math.max(2, outerRadius - bezelPx);

  const shellBackground =
    isMobile || isTablet || profile.frameStyle === 'metallic-bezel' || isLaptop
      ? isLight
        ? 'linear-gradient(145deg, #27272A 0%, #18181B 48%, #27272A 100%)'
        : 'linear-gradient(145deg, #2A2D36 0%, #111319 45%, #1E212B 100%)'
      : profile.frameStyle === 'browser-light'
        ? '#FFFFFF'
        : 'linear-gradient(180deg, #171923 0%, #0E1017 100%)';

  const outerRimBorder =
    profile.frameStyle === 'architectural-wire'
      ? `1px solid ${accent}88`
      : isLight
        ? '1px solid rgba(24,24,27,0.22)'
        : '1px solid rgba(255,255,255,0.18)';

  const boxShadow =
    profile.frameStyle === 'architectural-wire'
      ? `0 28px 80px rgba(0,0,0,0.58), 0 0 0 1px ${accent}33`
      : isLight
        ? '0 34px 85px rgba(15,23,42,0.16), 0 8px 24px rgba(15,23,42,0.09), inset 0 1px 0 rgba(255,255,255,0.65)'
        : `0 42px 110px rgba(0,0,0,0.74), 0 10px 30px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.08), 0 16px 48px ${accent}1F`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
      <div
        style={{
          position: 'relative',
          width,
          height,
          borderRadius: outerRadius,
          background: shellBackground,
          border: outerRimBorder,
          padding: bezelPx,
          boxSizing: 'border-box',
          boxShadow,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Subtle top rim metallic highlight */}
        {profile.frameStyle !== 'architectural-wire' && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: outerRadius,
              right: outerRadius,
              height: 1,
              background: isLight
                ? 'linear-gradient(90deg, transparent, rgba(255,255,255,0.75), transparent)'
                : 'linear-gradient(90deg, transparent, rgba(255,255,255,0.28), transparent)',
              pointerEvents: 'none',
              zIndex: 12,
            }}
          />
        )}

        {/* Laptop / Tablet subtle webcam lens */}
        {(isLaptop || isTablet) && !wantBrowserBar && (
          <div
            style={{
              position: 'absolute',
              top: Math.max(2, Math.floor(bezelPx / 2) - 2),
              left: '50%',
              transform: 'translateX(-50%)',
              width: 4,
              height: 4,
              borderRadius: '50%',
              backgroundColor: 'rgba(148,163,184,0.38)',
              zIndex: 12,
            }}
          />
        )}

        {/* Minimal Editorial / Studio Browser Chrome */}
        {wantBrowserBar && (
          <div
            style={{
              height: browserBarHeight,
              flexShrink: 0,
              backgroundColor: isLight ? '#F6F6F7' : '#141720',
              borderBottom: `1px solid ${isLight ? 'rgba(24,24,27,0.09)' : 'rgba(255,255,255,0.08)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: `0 ${Math.max(12, Math.round(width * 0.018))}px`,
              borderTopLeftRadius: innerRadius,
              borderTopRightRadius: innerRadius,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  backgroundColor: isLight ? '#D4D4D8' : 'rgba(255,255,255,0.22)',
                }}
              />
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  backgroundColor: isLight ? '#D4D4D8' : 'rgba(255,255,255,0.16)',
                }}
              />
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  backgroundColor: isLight ? '#D4D4D8' : 'rgba(255,255,255,0.12)',
                }}
              />
            </div>
            {domain && (
              <div
                style={{
                  fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                  fontSize: Math.max(9, Math.round(browserBarHeight * 0.36)),
                  color: isLight ? '#52525B' : '#94A3B8',
                  letterSpacing: '0.02em',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  maxWidth: '62%',
                }}
              >
                {domain}
              </div>
            )}
            <div style={{ width: 32 }} />
          </div>
        )}

        {/* Smartphone Dynamic Island */}
        {isMobile && (
          <div
            style={{
              position: 'absolute',
              top: bezelPx + Math.max(6, Math.round(width * 0.028)),
              left: '50%',
              transform: 'translateX(-50%)',
              width: Math.round(width * 0.28),
              height: Math.max(9, Math.round(width * 0.05)),
              borderRadius: 999,
              backgroundColor: '#050507',
              boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08)',
              zIndex: 14,
            }}
          />
        )}

        {/* Real High-Resolution Screenshot Viewport */}
        <div
          style={{
            position: 'relative',
            width: innerWidth,
            height: innerHeight,
            borderRadius: wantBrowserBar
              ? `0 0 ${innerRadius}px ${innerRadius}px`
              : innerRadius,
            overflow: 'hidden',
            backgroundColor: isLight ? '#FFFFFF' : '#0A0B0F',
          }}
        >
          <SegmentedScreenshotView
            source={source}
            width={innerWidth}
            height={innerHeight}
            scrollProgress={scrollProgress}
            fallbackBg={isLight ? '#E4E4E7' : '#11131A'}
            fallbackLabel={`${device.toUpperCase()} CAPTURE`}
            zoom={zoom}
            focalX={focalX}
            focalY={focalY}
          />

          {/* Subtle realistic diagonal studio glass reflection (never obscures UI clarity) */}
          {showGlassReflection && profile.frameStyle !== 'architectural-wire' && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'linear-gradient(124deg, rgba(255,255,255,0.075) 0%, rgba(255,255,255,0.02) 24%, transparent 44%, transparent 100%)',
                pointerEvents: 'none',
                zIndex: 8,
              }}
            />
          )}

          {/* Smartphone subtle bottom gesture bar */}
          {isMobile && (
            <div
              style={{
                position: 'absolute',
                bottom: Math.max(5, Math.round(width * 0.02)),
                left: '50%',
                transform: 'translateX(-50%)',
                width: Math.round(width * 0.34),
                height: 3,
                borderRadius: 999,
                backgroundColor: 'rgba(255,255,255,0.35)',
                zIndex: 12,
              }}
            />
          )}
        </div>
      </div>

      {/* Sculpted anodized aluminum laptop deck & thumb lip */}
      {isLaptop && (
        <div
          style={{
            position: 'relative',
            width: Math.round(width * 1.12),
            height: Math.max(11, Math.round(width * 0.019)),
            marginTop: -10,
            borderRadius: '2px 2px 14px 14px',
            background: isLight
              ? 'linear-gradient(180deg, #E4E4E7 0%, #A1A1AA 65%, #71717A 100%)'
              : 'linear-gradient(180deg, #4B505C 0%, #272A32 58%, #14161B 100%)',
            boxShadow: '0 14px 32px rgba(0,0,0,0.52), inset 0 1px 0 rgba(255,255,255,0.28)',
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: Math.round(width * 0.14),
              height: Math.max(3, Math.round(width * 0.006)),
              borderRadius: '0 0 6px 6px',
              backgroundColor: 'rgba(0,0,0,0.32)',
            }}
          />
        </div>
      )}

      {/* Optional Studio Display metallic stand for desktop centerpiece shots */}
      {isDesktop && showDesktopStand && profile.frameStyle === 'metallic-bezel' && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            marginTop: -10,
          }}
        >
          <div
            style={{
              width: Math.round(width * 0.14),
              height: Math.max(26, Math.round(height * 0.085)),
              background: isLight
                ? 'linear-gradient(180deg, #A1A1AA 0%, #D4D4D8 100%)'
                : 'linear-gradient(180deg, #272A33 0%, #3F434F 50%, #1F2129 100%)',
              boxShadow: 'inset 0 2px 6px rgba(0,0,0,0.45)',
            }}
          />
          <div
            style={{
              width: Math.round(width * 0.28),
              height: Math.max(6, Math.round(height * 0.014)),
              borderRadius: '3px 3px 6px 6px',
              background: isLight
                ? 'linear-gradient(180deg, #E4E4E7 0%, #A1A1AA 100%)'
                : 'linear-gradient(180deg, #4A4E5B 0%, #1F222A 100%)',
              boxShadow: '0 10px 26px rgba(0,0,0,0.55)',
            }}
          />
        </div>
      )}

      {label && (
        <div
          style={{
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: Math.max(10, Math.round(width * 0.02)),
            color: profile.textMuted,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
          }}
        >
          {label}
        </div>
      )}
    </div>
  );
};
