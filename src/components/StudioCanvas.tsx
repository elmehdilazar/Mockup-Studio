import { useEffect, useRef, useState } from 'react';
import { Stage, Layer, Rect, Shape, Transformer, Line } from 'react-konva';
import type Konva from 'konva';
import {
  AlignCenter,
  Hand,
  Loader2,
  Maximize2,
  Move,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DEVICE_SPECS, STAGE_HEIGHT, STAGE_WIDTH } from '../lib/deviceSpecs';
import { drawBackgroundToContext, drawDeviceHardwareOnly } from '../lib/deviceRenderer';
import { computeSnapAlignment, type SnapGuide } from '../lib/geometry';
import type {
  BackgroundConfig,
  DeviceCaptureStatus,
  DeviceKind,
  DeviceTransform,
  ScreenshotAsset,
} from '../types/mockup';

interface StudioCanvasProps {
  templateId: string;
  devices: Record<DeviceKind, DeviceTransform>;
  screenshots: Partial<Record<DeviceKind, ScreenshotAsset>>;
  background: BackgroundConfig;
  selectedDeviceId: DeviceKind | null;
  onSelectDevice: (id: DeviceKind | null) => void;
  onUpdateDevice: (id: DeviceKind, patch: Partial<DeviceTransform>, recordHistory?: boolean) => void;
  onCenterComposition: () => void;
  panScreenMode: boolean;
  onTogglePanScreenMode: (enabled: boolean) => void;
  isCapturing: boolean;
  captureStatuses: Record<DeviceKind, DeviceCaptureStatus>;
}

