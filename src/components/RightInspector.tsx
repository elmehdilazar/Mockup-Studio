import {
  ArrowDown,
  ArrowUp,
  ChevronsDown,
  ChevronsUp,
  Eye,
  EyeOff,
  Hand,
  RotateCcw,
} from 'lucide-react';
import { DEVICE_SPECS } from '../lib/deviceSpecs';
import type {
  DeviceFinish,
  DeviceKind,
  DeviceTransform,
  ScreenshotAsset,
} from '../types/mockup';

interface RightInspectorProps {
  devices: Record<DeviceKind, DeviceTransform>;
  selectedDeviceId: DeviceKind | null;
  onSelectDevice: (id: DeviceKind) => void;
  onUpdateDevice: (id: DeviceKind, patch: Partial<DeviceTransform>, recordHistory?: boolean) => void;
  onReorderLayer: (id: DeviceKind, action: 'forward' | 'backward' | 'front' | 'back') => void;
  onResetDevice: (id: DeviceKind) => void;
  screenshots: Partial<Record<DeviceKind, ScreenshotAsset>>;
  panScreenMode: boolean;
  onTogglePanScreenMode: (enabled: boolean) => void;
}

export function RightInspector({
  devices,
  selectedDeviceId,
  onSelectDevice,
  onUpdateDevice,
  onReorderLayer,
  onResetDevice,
  screenshots,
  panScreenMode,
  onTogglePanScreenMode,
}: RightInspectorProps) {
  const device = selectedDeviceId ? devices[selectedDeviceId] : null;
  const spec = selectedDeviceId ? DEVICE_SPECS[selectedDeviceId] : null;
  const hasScreenshot = selectedDeviceId ? Boolean(screenshots[selectedDeviceId]) : false;

  if (!device || !spec) {
    return (
      <aside className="w-full lg:w-[272px] shrink-0 border-t lg:border-t-0 lg:border-l border-zinc-800/90 bg-[#0D0D10] p-4 flex flex-col justify-between overflow-y-auto">
        <div className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Inspector</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Click any device on the canvas to adjust transform, layer depth, finish, or screen crop.
            </p>
          </div>

          <div className="space-y-1.5 border-t border-zinc-800/80 pt-4">
            <span className="block text-xs font-medium text-zinc-300 mb-2">Canvas Layers</span>
            {(Object.values(devices) as DeviceTransform[])
              .sort((a, b) => b.zIndex - a.zIndex)
              .map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectDevice(d.id)}
                  className="w-full px-2.5 py-2 rounded-lg border border-zinc-800/80 bg-zinc-950/60 hover:border-zinc-700 flex items-center justify-between text-xs cursor-pointer"
                >
                  <span className={d.visible ? 'text-zinc-200 font-medium' : 'text-zinc-500'}>
                    {DEVICE_SPECS[d.id].label}
                  </span>
                  <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                    {d.visible ? `z:${d.zIndex}` : 'Hidden'}
                  </span>
                </button>
              ))}
          </div>
        </div>

        <div className="border-t border-zinc-800/80 pt-3 text-[11px] text-zinc-500 space-y-1">
          <div>Drag devices directly on the canvas to position.</div>
          <div>Use corner handles to scale proportionally or rotate.</div>
          <div>Double-click a device with a screenshot to pan screen crop.</div>
        </div>
      </aside>
    );
  }

  return (
    <aside className="w-full lg:w-[272px] shrink-0 border-t lg:border-t-0 lg:border-l border-zinc-800/90 bg-[#0D0D10] p-4 overflow-y-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">{spec.label}</h2>
          <div className="text-[11px] font-mono text-zinc-500 tabular-nums">
            Layer {device.zIndex} · {Math.round(device.scale * 100)}%
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onUpdateDevice(device.id, { visible: !device.visible }, true)}
            aria-label={device.visible ? `Hide ${spec.label}` : `Show ${spec.label}`}
            className="h-8 w-8 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 inline-flex items-center justify-center cursor-pointer"
          >
            {device.visible ? (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onResetDevice(device.id)}
            aria-label={`Reset ${spec.label} transform`}
            title="Reset device transform"
            className="h-8 w-8 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 inline-flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Position X / Y */}
      <div className="space-y-2 border-t border-zinc-800/80 pt-4">
        <span className="block text-xs font-semibold text-zinc-300">Position & Transform</span>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="prop-x" className="block text-[11px] text-zinc-400 mb-1">
              X (px)
            </label>
            <input
              id="prop-x"
              type="number"
              value={Math.round(device.x)}
              onChange={(e) => onUpdateDevice(device.id, { x: Number(e.target.value) || 0 }, true)}
              className="w-full h-8 px-2.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="prop-y" className="block text-[11px] text-zinc-400 mb-1">
              Y (px)
            </label>
            <input
              id="prop-y"
              type="number"
              value={Math.round(device.y)}
              onChange={(e) => onUpdateDevice(device.id, { y: Number(e.target.value) || 0 }, true)}
              className="w-full h-8 px-2.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-xs text-zinc-100 tabular-nums"
            />
          </div>
        </div>

        {/* Scale */}
        <div className="space-y-1 pt-1">
          <div className="flex justify-between text-xs">
            <label htmlFor="prop-scale" className="text-zinc-300">
              Scale
            </label>
            <span className="font-mono text-zinc-400 tabular-nums">{Math.round(device.scale * 100)}%</span>
          </div>
          <input
            id="prop-scale"
            type="range"
            min={30}
            max={240}
            value={Math.round(device.scale * 100)}
            onChange={(e) =>
              onUpdateDevice(device.id, { scale: Number(e.target.value) / 100 }, true)
            }
            className="w-full accent-blue-600 cursor-pointer"
          />
        </div>

        {/* Rotation */}
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <label htmlFor="prop-rotation" className="text-zinc-300">
              Rotation
            </label>
            <span className="font-mono text-zinc-400 tabular-nums">{device.rotation}°</span>
          </div>
          <input
            id="prop-rotation"
            type="range"
            min={-45}
            max={45}
            step={0.5}
            value={device.rotation}
            onChange={(e) =>
              onUpdateDevice(device.id, { rotation: Number(e.target.value) }, true)
            }
            className="w-full accent-blue-600 cursor-pointer"
          />
        </div>

        {/* Opacity */}
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <label htmlFor="prop-opacity" className="text-zinc-300">
              Opacity
            </label>
            <span className="font-mono text-zinc-400 tabular-nums">{Math.round(device.opacity * 100)}%</span>
          </div>
          <input
            id="prop-opacity"
            type="range"
            min={10}
            max={100}
            value={Math.round(device.opacity * 100)}
            onChange={(e) =>
              onUpdateDevice(device.id, { opacity: Number(e.target.value) / 100 }, true)
            }
            className="w-full accent-blue-600 cursor-pointer"
          />
        </div>

        {/* Shadow */}
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <label htmlFor="prop-shadow" className="text-zinc-300">
              Drop Shadow
            </label>
            <span className="font-mono text-zinc-400 tabular-nums">
              {Math.round(device.shadowIntensity * 100)}%
            </span>
          </div>
          <input
            id="prop-shadow"
            type="range"
            min={0}
            max={100}
            value={Math.round(device.shadowIntensity * 100)}
            onChange={(e) =>
              onUpdateDevice(device.id, { shadowIntensity: Number(e.target.value) / 100 }, true)
            }
            className="w-full accent-blue-600 cursor-pointer"
          />
        </div>
      </div>

      {/* Layer Order */}
      <div className="space-y-2 border-t border-zinc-800/80 pt-4">
        <span className="block text-xs font-semibold text-zinc-300">Layer Order</span>
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => onReorderLayer(device.id, 'front')}
            title="Bring to Front"
            aria-label="Bring to Front"
            className="h-8 rounded border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 text-zinc-300 inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronsUp className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onReorderLayer(device.id, 'forward')}
            title="Bring Forward"
            aria-label="Bring Forward"
            className="h-8 rounded border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 text-zinc-300 inline-flex items-center justify-center cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onReorderLayer(device.id, 'backward')}
            title="Send Backward"
            aria-label="Send Backward"
            className="h-8 rounded border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 text-zinc-300 inline-flex items-center justify-center cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onReorderLayer(device.id, 'back')}
            title="Send to Back"
            aria-label="Send to Back"
            className="h-8 rounded border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 text-zinc-300 inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronsDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Hardware Finish */}
      <div className="space-y-2 border-t border-zinc-800/80 pt-4">
        <span className="block text-xs font-semibold text-zinc-300">Hardware Finish</span>
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
          {(
            [
              ['silver', 'Silver'],
              ['space-black', 'Black'],
              ['titanium', 'Titanium'],
            ] as [DeviceFinish, string][]
          ).map(([finish, label]) => (
            <button
              key={finish}
              type="button"
              onClick={() => onUpdateDevice(device.id, { finish }, true)}
              className={`py-1.5 rounded text-[11px] font-medium cursor-pointer ${
                device.finish === finish
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Screenshot Fit & Crop */}
      <div className="space-y-3 border-t border-zinc-800/80 pt-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-300">Screen Framing</span>
          {hasScreenshot && (
            <button
              type="button"
              onClick={() => onTogglePanScreenMode(!panScreenMode)}
              className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                panScreenMode
                  ? 'bg-blue-600 text-white'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
              }`}
            >
              <Hand className="w-3 h-3" aria-hidden="true" />
              {panScreenMode ? 'Done' : 'Pan'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
          <button
            type="button"
            onClick={() => onUpdateDevice(device.id, { fitMode: 'cover' }, true)}
            className={`py-1.5 rounded text-[11px] font-medium cursor-pointer ${
              device.fitMode === 'cover'
                ? 'bg-zinc-800 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Crop to Fill
          </button>
          <button
            type="button"
            onClick={() => onUpdateDevice(device.id, { fitMode: 'contain' }, true)}
            className={`py-1.5 rounded text-[11px] font-medium cursor-pointer ${
              device.fitMode === 'contain'
                ? 'bg-zinc-800 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Fit Inside
          </button>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-zinc-300">Screen Zoom</span>
            <span className="font-mono text-zinc-400 tabular-nums">{device.cropZoom.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={100}
            max={250}
            value={Math.round(device.cropZoom * 100)}
            onChange={(e) =>
              onUpdateDevice(device.id, { cropZoom: Number(e.target.value) / 100 }, true)
            }
            className="w-full accent-blue-600 cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-zinc-300">Horizontal Pan</span>
            <span className="font-mono text-zinc-400 tabular-nums">
              {Math.round(device.cropOffsetX * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={-100}
            max={100}
            value={Math.round(device.cropOffsetX * 100)}
            onChange={(e) =>
              onUpdateDevice(device.id, { cropOffsetX: Number(e.target.value) / 100 }, true)
            }
            className="w-full accent-blue-600 cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-zinc-300">Vertical Pan</span>
            <span className="font-mono text-zinc-400 tabular-nums">
              {Math.round(device.cropOffsetY * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={-100}
            max={100}
            value={Math.round(device.cropOffsetY * 100)}
            onChange={(e) =>
              onUpdateDevice(device.id, { cropOffsetY: Number(e.target.value) / 100 }, true)
            }
            className="w-full accent-blue-600 cursor-pointer"
          />
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdateDevice(device.id, { cropOffsetX: 0, cropOffsetY: 0, cropZoom: 1 }, true)
          }
          className="w-full h-7 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-[11px] font-medium cursor-pointer"
        >
          Reset Screen Framing
        </button>
      </div>
    </aside>
  );
}
