import { DEVICE_FINISH_PALETTES, DEVICE_SPECS } from './deviceSpecs';
import { computeScreenshotPlacement } from './geometry';
import type { BackgroundConfig, DeviceTransform } from '../types/mockup';

/**
 * Draws a rounded rectangle path on a 2D canvas context.
 */
export function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Renders the background layer (solid, linear gradient, radial gradient, or transparent).
 */
export function drawBackgroundToContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  background: BackgroundConfig,
  forceTransparent = false
): void {
  ctx.clearRect(0, 0, width, height);

  if (forceTransparent || background.type === 'transparent' || background.opacity <= 0) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, background.opacity));

  if (background.type === 'solid') {
    ctx.fillStyle = background.color;
    ctx.fillRect(0, 0, width, height);
  } else if (background.type === 'linear-gradient') {
    const angleRad = ((background.gradientAngle - 90) * Math.PI) / 180;
    const cx = width / 2;
    const cy = height / 2;
    const halfDiag = Math.sqrt(width * width + height * height) / 2;
    const x0 = cx - Math.cos(angleRad) * halfDiag;
    const y0 = cy - Math.sin(angleRad) * halfDiag;
    const x1 = cx + Math.cos(angleRad) * halfDiag;
    const y1 = cy + Math.sin(angleRad) * halfDiag;

    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, background.gradientFrom);
    if (background.gradientVia) {
      grad.addColorStop(0.5, background.gradientVia);
    }
    grad.addColorStop(1, background.gradientTo);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (background.type === 'radial-gradient') {
    const cx = width / 2;
    const cy = height * 0.44;
    const radius = Math.max(width, height) * 0.72;
    const grad = ctx.createRadialGradient(cx, cy, radius * 0.05, cx, cy, radius);
    grad.addColorStop(0, background.gradientFrom);
    if (background.gradientVia) {
      grad.addColorStop(0.5, background.gradientVia);
    }
    grad.addColorStop(1, background.gradientTo);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

function drawScreenContent(
  ctx: CanvasRenderingContext2D,
  device: DeviceTransform,
  image: HTMLImageElement | null,
  screenRect: { x: number; y: number; width: number; height: number; radius: number },
  viewportLabel: string
): void {
  ctx.save();
  traceRoundedRect(ctx, screenRect.x, screenRect.y, screenRect.width, screenRect.height, screenRect.radius);
  ctx.clip();

  // Base screen backing
  ctx.fillStyle = '#0D0E12';
  ctx.fillRect(screenRect.x, screenRect.y, screenRect.width, screenRect.height);

  if (image && image.naturalWidth > 0 && image.naturalHeight > 0) {
    const placement = computeScreenshotPlacement(
      image.naturalWidth,
      image.naturalHeight,
      screenRect,
      device.fitMode,
      device.cropOffsetX,
      device.cropOffsetY,
      device.cropZoom
    );
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      image,
      placement.sx,
      placement.sy,
      placement.sWidth,
      placement.sHeight,
      placement.dx,
      placement.dy,
      placement.dWidth,
      placement.dHeight
    );
  } else {
    // Clean studio placeholder surface showing viewport dimensions
    const grad = ctx.createLinearGradient(
      screenRect.x,
      screenRect.y,
      screenRect.x + screenRect.width,
      screenRect.y + screenRect.height
    );
    grad.addColorStop(0, '#14171F');
    grad.addColorStop(1, '#0B0C10');
    ctx.fillStyle = grad;
    ctx.fillRect(screenRect.x, screenRect.y, screenRect.width, screenRect.height);

    // Subtle registration crosshair lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(screenRect.x + screenRect.width / 2, screenRect.y);
    ctx.lineTo(screenRect.x + screenRect.width / 2, screenRect.y + screenRect.height);
    ctx.moveTo(screenRect.x, screenRect.y + screenRect.height / 2);
    ctx.lineTo(screenRect.x + screenRect.width, screenRect.y + screenRect.height / 2);
    ctx.stroke();

    const [deviceLabel, dimsLabel] = viewportLabel.split(' · ');
    const fontSize = Math.max(10, Math.min(18, screenRect.width * 0.042));
    const cx = screenRect.x + screenRect.width / 2;
    const cy = screenRect.y + screenRect.height / 2;
    ctx.fillStyle = 'rgba(228, 228, 231, 0.45)';
    ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (dimsLabel) {
      ctx.fillText(deviceLabel, cx, cy - fontSize * 0.72);
      ctx.fillStyle = 'rgba(161, 161, 170, 0.38)';
      ctx.font = `500 ${Math.round(fontSize * 0.85)}px "JetBrains Mono", monospace`;
      ctx.fillText(dimsLabel, cx, cy + fontSize * 0.72);
    } else {
      ctx.fillText(viewportLabel, cx, cy);
    }
  }

  // Subtle realistic glass reflection sheen across top-left corner
  const glassGrad = ctx.createLinearGradient(
    screenRect.x,
    screenRect.y,
    screenRect.x + screenRect.width * 0.55,
    screenRect.y + screenRect.height * 0.55
  );
  glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.045)');
  glassGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.01)');
  glassGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glassGrad;
  ctx.fillRect(screenRect.x, screenRect.y, screenRect.width, screenRect.height);

  ctx.restore();
}