export function StudioCanvas({
  templateId,
  devices,
  screenshots,
  background,
  selectedDeviceId,
  onSelectDevice,
  onUpdateDevice,
  onCenterComposition,
  panScreenMode,
  onTogglePanScreenMode,
  isCapturing,
  captureStatuses,
}: StudioCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const deviceLayerRef = useRef<Konva.Layer | null>(null);
  const shapeRefs = useRef<Partial<Record<DeviceKind, Konva.Shape | null>>>({});

  const [containerSize, setContainerSize] = useState({ width: 960, height: 600 });
  const [zoom, setZoom] = useState<number>(1);
  const [autoFitScale, setAutoFitScale] = useState<number>(0.45);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [loadedImages, setLoadedImages] = useState<Partial<Record<DeviceKind, HTMLImageElement>>>({});
  const panDragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  // Load screenshot HTMLImageElements cleanly whenever dataUrls change
  useEffect(() => {
    let cancelled = false;
    const kinds: DeviceKind[] = ['desktop', 'laptop', 'tablet', 'smartphone'];

    kinds.forEach((kind) => {
      const asset = screenshots[kind];
      if (!asset?.dataUrl) {
        setLoadedImages((prev) => {
          if (!prev[kind]) return prev;
          const next = { ...prev };
          delete next[kind];
          return next;
        });
        return;
      }

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        setLoadedImages((prev) => ({ ...prev, [kind]: img }));
        deviceLayerRef.current?.batchDraw();
      };
      img.src = asset.dataUrl;
    });

    return () => {
      cancelled = true;
    };
  }, [screenshots]);

  // Measure workspace viewport and compute responsive fit scale
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(320, rect.width);
      const h = Math.max(240, rect.height);
      setContainerSize((prev) =>
        Math.abs(prev.width - w) < 1 && Math.abs(prev.height - h) < 1
          ? prev
          : { width: w, height: h }
      );

      const pad = 48;
      const fit = Math.min((w - pad) / STAGE_WIDTH, (h - pad) / STAGE_HEIGHT);
      const clampedFit = Math.max(0.15, Math.min(1.2, fit));
      setAutoFitScale((prev) => (Math.abs(prev - clampedFit) < 0.001 ? prev : clampedFit));
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Attach Konva Transformer to currently selected visible device
  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    if (selectedDeviceId && devices[selectedDeviceId]?.visible && !panScreenMode) {
      const node = shapeRefs.current[selectedDeviceId];
      if (node) {
        tr.nodes([node]);
        tr.getLayer()?.batchDraw();
        return;
      }
    }
    tr.nodes([]);
    tr.getLayer()?.batchDraw();
  }, [selectedDeviceId, devices, panScreenMode]);

  // Force redraw when device transforms, finishes, shadows, or images change
  useEffect(() => {
    deviceLayerRef.current?.batchDraw();
  }, [devices, loadedImages, background]);

  const effectiveScale = autoFitScale * zoom;
  const stagePixelWidth = Math.round(STAGE_WIDTH * effectiveScale);
  const stagePixelHeight = Math.round(STAGE_HEIGHT * effectiveScale);

  const orderedDevices = (Object.values(devices) as DeviceTransform[])
    .filter((d) => d.visible)
    .sort((a, b) => a.zIndex - b.zIndex);

  const activeCapturingCount = Object.values(captureStatuses).filter(
    (s) => s.status === 'capturing' || s.status === 'pending'
  ).length;

  return (
    <main className="flex-1 min-h-[320px] flex flex-col bg-[#08080A] overflow-hidden relative">
      {/* Canvas Viewport */}
      <div
        ref={containerRef}
        data-testid="studio-canvas"
        data-template-id={templateId}
        data-visible-devices={orderedDevices.map((d) => d.id).join(',')}
        className="flex-1 overflow-auto flex items-center justify-center p-6 relative"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 45%, rgba(39, 39, 42, 0.25) 0%, rgba(9, 9, 11, 0.9) 100%)',
        }}
      >
        <div
          className="relative shadow-2xl ring-1 ring-zinc-800/90 rounded-sm overflow-hidden shrink-0"
          style={{
            width: stagePixelWidth,
            height: stagePixelHeight,
            minWidth: Math.min(stagePixelWidth, containerSize.width),
            backgroundImage:
              background.type === 'transparent' || background.opacity < 1
                ? 'linear-gradient(45deg, #1c1c21 25%, transparent 25%), linear-gradient(-45deg, #1c1c21 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1c1c21 75%), linear-gradient(-45deg, transparent 75%, #1c1c21 75%)'
                : undefined,
            backgroundSize: '20px 20px',
            backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0',
            backgroundColor: background.type === 'transparent' ? '#121216' : undefined,
          }}
        >
          <Stage
            ref={stageRef}
            width={stagePixelWidth}
            height={stagePixelHeight}
            scaleX={effectiveScale}
            scaleY={effectiveScale}
            onMouseDown={(e) => {
              if (e.target === e.target.getStage() || e.target.name() === 'studio-bg') {
                onSelectDevice(null);
                onTogglePanScreenMode(false);
              }
            }}
          >
            {/* Background Layer */}
            <Layer listening={true}>
              <Shape
                name="studio-bg"
                x={0}
                y={0}
                width={STAGE_WIDTH}
                height={STAGE_HEIGHT}
                sceneFunc={(context) => {
                  const ctx = (context as unknown as { _context: CanvasRenderingContext2D })._context;
                  drawBackgroundToContext(ctx, STAGE_WIDTH, STAGE_HEIGHT, background, false);
                }}
                hitFunc={(context, shape) => {
                  context.beginPath();
                  context.rect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
                  context.closePath();
                  context.fillStrokeShape(shape);
                }}
              />
            </Layer>

            {/* Devices & Alignment Guides Layer */}
            <Layer ref={deviceLayerRef}>
              {orderedDevices.map((dev) => {
                const spec = DEVICE_SPECS[dev.id];
                const isSelected = selectedDeviceId === dev.id;
                const canPanThisScreen = panScreenMode && isSelected && Boolean(loadedImages[dev.id]);
                const w = spec.baseWidth * dev.scale;
                const h = spec.baseHeight * dev.scale;

                return (
                  <Shape
                    key={dev.id}
                    ref={(node) => {
                      shapeRefs.current[dev.id] = node;
                    }}
                    id={`device-${dev.id}`}
                    x={dev.x + w / 2}
                    y={dev.y + h / 2}
                    width={spec.baseWidth}
                    height={spec.baseHeight}
                    offsetX={spec.baseWidth / 2}
                    offsetY={spec.baseHeight / 2}
                    scaleX={dev.scale}
                    scaleY={dev.scale}
                    rotation={dev.rotation}
                    opacity={dev.opacity}
                    draggable={!canPanThisScreen}
                    onClick={() => onSelectDevice(dev.id)}
                    onTap={() => onSelectDevice(dev.id)}
                    onDblClick={() => {
                      onSelectDevice(dev.id);
                      if (loadedImages[dev.id]) {
                        onTogglePanScreenMode(!panScreenMode);
                      }
                    }}
                    onMouseDown={(e) => {
                      onSelectDevice(dev.id);
                      if (canPanThisScreen) {
                        e.cancelBubble = true;
                        panDragRef.current = {
                          active: true,
                          lastX: e.evt.clientX,
                          lastY: e.evt.clientY,
                        };
                      }
                    }}
                    onMouseMove={(e) => {
                      if (!canPanThisScreen || !panDragRef.current.active) return;
                      const dx = e.evt.clientX - panDragRef.current.lastX;
                      const dy = e.evt.clientY - panDragRef.current.lastY;
                      panDragRef.current.lastX = e.evt.clientX;
                      panDragRef.current.lastY = e.evt.clientY;
                      onUpdateDevice(
                        dev.id,
                        {
                          cropOffsetX: Math.max(-1, Math.min(1, dev.cropOffsetX - dx * 0.004)),
                          cropOffsetY: Math.max(-1, Math.min(1, dev.cropOffsetY - dy * 0.004)),
                        },
                        false
                      );
                    }}
                    onMouseUp={() => {
                      if (panDragRef.current.active) {
                        panDragRef.current.active = false;
                        onUpdateDevice(dev.id, {}, true);
                      }
                    }}
                    onDragStart={() => {
                      onSelectDevice(dev.id);
                    }}
                    onDragMove={(e) => {
                      const node = e.target;
                      const rawX = node.x() - w / 2;
                      const rawY = node.y() - h / 2;
                      const snapped = computeSnapAlignment(
                        dev.id,
                        rawX,
                        rawY,
                        devices,
                        STAGE_WIDTH,
                        STAGE_HEIGHT,
                        12
                      );
                      node.x(snapped.x + w / 2);
                      node.y(snapped.y + h / 2);
                      setSnapGuides(snapped.guides);
                    }}
                    onDragEnd={(e) => {
                      const node = e.target;
                      setSnapGuides([]);
                      const finalX = Math.round(node.x() - w / 2);
                      const finalY = Math.round(node.y() - h / 2);
                      onUpdateDevice(dev.id, { x: finalX, y: finalY }, true);
                    }}
                    onTransformEnd={(e) => {
                      const node = e.target;
                      const nextScale = Math.max(0.25, Math.min(3.5, Math.round(node.scaleX() * 100) / 100));
                      const nextW = spec.baseWidth * nextScale;
                      const nextH = spec.baseHeight * nextScale;
                      const nextX = Math.round(node.x() - nextW / 2);
                      const nextY = Math.round(node.y() - nextH / 2);
                      const nextRot = Math.round(node.rotation() * 10) / 10;

                      node.scaleX(nextScale);
                      node.scaleY(nextScale);

                      onUpdateDevice(
                        dev.id,
                        {
                          x: nextX,
                          y: nextY,
                          scale: nextScale,
                          rotation: nextRot,
                        },
                        true
                      );
                    }}
                    sceneFunc={(context) => {
                      const ctx = (context as unknown as { _context: CanvasRenderingContext2D })._context;
                      drawDeviceHardwareOnly(
                        ctx,
                        dev,
                        loadedImages[dev.id] || null,
                        background.shadowIntensity
                      );
                    }}
                    hitFunc={(context, shape) => {
                      context.beginPath();
                      context.rect(0, 0, spec.baseWidth, spec.baseHeight);
                      context.closePath();
                      context.fillStrokeShape(shape);
                    }}
                  />
                );
              })}

              {/* Smart Snap Alignment Guides */}
              {snapGuides.map((guide, idx) =>
                guide.orientation === 'vertical' ? (
                  <Line
                    key={`v-${idx}`}
                    points={[guide.position, 0, guide.position, STAGE_HEIGHT]}
                    stroke="#3B82F6"
                    strokeWidth={1.5 / effectiveScale}
                    dash={[6 / effectiveScale, 4 / effectiveScale]}
                    listening={false}
                  />
                ) : (
                  <Line
                    key={`h-${idx}`}
                    points={[0, guide.position, STAGE_WIDTH, guide.position]}
                    stroke="#3B82F6"
                    strokeWidth={1.5 / effectiveScale}
                    dash={[6 / effectiveScale, 4 / effectiveScale]}
                    listening={false}
                  />
                )
              )}

              {/* Subtle stage border guide when background is pure black/dark */}
              <Rect
                x={0}
                y={0}
                width={STAGE_WIDTH}
                height={STAGE_HEIGHT}
                stroke="rgba(255,255,255,0.06)"
                strokeWidth={1 / effectiveScale}
                listening={false}
              />

              <Transformer
                ref={transformerRef}
                keepRatio={true}
                enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
                borderStroke="#3B82F6"
                borderStrokeWidth={1.5}
                anchorFill="#FFFFFF"
                anchorStroke="#3B82F6"
                anchorSize={9}
                anchorCornerRadius={2}
                rotateAnchorOffset={28}
                boundBoxFunc={(oldBox, newBox) => {
                  if (newBox.width < 60 || newBox.height < 60) {
                    return oldBox;
                  }
                  return newBox;
                }}
              />
            </Layer>
          </Stage>
        </div>

        {/* Live Capture Progress Overlay */}
        {isCapturing && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 rounded-lg border border-zinc-700 bg-zinc-950/95 px-4 py-2.5 shadow-xl flex items-center gap-3 text-xs text-zinc-200">
            <Loader2 className="w-4 h-4 text-blue-500 animate-spin shrink-0" aria-hidden="true" />
            <div>
              <div className="font-semibold">Capturing responsive website viewports...</div>
              <div className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
                {(['desktop', 'laptop', 'tablet', 'smartphone'] as DeviceKind[])
                  .map((k) => {
                    const st = captureStatuses[k].status;
                    return `${k}: ${st === 'completed' ? 'ready' : st === 'capturing' ? 'capturing' : st === 'failed' ? 'error' : 'queued'}`;
                  })
                  .join(' · ')}
              </div>
            </div>
            {activeCapturingCount === 0 && null}
          </div>
        )}
      </div>

      {/* Bottom Canvas Controls Bar */}
      <div className="h-10 shrink-0 border-t border-zinc-800/90 bg-[#0C0C0F] px-4 flex items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2 text-zinc-400">
          <span className="font-mono tabular-nums text-[11px]">1920 × 1080 Studio</span>
          {selectedDeviceId && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-zinc-200 font-medium">
                {DEVICE_SPECS[selectedDeviceId].label} selected
              </span>
              {screenshots[selectedDeviceId] && (
                <button
                  type="button"
                  onClick={() => onTogglePanScreenMode(!panScreenMode)}
                  className={`ml-2 px-2.5 py-1 rounded border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    panScreenMode
                      ? 'border-blue-500 bg-blue-600/20 text-blue-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {panScreenMode ? (
                    <>
                      <Hand className="w-3 h-3" aria-hidden="true" />
                      Panning Screen (Click to exit)
                    </>
                  ) : (
                    <>
                      <Move className="w-3 h-3" aria-hidden="true" />
                      Reposition Screen
                    </>
                  )}
                </button>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCenterComposition}
            className="h-7 px-2.5 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <AlignCenter className="w-3 h-3" aria-hidden="true" />
            Center
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.35, Math.round((z - 0.15) * 100) / 100))}
            aria-label="Zoom out"
            className="h-7 w-7 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 inline-flex items-center justify-center cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <span className="w-12 text-center font-mono text-[11px] text-zinc-300 tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.15) * 100) / 100))}
            aria-label="Zoom in"
            className="h-7 w-7 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 inline-flex items-center justify-center cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="h-7 px-2.5 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-[11px] inline-flex items-center gap-1 cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" aria-hidden="true" />
            Fit
          </button>
        </div>
      </div>
    </main>
  );
}
