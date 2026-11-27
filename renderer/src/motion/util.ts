import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

export const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const TRANSITION = 14;

/** Spring that starts `delay` frames into the scene. */
export const useIn = (delay = 0, config: { damping?: number; stiffness?: number; mass?: number } = {}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping: 16, stiffness: 120, mass: 0.8, ...config } });
};

/** 0→1 over [start, start+length] with a smooth ease-out. */
export const useProgress = (start: number, length: number, easing = Easing.out(Easing.cubic)) => {
  const frame = useCurrentFrame();
  return interpolate(frame, [start, start + length], [0, 1], { ...CLAMP, easing });
};

export const decimalsOf = (v: number) => {
  if (Number.isInteger(v)) return 0;
  const s = Math.abs(v).toString();
  const dot = s.indexOf(".");
  return dot === -1 ? 0 : Math.min(2, s.length - dot - 1);
};

/** Formats a number for display; large plain numbers become compact (1,6 M / 1.6B). */
export const formatValue = (v: number, locale: string, decimals: number, hasUnit: boolean) => {
  if (!hasUnit && Math.abs(v) >= 10000) {
    return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(v);
  }
  return new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v);
};

export const fitFont = (text: string, base: number, min: number, perChar: number, start = 12) =>
  Math.max(min, base - Math.max(0, text.length - start) * perChar);
