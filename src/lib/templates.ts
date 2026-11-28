import type { BackgroundConfig, DeviceKind, DeviceTransform, TemplateDefinition } from '../types/mockup';

function baseDevice(
  id: DeviceKind,
  overrides: Partial<DeviceTransform> = {}
): DeviceTransform {
  return {
    id,
    visible: true,
    x: 0,
    y: 0,
    scale: 1,
    rotation: 0,
    opacity: 1,
    shadowIntensity: 0.75,
    zIndex: 1,
    finish: 'silver',
    fitMode: 'cover',
    cropOffsetX: 0,
    cropOffsetY: 0,
    cropZoom: 1,
    ...overrides,
  };
}

function hiddenDevice(id: DeviceKind): DeviceTransform {
  return baseDevice(id, { visible: false, zIndex: 0 });
}

export interface BackgroundPreset {
  id: string;
  label: string;
  config: BackgroundConfig;
}

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: 'pure-black',
    label: 'Pure Black',
    config: {
      presetId: 'pure-black',
      type: 'solid',
      color: '#000000',
      gradientFrom: '#000000',
      gradientTo: '#111827',
      gradientAngle: 135,
      opacity: 1,
      shadowIntensity: 0.85,
      canvasPadding: 0.06,
    },
  },
  {
    id: 'transparent',
    label: 'Transparent',
    config: {
      presetId: 'transparent',
      type: 'transparent',
      color: '#000000',
      gradientFrom: '#000000',
      gradientTo: '#000000',
      gradientAngle: 135,
      opacity: 0,
      shadowIntensity: 0.75,
      canvasPadding: 0.06,
    },
  },
  {
    id: 'white',
    label: 'Pure White',
    config: {
      presetId: 'white',
      type: 'solid',
      color: '#FFFFFF',
      gradientFrom: '#FFFFFF',
      gradientTo: '#F1F5F9',
      gradientAngle: 180,
      opacity: 1,
      shadowIntensity: 0.65,
      canvasPadding: 0.06,
    },
  },
  {
    id: 'studio-gray',
    label: 'Studio Gray',
    config: {
      presetId: 'studio-gray',
      type: 'radial-gradient',
      color: '#2A2D34',
      gradientFrom: '#3A3E48',
      gradientTo: '#16181D',
      gradientAngle: 180,
      opacity: 1,
      shadowIntensity: 0.8,
      canvasPadding: 0.06,
    },
  },
  {
    id: 'dark-premium',
    label: 'Dark Studio',
    config: {
      presetId: 'dark-premium',
      type: 'radial-gradient',
      color: '#0D111A',
      gradientFrom: '#1C2436',
      gradientTo: '#06080D',
      gradientAngle: 145,
      opacity: 1,
      shadowIntensity: 0.9,
      canvasPadding: 0.06,
    },
  },
  {
    id: 'minimal-light',
    label: 'Minimal Light',
    config: {
      presetId: 'minimal-light',
      type: 'linear-gradient',
      color: '#F4F5F7',
      gradientFrom: '#F8FAFC',
      gradientTo: '#E2E8F0',
      gradientAngle: 160,
      opacity: 1,
      shadowIntensity: 0.6,
      canvasPadding: 0.06,
    },
  },
  {
    id: 'cobalt-dusk',
    label: 'Cobalt Dusk',
    config: {
      presetId: 'cobalt-dusk',
      type: 'linear-gradient',
      color: '#0F172A',
      gradientFrom: '#1E3A8A',
      gradientVia: '#0F172A',
      gradientTo: '#09090B',
      gradientAngle: 135,
      opacity: 1,
      shadowIntensity: 0.85,
      canvasPadding: 0.06,
    },
  },
  {
    id: 'warm-alabaster',
    label: 'Warm Alabaster',
    config: {
      presetId: 'warm-alabaster',
      type: 'linear-gradient',
      color: '#F5F2EB',
      gradientFrom: '#FAF8F5',
      gradientTo: '#E7E2D8',
      gradientAngle: 145,
      opacity: 1,
      shadowIntensity: 0.58,
      canvasPadding: 0.06,
    },
  },
];

export const DEFAULT_BACKGROUND: BackgroundConfig = { ...BACKGROUND_PRESETS[0].config };

