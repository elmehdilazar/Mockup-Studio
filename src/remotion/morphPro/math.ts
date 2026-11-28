import type { MorphProConfig } from '../../types/video';

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Exact easing functions specified in storyboard_and_animation.md
 */
export function easeOutExpo(t: number): number {
  const x = clamp01(t);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

export interface SplineWaypoint {
  t: number; // Normalized time 0..1 (strictly increasing)
  y: number; // Scroll progress 0..1 (non-decreasing)
}

export interface MonotoneCubicSpline {
  xs: number[];
  ys: number[];
  ms: number[]; // Slopes computed by Fritsch–Carlson monotone cubic interpolation
}

/**
 * Fritsch–Carlson monotone cubic Hermite spline (1980).
 * Guarantees C1 continuity and zero overshoot across scroll waypoints & section pauses.
 */
export function createMonotoneCubicSpline(waypoints: SplineWaypoint[]): MonotoneCubicSpline {
  const sorted = [...waypoints]
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.y))
    .sort((a, b) => a.t - b.t);

  // Deduplicate identical t values
  const pts: SplineWaypoint[] = [];
  for (const p of sorted) {
    if (pts.length === 0 || p.t > pts[pts.length - 1].t + 1e-6) {
      pts.push({ t: clamp01(p.t), y: clamp01(p.y) });
    }
  }

  if (pts.length < 2) {
    return { xs: [0, 1], ys: [0, 1], ms: [1, 1] };
  }

  const n = pts.length;
  const xs = pts.map((p) => p.t);
  const ys = pts.map((p) => p.y);
  const ds: number[] = new Array(n - 1);
  const hs: number[] = new Array(n - 1);

  for (let i = 0; i < n - 1; i++) {
    hs[i] = Math.max(1e-6, xs[i + 1] - xs[i]);
    ds[i] = (ys[i + 1] - ys[i]) / hs[i];
  }

  const ms: number[] = new Array(n);
  ms[0] = ds[0];
  ms[n - 1] = ds[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (ds[i - 1] * ds[i] <= 0) {
      ms[i] = 0;
    } else {
      const w1 = 2 * hs[i] + hs[i - 1];
      const w2 = hs[i] + 2 * hs[i - 1];
      ms[i] = (w1 + w2) / (w1 / ds[i - 1] + w2 / ds[i]);
    }
  }

  // Enforce monotonicity constraint (Fritsch–Carlson step 5)
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(ds[i]) < 1e-9) {
      ms[i] = 0;
      ms[i + 1] = 0;
    } else {
      const a = ms[i] / ds[i];
      const b = ms[i + 1] / ds[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const tau = 3 / h;
        ms[i] = tau * a * ds[i];
        ms[i + 1] = tau * b * ds[i];
      }
    }
  }

  return { xs, ys, ms };
}

export function evaluateMonotoneSpline(spline: MonotoneCubicSpline, t: number): number {
  const { xs, ys, ms } = spline;
  const n = xs.length;
  if (n === 0) return 0;
  if (t <= xs[0]) return ys[0];
  if (t >= xs[n - 1]) return ys[n - 1];

  // Binary search segment
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= t) lo = mid;
    else hi = mid;
  }

  const h = Math.max(1e-6, xs[lo + 1] - xs[lo]);
  const u = (t - xs[lo]) / h;
  const u2 = u * u;
  const u3 = u2 * u;

  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;

  return clamp01(h00 * ys[lo] + h10 * h * ms[lo] + h01 * ys[lo + 1] + h11 * h * ms[lo + 1]);
}

/**
 * Generates nonlinear website scroll waypoints with controlled pauses at key vertical landmarks.
 */
export function buildSectionScrollCurve(params: {
  startPct: number;
  endPct: number;
  pauseStops?: number[]; // Normalized 0..1 landmarks between startPct and endPct
  pauseWeight?: number; // 0..1 (higher = longer visual hold at each section)
}): MonotoneCubicSpline {
  const start = clamp01(params.startPct);
  const end = clamp01(params.endPct);
  const weight = clamp01(params.pauseWeight ?? 0.65);
  const stops =
    params.pauseStops && params.pauseStops.length > 0
      ? params.pauseStops
      : [0.32, 0.68];

  const waypoints: SplineWaypoint[] = [{ t: 0, y: start }];
  const segmentCount = stops.length + 1;
  const pauseWidth = 0.055 * weight;

  stops.forEach((normStop, idx) => {
    const centerT = (idx + 1) / segmentCount;
    const yVal = lerp(start, end, clamp01(normStop));
    if (pauseWidth > 0.01) {
      waypoints.push({ t: Math.max(0.05, centerT - pauseWidth), y: yVal });
      waypoints.push({ t: Math.min(0.95, centerT + pauseWidth), y: yVal });
    } else {
      waypoints.push({ t: centerT, y: yVal });
    }
  });

  waypoints.push({ t: 1, y: end });
  return createMonotoneCubicSpline(waypoints);
}

