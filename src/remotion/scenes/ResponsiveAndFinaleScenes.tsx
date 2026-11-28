import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { DeviceKind } from '../../types/mockup';
import { getLocalizedDeviceLabel, type LocalizedPresentationCopy } from '../descriptions';
import type { RemotionPresetVisualProfile } from '../presets';
import type { RemotionScreenshotSource } from '../types';
import type { PresentationLanguage } from '../../types/video';
import { DeviceFrame } from './DeviceFrame';

interface ResponsiveSceneProps {
  copy: LocalizedPresentationCopy;
  profile: RemotionPresetVisualProfile;
  accent: string;
  screenshots: Partial<Record<DeviceKind, RemotionScreenshotSource>>;
  language: PresentationLanguage;
  showDescriptions: boolean;
  intensityMul: number;
}

const DEVICE_ORDER: DeviceKind[] = ['desktop', 'laptop', 'tablet', 'smartphone'];

function getAvailableDevices(
  screenshots: Partial<Record<DeviceKind, RemotionScreenshotSource>>
): DeviceKind[] {
  const captured = DEVICE_ORDER.filter((d) => Boolean(screenshots[d]?.segments?.length));
  return captured.length > 0 ? captured : ['desktop'];
}

/**
 * Device Transition Scene:
 * Choreographed sequential transformation across the REAL captured responsive devices
 * (Desktop → Laptop → Tablet → Mobile), showing real viewport dimensions and never
 * stretching a desktop screenshot into a smartphone frame.
 */
export const DeviceTransitionScene: React.FC<ResponsiveSceneProps> = ({
  copy,
  profile,
  accent,
  screenshots,
  language,
  showDescriptions,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();

  const devices = getAvailableDevices(screenshots);
  const minDim = Math.min(width, height);
  const isVertical = height > width;

  const slotFrames = Math.max(1, durationInFrames / devices.length);
  const activeIdx = Math.min(devices.length - 1, Math.floor(frame / slotFrames));
  const localFrame = frame - activeIdx * slotFrames;
  const activeDevice = devices[activeIdx];
  const activeShot = screenshots[activeDevice];

  const enter = spring({
    frame: localFrame,
    fps,
    config: profile.springConfig,
  });

  const scrollProgress = interpolate(localFrame, [0, slotFrames], [0, 0.22], {
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });

  // Compute authentic proportional hardware frame dimensions per device kind
  let frameW = Math.round(width * (isVertical ? 0.86 : 0.66));
  let frameH = Math.round(height * (isVertical ? 0.44 : 0.62));
  if (activeDevice === 'laptop') {
    frameW = Math.round(width * (isVertical ? 0.82 : 0.6));
    frameH = Math.round(frameW * 0.625);
  } else if (activeDevice === 'tablet') {
    frameH = Math.round(height * (isVertical ? 0.56 : 0.66));
    frameW = Math.round(frameH * 0.75);
  } else if (activeDevice === 'smartphone') {
    frameH = Math.round(height * (isVertical ? 0.62 : 0.68));
    frameW = Math.round(frameH * 0.48);
  }

  const vp = activeShot?.viewport;
  const vpSpec = vp ? `${vp.width} × ${vp.height}` : '';

  return (
    <AbsoluteFill
      dir={copy.dir}
      style={{
        padding: `${Math.round(height * 0.085)}px ${Math.round(width * 0.06)}px`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: Math.round(height * 0.03),
      }}
    >
      {/* Top Breakpoint Stepper */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 24,
        }}
      >
        {devices.map((dev, idx) => {
          const isCurrent = idx === activeIdx;
          return (
            <div
              key={dev}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
                opacity: isCurrent ? 1 : 0.35,
              }}
            >
              <span
                style={{
                  fontFamily: copy.isRtl ? copy.fontFamilyStack : '"JetBrains Mono", monospace',
                  fontSize: Math.max(11, Math.round(minDim * 0.015)),
                  fontWeight: isCurrent ? 700 : 500,
                  color: isCurrent ? profile.textPrimary : profile.textMuted,
                  letterSpacing: copy.isRtl ? '0' : '0.1em',
                }}
              >
                {getLocalizedDeviceLabel(dev, language)}
              </span>
              <div
                style={{
                  width: isCurrent ? 36 : 14,
                  height: 2,
                  backgroundColor: isCurrent ? accent : profile.borderColor,
                }}
              />
            </div>
          );
        })}
      </div>

      {/* Active Real Hardware Device */}
      <div
        style={{
          transform: `translateY(${(1 - enter) * 32}px) scale(${0.92 + enter * 0.08})`,
          opacity: enter,
        }}
      >
        <DeviceFrame
          device={activeDevice}
          source={activeShot}
          width={frameW}
          height={frameH}
          profile={profile}
          accent={accent}
          domain={copy.footerLabel}
          scrollProgress={scrollProgress}
          label={vpSpec ? `${getLocalizedDeviceLabel(activeDevice, language)} · ${vpSpec}` : undefined}
        />
      </div>

      {showDescriptions && (
        <div
          style={{
            fontFamily: copy.fontFamilyStack,
            fontSize: Math.max(13, Math.round(minDim * 0.019)),
            color: profile.textMuted,
            textAlign: 'center',
            maxWidth: '72%',
          }}
        >
          {copy.description}
        </div>
      )}
    </AbsoluteFill>
  );
};

