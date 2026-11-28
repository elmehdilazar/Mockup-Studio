import type { DeviceFinish, DeviceKind } from '../types/mockup';

export interface DeviceSpec {
  kind: DeviceKind;
  label: string;
  baseWidth: number;
  baseHeight: number;
  screenRect: {
    x: number;
    y: number;
    width: number;
    height: number;
    radius: number;
  };
  defaultViewport: {
    width: number;
    height: number;
  };
}

export const DEVICE_SPECS: Record<DeviceKind, DeviceSpec> = {
  desktop: {
    kind: 'desktop',
    label: 'Desktop Monitor',
    baseWidth: 960,
    baseHeight: 670,
    screenRect: {
      x: 24,
      y: 24,
      width: 912,
      height: 513,
      radius: 6,
    },
    defaultViewport: { width: 1920, height: 1080 },
  },
  laptop: {
    kind: 'laptop',
    label: 'Laptop',
    baseWidth: 680,
    baseHeight: 425,
    screenRect: {
      x: 84,
      y: 18,
      width: 512,
      height: 320,
      radius: 6,
    },
    defaultViewport: { width: 1440, height: 900 },
  },
  tablet: {
    kind: 'tablet',
    label: 'Tablet',
    baseWidth: 340,
    baseHeight: 468,
    screenRect: {
      x: 18,
      y: 22,
      width: 304,
      height: 406,
      radius: 12,
    },
    defaultViewport: { width: 768, height: 1024 },
  },
  smartphone: {
    kind: 'smartphone',
    label: 'Smartphone',
    baseWidth: 186,
    baseHeight: 382,
    screenRect: {
      x: 11,
      y: 11,
      width: 164,
      height: 360,
      radius: 24,
    },
    defaultViewport: { width: 390, height: 844 },
  },
};

export interface FinishPalette {
  rimOuter: string;
  rimHighlight: string;
  rimShadow: string;
  bezel: string;
  metalLight: string;
  metalMid: string;
  metalDark: string;
  deckBg: string;
  keycap: string;
  trackpad: string;
}

export const DEVICE_FINISH_PALETTES: Record<DeviceFinish, FinishPalette> = {
  silver: {
    rimOuter: '#C8CCD2',
    rimHighlight: '#F4F5F7',
    rimShadow: '#7A808A',
    bezel: '#0B0C0F',
    metalLight: '#EAECEF',
    metalMid: '#C6CBD2',
    metalDark: '#878D96',
    deckBg: '#D4D8DF',
    keycap: '#181A1F',
    trackpad: '#BFC4CC',
  },
  'space-black': {
    rimOuter: '#2B2E35',
    rimHighlight: '#4E535E',
    rimShadow: '#121317',
    bezel: '#07080A',
    metalLight: '#363A43',
    metalMid: '#23262D',
    metalDark: '#121418',
    deckBg: '#22252C',
    keycap: '#0E1014',
    trackpad: '#1A1C22',
  },
  titanium: {
    rimOuter: '#9A968E',
    rimHighlight: '#CFCBC2',
    rimShadow: '#54514B',
    bezel: '#0A0B0D',
    metalLight: '#BEB9B0',
    metalMid: '#8F8B82',
    metalDark: '#59564F',
    deckBg: '#A6A198',
    keycap: '#17171A',
    trackpad: '#908B82',
  },
};

export const STAGE_WIDTH = 1920;
export const STAGE_HEIGHT = 1080;