export interface MorphProSceneWindow {
  id: 'intro' | 'desktop' | 'laptop' | 'tablet' | 'mobile' | 'finale';
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface MorphProTimelineSchedule {
  totalDurationSec: number;
  fadeOutStartSec: number;
  fadeOutDurationSec: number;
  scenes: Record<MorphProSceneWindow['id'], MorphProSceneWindow>;
}

/**
 * Computes the exact 6-scene overlapping timeline for Cinematic Responsive Morph — Pro.
 * - At 45.1s (default): matches the exact documented reference storyboard timestamps:
 *   Scene 01: 0.0–4.4s | Scene 02: 3.9–13.3s | Scene 03: 13.3–18.7s
 *   Scene 04: 18.7–24.9s | Scene 05: 24.9–33.8s | Scene 06: 33.5–45.1s (1.2s fade to black)
 * - At 15s / 30s / 60s (or custom): intelligently reallocates scroll & finale durations
 *   so device morphs stay crisp and never feel rushed or sluggish.
 */
export function computeMorphProTimeline(
  targetDurationSec: number,
  config?: Partial<MorphProConfig>
): MorphProTimelineSchedule {
  const total = Math.max(12, Math.min(120, Number.isFinite(targetDurationSec) ? targetDurationSec : 45.1));
  const overlapIntro = Math.max(0.25, Math.min(0.8, config?.transitionOverlapSec ?? 0.5));
  const introScale = Math.max(0.7, Math.min(1.4, config?.introDurationScale ?? 1.0));
  const finaleScale = Math.max(0.7, Math.min(1.4, config?.finaleDurationScale ?? 1.0));

  // Exact original reference storyboard at ~45.1s with default scales
  if (Math.abs(total - 45.1) < 0.25 && Math.abs(introScale - 1) < 0.02 && Math.abs(finaleScale - 1) < 0.02) {
    const fadeOutDurationSec = 1.2;
    const desktopStart = Math.round(Math.max(3.4, 4.4 - overlapIntro) * 100) / 100;
    return {
      totalDurationSec: 45.1,
      fadeOutStartSec: Math.round((45.1 - fadeOutDurationSec) * 100) / 100,
      fadeOutDurationSec,
      scenes: {
        intro: { id: 'intro', startSec: 0, endSec: 4.4, durationSec: 4.4 },
        desktop: {
          id: 'desktop',
          startSec: desktopStart,
          endSec: 13.3,
          durationSec: Math.round((13.3 - desktopStart) * 100) / 100,
        },
        laptop: { id: 'laptop', startSec: 13.3, endSec: 18.7, durationSec: 5.4 },
        tablet: { id: 'tablet', startSec: 18.7, endSec: 24.9, durationSec: 6.2 },
        mobile: { id: 'mobile', startSec: 24.9, endSec: 33.8, durationSec: 8.9 },
        finale: { id: 'finale', startSec: 33.5, endSec: 45.1, durationSec: 11.6 },
      },
    };
  }

  // Intelligent duration allocation for 15s / 30s / 60s / custom modes
  // Proportions weight scrolling & finale gracefully while preserving morph readability
  const weights =
    total <= 18
      ? { intro: 2.4 * introScale, desktop: 3.4, laptop: 2.1, tablet: 2.2, mobile: 2.6, finale: 3.2 * finaleScale }
      : total <= 33
        ? { intro: 3.6 * introScale, desktop: 6.6, laptop: 4.0, tablet: 4.5, mobile: 5.8, finale: 6.6 * finaleScale }
        : { intro: 4.8 * introScale, desktop: 11.8, laptop: 7.0, tablet: 8.0, mobile: 11.4, finale: 14.2 * finaleScale };

  const overlapFinale = Math.min(0.35, overlapIntro * 0.6);
  const effectiveWeightSum =
    weights.intro +
    weights.desktop +
    weights.laptop +
    weights.tablet +
    weights.mobile +
    weights.finale;

  const scale = (total + overlapIntro + overlapFinale) / effectiveWeightSum;
  const dIntro = Math.max(2.0, weights.intro * scale);
  const dDesktop = Math.max(2.6, weights.desktop * scale);
  const dLaptop = Math.max(1.8, weights.laptop * scale);
  const dTablet = Math.max(1.8, weights.tablet * scale);
  const dMobile = Math.max(2.2, weights.mobile * scale);

  const s1Start = 0;
  const s1End = dIntro;
  const s2Start = Math.max(0.8, s1End - overlapIntro);
  const s2End = s2Start + dDesktop;
  const s3Start = s2End;
  const s3End = s3Start + dLaptop;
  const s4Start = s3End;
  const s4End = s4Start + dTablet;
  const s5Start = s4End;
  const s5End = Math.min(total - 2.4, s5Start + dMobile);
  const s6Start = Math.max(s5Start + 1.5, s5End - overlapFinale);
  const s6End = total;
  const fadeOutDurationSec = Math.min(1.2, Math.max(0.65, total * 0.035));

  return {
    totalDurationSec: total,
    fadeOutStartSec: Math.max(0, total - fadeOutDurationSec),
    fadeOutDurationSec,
    scenes: {
      intro: { id: 'intro', startSec: s1Start, endSec: s1End, durationSec: s1End - s1Start },
      desktop: { id: 'desktop', startSec: s2Start, endSec: s2End, durationSec: s2End - s2Start },
      laptop: { id: 'laptop', startSec: s3Start, endSec: s3End, durationSec: s3End - s3Start },
      tablet: { id: 'tablet', startSec: s4Start, endSec: s4End, durationSec: s4End - s4Start },
      mobile: { id: 'mobile', startSec: s5Start, endSec: s5End, durationSec: s5End - s5Start },
      finale: { id: 'finale', startSec: s6Start, endSec: s6End, durationSec: s6End - s6Start },
    },
  };
}