/**
 * Responsive Showcase Scene:
 * Displays ALL captured responsive devices side-by-side in authentic relative scale
 * (e.g. Desktop + Tablet + Smartphone), scrolling gently in harmony.
 * Strictly renders each device ONLY with its own native capture (zero stretching!).
 */
export const ResponsiveShowcaseScene: React.FC<ResponsiveSceneProps> = ({
  copy,
  profile,
  accent,
  screenshots,
  language,
  showDescriptions,
  intensityMul,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();

  const minDim = Math.min(width, height);
  const isVertical = height > width;
  const available = getAvailableDevices(screenshots);

  // Pick up to 3 most contrasting viewports (Desktop + Tablet + Mobile, or whatever is captured)
  const displayDevices: DeviceKind[] = [];
  if (screenshots.desktop) displayDevices.push('desktop');
  else if (screenshots.laptop) displayDevices.push('laptop');
  if (screenshots.tablet) displayDevices.push('tablet');
  if (screenshots.smartphone) displayDevices.push('smartphone');
  if (displayDevices.length === 0) displayDevices.push(available[0]);

  const scrollProgress = interpolate(
    frame,
    [Math.round(durationInFrames * 0.14), Math.round(durationInFrames * 0.9)],
    [0, 0.32],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.inOut(Easing.cubic),
    }
  );

  const driftX = interpolate(
    frame,
    [0, Math.max(1, durationInFrames)],
    [-14 * intensityMul, 14 * intensityMul]
  );

  const headerEnter = spring({ frame, fps, config: profile.springConfig });

  return (
    <AbsoluteFill
      dir={copy.dir}
      style={{
        padding: `${Math.round(height * 0.085)}px ${Math.round(width * 0.05)}px`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: Math.round(height * 0.035),
      }}
    >
      {showDescriptions && (
        <div
          style={{
            textAlign: 'center',
            maxWidth: '78%',
            opacity: headerEnter,
            transform: `translateY(${(1 - headerEnter) * 18}px)`,
          }}
        >
          <div
            style={{
              fontFamily: copy.isRtl ? copy.fontFamilyStack : '"JetBrains Mono", monospace',
              fontSize: Math.max(11, Math.round(minDim * 0.013)),
              letterSpacing: copy.isRtl ? '0' : '0.16em',
              color: accent,
              fontWeight: 600,
            }}
          >
            {copy.eyebrow}
          </div>
          <div
            style={{
              fontFamily: profile.editorialSerif ? '"Playfair Display", Georgia, serif' : copy.fontFamilyStack,
              fontSize: Math.round(minDim * 0.042),
              fontWeight: profile.headlineWeight,
              color: profile.textPrimary,
              marginTop: 6,
            }}
          >
            {copy.headline}
          </div>
          <div
            style={{
              fontFamily: copy.fontFamilyStack,
              fontSize: Math.max(12, Math.round(minDim * 0.018)),
              color: profile.textMuted,
              marginTop: 6,
            }}
          >
            {copy.description}
          </div>
        </div>
      )}

      {/* Multi-Device Responsive Stage */}
      <div
        style={{
          display: 'flex',
          flexDirection: isVertical && displayDevices.length > 2 ? 'column' : 'row',
          alignItems: 'flex-end',
          justifyContent: 'center',
          gap: Math.round(minDim * 0.032),
          transform: `translateX(${isVertical ? 0 : driftX}px)`,
        }}
      >
        {displayDevices.map((dev, idx) => {
          const shot = screenshots[dev];
          const devSpring = spring({
            frame: Math.max(0, frame - idx * 7),
            fps,
            config: profile.springConfig,
          });

          let w = Math.round(width * 0.46);
          let h = Math.round(height * 0.52);
          if (displayDevices.length === 1) {
            w = Math.round(width * (isVertical ? 0.86 : 0.7));
            h = Math.round(height * (isVertical ? 0.46 : 0.58));
          } else if (dev === 'desktop' || dev === 'laptop') {
            w = Math.round(width * (isVertical ? 0.82 : 0.46));
            h = Math.round(w * 0.58);
          } else if (dev === 'tablet') {
            h = Math.round(height * (isVertical ? 0.34 : 0.48));
            w = Math.round(h * 0.75);
          } else if (dev === 'smartphone') {
            h = Math.round(height * (isVertical ? 0.34 : 0.44));
            w = Math.round(h * 0.48);
          }

          return (
            <div
              key={dev}
              style={{
                opacity: devSpring,
                transform: `translateY(${(1 - devSpring) * 44}px)`,
              }}
            >
              <DeviceFrame
                device={dev}
                source={shot}
                width={w}
                height={h}
                profile={profile}
                accent={accent}
                domain={copy.footerLabel}
                scrollProgress={scrollProgress}
                label={
                  shot?.viewport
                    ? `${getLocalizedDeviceLabel(dev, language)} · ${shot.viewport.width}px`
                    : getLocalizedDeviceLabel(dev, language)
                }
              />
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/**
 * Multi-Device Final Reveal Scene:
 * Signature closing hero tableau combining all captured responsive devices with
 * slow studio pull-back and clean closing brand + URL lockup.
 */
export const MultiDeviceFinaleScene: React.FC<ResponsiveSceneProps> = ({
  copy,
  profile,
  accent,
  screenshots,
  intensityMul,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();

  const minDim = Math.min(width, height);
  const isVertical = height > width;
  const enter = spring({ frame, fps, config: profile.springConfig });
  const textEnter = spring({ frame: Math.max(0, frame - 10), fps, config: profile.springConfig });

  const pullBack = interpolate(
    frame,
    [0, Math.max(1, durationInFrames)],
    [1 + 0.045 * intensityMul, 1]
  );

  const hasDesktop = Boolean(screenshots.desktop?.segments?.length);
  const hasLaptop = Boolean(screenshots.laptop?.segments?.length);
  const hasTablet = Boolean(screenshots.tablet?.segments?.length);
  const hasPhone = Boolean(screenshots.smartphone?.segments?.length);

  const mainShot = screenshots.desktop || screenshots.laptop || screenshots.tablet || screenshots.smartphone;
  const mainDevice: DeviceKind = hasDesktop
    ? 'desktop'
    : hasLaptop
      ? 'laptop'
      : hasTablet
        ? 'tablet'
        : 'smartphone';

  const centerW = Math.round(width * (isVertical ? 0.84 : 0.56));
  const centerH = Math.round(isVertical ? centerW * 0.62 : Math.min(height * 0.54, centerW * 0.58));

  const tabletH = Math.round(centerH * 0.72);
  const tabletW = Math.round(tabletH * 0.75);

  const phoneH = Math.round(centerH * 0.64);
  const phoneW = Math.round(phoneH * 0.48);

  return (
    <AbsoluteFill
      dir={copy.dir}
      style={{
        padding: `${Math.round(height * 0.08)}px ${Math.round(width * 0.06)}px`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: Math.round(height * 0.04),
        transform: `scale(${pullBack})`,
      }}
    >
      {/* Layered Studio Hardware Ensemble */}
      <div
        style={{
          position: 'relative',
          width: isVertical ? width * 0.9 : Math.round(width * 0.78),
          height: centerH + Math.round(height * 0.05),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Center Primary Display */}
        <div
          style={{
            opacity: enter,
            transform: `translateY(${(1 - enter) * 24}px)`,
            zIndex: 2,
          }}
        >
          <DeviceFrame
            device={mainDevice}
            source={mainShot}
            width={centerW}
            height={centerH}
            profile={profile}
            accent={accent}
            domain={copy.footerLabel}
            scrollProgress={0}
          />
        </div>

        {/* Left Secondary Tablet (only rendered if real tablet screenshot exists) */}
        {hasTablet && !isVertical && (
          <div
            style={{
              position: 'absolute',
              left: Math.round(width * 0.02),
              bottom: 0,
              zIndex: 3,
              opacity: enter,
              transform: `translateX(${(1 - enter) * -50}px)`,
            }}
          >
            <DeviceFrame
              device="tablet"
              source={screenshots.tablet}
              width={tabletW}
              height={tabletH}
              profile={profile}
              accent={accent}
              scrollProgress={0}
            />
          </div>
        )}

        {/* Right Foreground Smartphone (only rendered if real mobile screenshot exists) */}
        {hasPhone && (
          <div
            style={{
              position: 'absolute',
              right: isVertical ? Math.round(width * 0.04) : Math.round(width * 0.045),
              bottom: -Math.round(height * 0.01),
              zIndex: 4,
              opacity: enter,
              transform: `translateX(${(1 - enter) * 50}px)`,
            }}
          >
            <DeviceFrame
              device="smartphone"
              source={screenshots.smartphone}
              width={phoneW}
              height={phoneH}
              profile={profile}
              accent={accent}
              scrollProgress={0}
            />
          </div>
        )}
      </div>

      {/* Closing Signature Brand & URL Lockup */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 10,
          opacity: textEnter,
          transform: `translateY(${(1 - textEnter) * 20}px)`,
        }}
      >
        <div
          style={{
            fontFamily: profile.editorialSerif ? '"Playfair Display", Georgia, serif' : copy.fontFamilyStack,
            fontSize: Math.round(minDim * 0.056),
            fontWeight: profile.headlineWeight,
            letterSpacing: copy.isRtl ? '0' : profile.headlineTracking,
            color: profile.textPrimary,
            lineHeight: 1.08,
          }}
        >
          {copy.headline}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 28, height: 2, backgroundColor: accent }} />
          <span
            style={{
              fontFamily: '"JetBrains Mono", monospace',
              fontSize: Math.max(13, Math.round(minDim * 0.02)),
              color: accent,
              letterSpacing: '0.06em',
            }}
          >
            {copy.footerLabel}
          </span>
          <div style={{ width: 28, height: 2, backgroundColor: accent }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