export const TEMPLATES: TemplateDefinition[] = [
  {
    id: 'all-four-classic',
    name: 'All Four Devices — Classic',
    category: 'multi',
    description: 'Center desktop monitor, tablet left, smartphone in front of tablet, laptop right foreground on pure black.',
    devices: {
      desktop: baseDevice('desktop', { x: 495, y: 145, scale: 0.96, zIndex: 1, shadowIntensity: 0.85 }),
      tablet: baseDevice('tablet', { x: 240, y: 348, scale: 0.92, zIndex: 2, shadowIntensity: 0.88 }),
      smartphone: baseDevice('smartphone', { x: 432, y: 468, scale: 0.90, zIndex: 3, shadowIntensity: 0.92 }),
      laptop: baseDevice('laptop', { x: 1045, y: 392, scale: 0.98, zIndex: 4, shadowIntensity: 0.9 }),
    },
    recommendedBackground: BACKGROUND_PRESETS[0].config,
  },
  {
    id: 'all-four-modern',
    name: 'All Four Devices — Modern',
    category: 'multi',
    description: 'Reference desk geometry: laptop left foreground, center desktop monitor, smartphone and tablet on the right.',
    devices: {
      desktop: baseDevice('desktop', { x: 488, y: 150, scale: 0.95, zIndex: 1 }),
      laptop: baseDevice('laptop', { x: 185, y: 400, scale: 0.92, zIndex: 3 }),
      smartphone: baseDevice('smartphone', { x: 1218, y: 468, scale: 0.88, zIndex: 4 }),
      tablet: baseDevice('tablet', { x: 1385, y: 355, scale: 0.92, zIndex: 2 }),
    },
  },
  {
    id: 'desktop-only',
    name: 'Desktop Only',
    category: 'single',
    description: 'Hero centered desktop monitor presentation.',
    devices: {
      desktop: baseDevice('desktop', { x: 408, y: 156, scale: 1.15, zIndex: 1 }),
      laptop: hiddenDevice('laptop'),
      tablet: hiddenDevice('tablet'),
      smartphone: hiddenDevice('smartphone'),
    },
  },
  {
    id: 'laptop-only',
    name: 'Laptop Only',
    category: 'single',
    description: 'Centered laptop workstation showcase.',
    devices: {
      desktop: hiddenDevice('desktop'),
      laptop: baseDevice('laptop', { x: 484, y: 242, scale: 1.4, zIndex: 1 }),
      tablet: hiddenDevice('tablet'),
      smartphone: hiddenDevice('smartphone'),
    },
  },
  {
    id: 'tablet-only',
    name: 'Tablet Only',
    category: 'single',
    description: 'Editorial portrait tablet display.',
    devices: {
      desktop: hiddenDevice('desktop'),
      laptop: hiddenDevice('laptop'),
      tablet: baseDevice('tablet', { x: 705, y: 165, scale: 1.5, zIndex: 1 }),
      smartphone: hiddenDevice('smartphone'),
    },
  },
  {
    id: 'smartphone-only',
    name: 'Smartphone Only',
    category: 'single',
    description: 'Focused mobile-first flagship device frame.',
    devices: {
      desktop: hiddenDevice('desktop'),
      laptop: hiddenDevice('laptop'),
      tablet: hiddenDevice('tablet'),
      smartphone: baseDevice('smartphone', { x: 785, y: 175, scale: 1.9, zIndex: 1 }),
    },
  },
  {
    id: 'desktop-laptop',
    name: 'Desktop + Laptop',
    category: 'paired',
    description: 'Dual workstation pairing with overlapping foreground laptop.',
    devices: {
      desktop: baseDevice('desktop', { x: 350, y: 155, scale: 1.0, zIndex: 1 }),
      laptop: baseDevice('laptop', { x: 965, y: 385, scale: 1.06, zIndex: 2 }),
      tablet: hiddenDevice('tablet'),
      smartphone: hiddenDevice('smartphone'),
    },
  },
  {
    id: 'desktop-smartphone',
    name: 'Desktop + Smartphone',
    category: 'paired',
    description: 'Desktop hero paired with responsive mobile companion.',
    devices: {
      desktop: baseDevice('desktop', { x: 390, y: 155, scale: 1.02, zIndex: 1 }),
      laptop: hiddenDevice('laptop'),
      tablet: hiddenDevice('tablet'),
      smartphone: baseDevice('smartphone', { x: 1255, y: 412, scale: 1.05, zIndex: 2 }),
    },
  },
  {
    id: 'laptop-smartphone',
    name: 'Laptop + Smartphone',
    category: 'paired',
    description: 'Portable productivity pair for SaaS and web apps.',
    devices: {
      desktop: hiddenDevice('desktop'),
      laptop: baseDevice('laptop', { x: 380, y: 265, scale: 1.25, zIndex: 1 }),
      tablet: hiddenDevice('tablet'),
      smartphone: baseDevice('smartphone', { x: 1185, y: 375, scale: 1.18, zIndex: 2 }),
    },
  },
  {
    id: 'tablet-smartphone',
    name: 'Tablet + Smartphone',
    category: 'paired',
    description: 'Touch-first responsive duo.',
    devices: {
      desktop: hiddenDevice('desktop'),
      laptop: hiddenDevice('laptop'),
      tablet: baseDevice('tablet', { x: 540, y: 205, scale: 1.38, zIndex: 1 }),
      smartphone: baseDevice('smartphone', { x: 985, y: 365, scale: 1.32, zIndex: 2 }),
    },
  },
  {
    id: 'desktop-tablet-smartphone',
    name: 'Desktop + Tablet + Smartphone',
    category: 'multi',
    description: 'Three-screen ecosystem across desktop, tablet, and phone.',
    devices: {
      desktop: baseDevice('desktop', { x: 430, y: 155, scale: 0.98, zIndex: 1 }),
      laptop: hiddenDevice('laptop'),
      tablet: baseDevice('tablet', { x: 1210, y: 345, scale: 0.96, zIndex: 2 }),
      smartphone: baseDevice('smartphone', { x: 1105, y: 472, scale: 0.92, zIndex: 3 }),
    },
  },
  {
    id: 'floating-composition',
    name: 'Floating Device Composition',
    category: 'studio',
    description: 'Dynamic angled floating editorial layout with depth.',
    devices: {
      desktop: baseDevice('desktop', { x: 470, y: 145, scale: 0.88, rotation: -1.5, zIndex: 1 }),
      tablet: baseDevice('tablet', { x: 255, y: 270, scale: 0.88, rotation: -6, zIndex: 2 }),
      smartphone: baseDevice('smartphone', { x: 465, y: 465, scale: 0.88, rotation: 5, zIndex: 4 }),
      laptop: baseDevice('laptop', { x: 1055, y: 425, scale: 0.95, rotation: 3.5, zIndex: 3 }),
    },
  },
  {
    id: 'minimal-presentation',
    name: 'Minimal Presentation',
    category: 'studio',
    description: 'Spacious clean alignment with generous breathing room.',
    devices: {
      desktop: baseDevice('desktop', { x: 265, y: 185, scale: 0.82, zIndex: 1, shadowIntensity: 0.55 }),
      laptop: baseDevice('laptop', { x: 960, y: 365, scale: 0.82, zIndex: 2, shadowIntensity: 0.55 }),
      tablet: hiddenDevice('tablet'),
      smartphone: baseDevice('smartphone', { x: 1475, y: 360, scale: 0.92, zIndex: 3, shadowIntensity: 0.55 }),
    },
    recommendedBackground: BACKGROUND_PRESETS[5].config,
  },
  {
    id: 'dark-studio-presentation',
    name: 'Dark Studio Presentation',
    category: 'studio',
    description: 'Space-black hardware finishes staged on deep dark studio gradient.',
    devices: {
      desktop: baseDevice('desktop', { x: 495, y: 145, scale: 0.96, zIndex: 1, finish: 'space-black', shadowIntensity: 0.92 }),
      tablet: baseDevice('tablet', { x: 240, y: 348, scale: 0.92, zIndex: 2, finish: 'space-black', shadowIntensity: 0.92 }),
      smartphone: baseDevice('smartphone', { x: 432, y: 468, scale: 0.90, zIndex: 3, finish: 'space-black', shadowIntensity: 0.95 }),
      laptop: baseDevice('laptop', { x: 1045, y: 392, scale: 0.98, zIndex: 4, finish: 'space-black', shadowIntensity: 0.95 }),
    },
    recommendedBackground: BACKGROUND_PRESETS[4].config,
  },
  {
    id: 'light-studio-presentation',
    name: 'Light Studio Presentation',
    category: 'studio',
    description: 'Crisp silver hardware on bright minimal gallery backdrop.',
    devices: {
      desktop: baseDevice('desktop', { x: 495, y: 145, scale: 0.96, zIndex: 1, finish: 'silver', shadowIntensity: 0.62 }),
      tablet: baseDevice('tablet', { x: 240, y: 348, scale: 0.92, zIndex: 2, finish: 'silver', shadowIntensity: 0.65 }),
      smartphone: baseDevice('smartphone', { x: 432, y: 468, scale: 0.90, zIndex: 3, finish: 'silver', shadowIntensity: 0.68 }),
      laptop: baseDevice('laptop', { x: 1045, y: 392, scale: 0.98, zIndex: 4, finish: 'silver', shadowIntensity: 0.68 }),
    },
    recommendedBackground: BACKGROUND_PRESETS[2].config,
  },
];

export const DEFAULT_TEMPLATE_ID = 'all-four-classic';

export function cloneTemplateDevices(templateId: string): Record<DeviceKind, DeviceTransform> {
  const tpl = TEMPLATES.find((t) => t.id === templateId) || TEMPLATES[0];
  return {
    desktop: { ...tpl.devices.desktop },
    laptop: { ...tpl.devices.laptop },
    tablet: { ...tpl.devices.tablet },
    smartphone: { ...tpl.devices.smartphone },
  };
}