function drawDesktopHardware(
  ctx: CanvasRenderingContext2D,
  device: DeviceTransform,
  image: HTMLImageElement | null,
  globalShadow: number
): void {
  const spec = DEVICE_SPECS.desktop;
  const pal = DEVICE_FINISH_PALETTES[device.finish];
  const shadowStrength = Math.max(0, Math.min(1, device.shadowIntensity * globalShadow));

  // Stand contact shadow
  if (shadowStrength > 0.02) {
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${0.55 * shadowStrength})`;
    ctx.filter = 'blur(14px)';
    ctx.beginPath();
    ctx.ellipse(480, 662, 165, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Sculpted aluminum stand neck
  ctx.save();
  const neckGrad = ctx.createLinearGradient(480, 550, 480, 656);
  neckGrad.addColorStop(0, pal.metalDark);
  neckGrad.addColorStop(0.18, pal.metalMid);
  neckGrad.addColorStop(0.55, pal.metalLight);
  neckGrad.addColorStop(1, pal.metalMid);

  ctx.beginPath();
  ctx.moveTo(412, 554);
  ctx.lineTo(548, 554);
  ctx.lineTo(568, 650);
  ctx.lineTo(392, 650);
  ctx.closePath();
  ctx.fillStyle = neckGrad;
  ctx.fill();

  // Under-monitor overhang shadow on stand neck
  const overhangGrad = ctx.createLinearGradient(480, 554, 480, 588);
  overhangGrad.addColorStop(0, 'rgba(0,0,0,0.48)');
  overhangGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = overhangGrad;
  ctx.fill();

  // Stand foot plate
  const footGrad = ctx.createLinearGradient(342, 646, 618, 668);
  footGrad.addColorStop(0, pal.metalDark);
  footGrad.addColorStop(0.25, pal.metalLight);
  footGrad.addColorStop(0.75, pal.metalLight);
  footGrad.addColorStop(1, pal.metalDark);
  traceRoundedRect(ctx, 342, 646, 276, 18, 6);
  ctx.fillStyle = footGrad;
  ctx.fill();

  // Front specular edge of foot plate
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(346, 647);
  ctx.lineTo(614, 647);
  ctx.stroke();
  ctx.restore();

  // Display enclosure shadow
  ctx.save();
  if (shadowStrength > 0.02) {
    ctx.shadowColor = `rgba(0, 0, 0, ${0.72 * shadowStrength})`;
    ctx.shadowBlur = 42 * shadowStrength;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 20 * shadowStrength;
  }

  // Outer metallic rim
  const outerGrad = ctx.createLinearGradient(0, 0, 960, 558);
  outerGrad.addColorStop(0, pal.rimHighlight);
  outerGrad.addColorStop(0.5, pal.rimOuter);
  outerGrad.addColorStop(1, pal.rimShadow);
  traceRoundedRect(ctx, 0, 0, 960, 558, 22);
  ctx.fillStyle = outerGrad;
  ctx.fill();
  ctx.restore();

  // Black glass front bezel
  traceRoundedRect(ctx, 3, 3, 954, 552, 19);
  ctx.fillStyle = pal.bezel;
  ctx.fill();

  // Inner bezel subtle border
  traceRoundedRect(ctx, 23, 23, 914, 515, 7);
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Top center webcam lens
  ctx.beginPath();
  ctx.arc(480, 13, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = '#181C26';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(479.2, 12.2, 1.1, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(96, 165, 250, 0.55)';
  ctx.fill();

  drawScreenContent(ctx, device, image, spec.screenRect, 'DESKTOP · 1920×1080');
}

function drawLaptopHardware(
  ctx: CanvasRenderingContext2D,
  device: DeviceTransform,
  image: HTMLImageElement | null,
  globalShadow: number
): void {
  const spec = DEVICE_SPECS.laptop;
  const pal = DEVICE_FINISH_PALETTES[device.finish];
  const shadowStrength = Math.max(0, Math.min(1, device.shadowIntensity * globalShadow));

  // Ground shadow under base
  if (shadowStrength > 0.02) {
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${0.65 * shadowStrength})`;
    ctx.filter = 'blur(16px)';
    ctx.beginPath();
    ctx.ellipse(340, 418, 325, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Screen Lid with cast shadow
  ctx.save();
  if (shadowStrength > 0.02) {
    ctx.shadowColor = `rgba(0, 0, 0, ${0.65 * shadowStrength})`;
    ctx.shadowBlur = 32 * shadowStrength;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 14 * shadowStrength;
  }
  const lidOuter = ctx.createLinearGradient(68, 0, 612, 356);
  lidOuter.addColorStop(0, pal.rimHighlight);
  lidOuter.addColorStop(0.5, pal.rimOuter);
  lidOuter.addColorStop(1, pal.rimShadow);
  traceRoundedRect(ctx, 68, 0, 544, 356, 16);
  ctx.fillStyle = lidOuter;
  ctx.fill();
  ctx.restore();

  // Inner black glass bezel
  traceRoundedRect(ctx, 71, 3, 538, 350, 14);
  ctx.fillStyle = pal.bezel;
  ctx.fill();

  // Screen content
  drawScreenContent(ctx, device, image, spec.screenRect, 'LAPTOP · 1440×900');

  // Subtle webcam dot / top notch accent
  ctx.beginPath();
  ctx.arc(340, 10, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = '#19202B';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(339.4, 9.4, 0.9, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(96, 165, 250, 0.6)';
  ctx.fill();

  // Hinge bar
  traceRoundedRect(ctx, 98, 351, 484, 7, 2);
  ctx.fillStyle = '#111216';
  ctx.fill();

  // Perspective aluminum unibody base deck (expanding trapezoid from hinge to front lip)
  ctx.save();
  const deckGrad = ctx.createLinearGradient(0, 356, 0, 420);
  deckGrad.addColorStop(0, pal.metalLight);
  deckGrad.addColorStop(0.7, pal.deckBg);
  deckGrad.addColorStop(1, pal.metalDark);

  ctx.beginPath();
  ctx.moveTo(64, 356);
  ctx.lineTo(616, 356);
  ctx.lineTo(676, 408);
  ctx.quadraticCurveTo(680, 416, 668, 418);
  ctx.lineTo(12, 418);
  ctx.quadraticCurveTo(0, 416, 4, 408);
  ctx.closePath();
  ctx.fillStyle = deckGrad;
  ctx.fill();

  // Front vertical edge lip
  const lipGrad = ctx.createLinearGradient(4, 412, 676, 412);
  lipGrad.addColorStop(0, pal.metalDark);
  lipGrad.addColorStop(0.2, pal.metalLight);
  lipGrad.addColorStop(0.8, pal.metalLight);
  lipGrad.addColorStop(1, pal.metalDark);
  ctx.beginPath();
  ctx.moveTo(6, 410);
  ctx.lineTo(674, 410);
  ctx.lineTo(668, 419);
  ctx.lineTo(12, 419);
  ctx.closePath();
  ctx.fillStyle = lipGrad;
  ctx.fill();

  // Center thumb indent notch
  traceRoundedRect(ctx, 300, 410, 80, 5, 2.5);
  ctx.fillStyle = pal.metalDark;
  ctx.fill();

  // Recessed keyboard well trapezoid
  ctx.beginPath();
  ctx.moveTo(106, 362);
  ctx.lineTo(574, 362);
  ctx.lineTo(598, 389);
  ctx.lineTo(82, 389);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.fill();

  // 5 perspective key rows
  for (let row = 0; row < 5; row++) {
    const t0 = row / 5;
    const t1 = (row + 0.72) / 5;
    const y0 = 363.5 + t0 * 24;
    const y1 = 363.5 + t1 * 24;
    const left0 = 110 - t0 * 24;
    const right0 = 570 + t0 * 24;
    const left1 = 110 - t1 * 24;
    const right1 = 570 + t1 * 24;

    const keyCount = row === 4 ? 10 : 14;
    for (let col = 0; col < keyCount; col++) {
      const k0 = col / keyCount;
      const k1 = (col + 0.84) / keyCount;
      const xTopL = left0 + (right0 - left0) * k0;
      const xTopR = left0 + (right0 - left0) * k1;
      const xBotL = left1 + (right1 - left1) * k0;
      const xBotR = left1 + (right1 - left1) * k1;

      ctx.beginPath();
      ctx.moveTo(xTopL, y0);
      ctx.lineTo(xTopR, y0);
      ctx.lineTo(xBotR, y1);
      ctx.lineTo(xBotL, y1);
      ctx.closePath();
      ctx.fillStyle = pal.keycap;
      ctx.fill();
    }
  }

  // Trackpad trapezoid
  ctx.beginPath();
  ctx.moveTo(260, 392);
  ctx.lineTo(420, 392);
  ctx.lineTo(428, 408);
  ctx.lineTo(252, 408);
  ctx.closePath();
  ctx.fillStyle = pal.trackpad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.restore();
}

function drawTabletHardware(
  ctx: CanvasRenderingContext2D,
  device: DeviceTransform,
  image: HTMLImageElement | null,
  globalShadow: number
): void {
  const spec = DEVICE_SPECS.tablet;
  const pal = DEVICE_FINISH_PALETTES[device.finish];
  const shadowStrength = Math.max(0, Math.min(1, device.shadowIntensity * globalShadow));

  ctx.save();
  if (shadowStrength > 0.02) {
    ctx.shadowColor = `rgba(0, 0, 0, ${0.72 * shadowStrength})`;
    ctx.shadowBlur = 34 * shadowStrength;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 16 * shadowStrength;
  }

  // Outer machined chassis
  const outerGrad = ctx.createLinearGradient(0, 0, spec.baseWidth, spec.baseHeight);
  outerGrad.addColorStop(0, pal.rimHighlight);
  outerGrad.addColorStop(0.45, pal.rimOuter);
  outerGrad.addColorStop(1, pal.rimShadow);
  traceRoundedRect(ctx, 0, 0, spec.baseWidth, spec.baseHeight, 24);
  ctx.fillStyle = outerGrad;
  ctx.fill();
  ctx.restore();

  // Top power button + side volume buttons
  ctx.fillStyle = pal.rimOuter;
  ctx.fillRect(spec.baseWidth - 1, 56, 2.5, 28);
  ctx.fillRect(spec.baseWidth - 1, 94, 2.5, 28);

  // Black front glass bezel
  traceRoundedRect(ctx, 3, 3, spec.baseWidth - 6, spec.baseHeight - 6, 21);
  ctx.fillStyle = pal.bezel;
  ctx.fill();

  // Top center camera
  ctx.beginPath();
  ctx.arc(spec.baseWidth / 2, 12.5, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#181C26';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(spec.baseWidth / 2 - 0.7, 11.8, 1, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(96, 165, 250, 0.55)';
  ctx.fill();

  drawScreenContent(ctx, device, image, spec.screenRect, 'TABLET · 768×1024');
}

function drawSmartphoneHardware(
  ctx: CanvasRenderingContext2D,
  device: DeviceTransform,
  image: HTMLImageElement | null,
  globalShadow: number
): void {
  const spec = DEVICE_SPECS.smartphone;
  const pal = DEVICE_FINISH_PALETTES[device.finish];
  const shadowStrength = Math.max(0, Math.min(1, device.shadowIntensity * globalShadow));

  ctx.save();
  if (shadowStrength > 0.02) {
    ctx.shadowColor = `rgba(0, 0, 0, ${0.78 * shadowStrength})`;
    ctx.shadowBlur = 30 * shadowStrength;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 16 * shadowStrength;
  }

  // Titanium/aluminum frame rim
  const outerGrad = ctx.createLinearGradient(0, 0, spec.baseWidth, spec.baseHeight);
  outerGrad.addColorStop(0, pal.rimHighlight);
  outerGrad.addColorStop(0.5, pal.rimOuter);
  outerGrad.addColorStop(1, pal.rimShadow);
  traceRoundedRect(ctx, 0, 0, spec.baseWidth, spec.baseHeight, 34);
  ctx.fillStyle = outerGrad;
  ctx.fill();
  ctx.restore();

  // Tactile side buttons
  ctx.fillStyle = pal.rimOuter;
  ctx.fillRect(-2, 74, 2.5, 18); // Action button
  ctx.fillRect(-2, 104, 2.5, 28); // Vol up
  ctx.fillRect(-2, 140, 2.5, 28); // Vol down
  ctx.fillRect(spec.baseWidth - 0.5, 114, 2.5, 42); // Power button

  // Front glass bezel
  traceRoundedRect(ctx, 3.5, 3.5, spec.baseWidth - 7, spec.baseHeight - 7, 30.5);
  ctx.fillStyle = pal.bezel;
  ctx.fill();

  // Screen content
  drawScreenContent(ctx, device, image, spec.screenRect, 'MOBILE · 390×844');

  // Dynamic Island pill over top edge of display
  const pillW = 48;
  const pillH = 13;
  const pillX = (spec.baseWidth - pillW) / 2;
  const pillY = 18;
  traceRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = '#050608';
  ctx.fill();

  // Subtle front camera lens inside Dynamic Island
  ctx.beginPath();
  ctx.arc(pillX + pillW - 10, pillY + pillH / 2, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#121826';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(pillX + pillW - 10.8, pillY + pillH / 2 - 0.8, 1.1, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(96, 165, 250, 0.65)';
  ctx.fill();
}

/**
 * Renders a complete device (hardware frame + clipped screenshot + shadows) into a Canvas 2D context
 * using the device's transform in stage space (center-pivot rotation).
 */
export function drawDeviceToContext(
  ctx: CanvasRenderingContext2D,
  device: DeviceTransform,
  image: HTMLImageElement | null,
  globalShadowIntensity = 1
): void {
  if (!device.visible || device.opacity <= 0) return;

  const spec = DEVICE_SPECS[device.id];
  const w = spec.baseWidth * device.scale;
  const h = spec.baseHeight * device.scale;
  const cx = device.x + w / 2;
  const cy = device.y + h / 2;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, device.opacity));
  ctx.translate(cx, cy);
  if (device.rotation !== 0) {
    ctx.rotate((device.rotation * Math.PI) / 180);
  }
  ctx.scale(device.scale, device.scale);
  ctx.translate(-spec.baseWidth / 2, -spec.baseHeight / 2);

  drawDeviceHardwareOnly(ctx, device, image, globalShadowIntensity);

  ctx.restore();
}

/**
 * Draws the device at local (0, 0) in unscaled device coordinates (`0..baseWidth`, `0..baseHeight`).
 * Used directly by Konva custom shapes so Konva's native node transforms/Transformer manage scale & rotation.
 */
export function drawDeviceHardwareOnly(
  ctx: CanvasRenderingContext2D,
  device: DeviceTransform,
  image: HTMLImageElement | null,
  globalShadowIntensity = 1
): void {
  switch (device.id) {
    case 'desktop':
      drawDesktopHardware(ctx, device, image, globalShadowIntensity);
      break;
    case 'laptop':
      drawLaptopHardware(ctx, device, image, globalShadowIntensity);
      break;
    case 'tablet':
      drawTabletHardware(ctx, device, image, globalShadowIntensity);
      break;
    case 'smartphone':
      drawSmartphoneHardware(ctx, device, image, globalShadowIntensity);
      break;
  }
}
