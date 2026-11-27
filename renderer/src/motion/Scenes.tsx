import React from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import type { Theme } from "../themes";
import { DrawIcon } from "./icons";
import type { MotionScene } from "./types";
import { CLAMP, decimalsOf, fitFont, formatValue, useIn, useProgress } from "./util";

type SceneProps = { scene: MotionScene; theme: Theme; locale: string; dur: number };

const W = 920; // content width

// ---------- shared pieces ----------

/** Words fly in one by one (3D flip + blur); the emphasis word gets a highlight block. */
const AnimatedWords: React.FC<{
  text: string;
  theme: Theme;
  size: number;
  delay?: number;
  stagger?: number;
  emphasis?: string;
  align?: "center" | "left";
  weight?: number;
  upper?: boolean;
}> = ({ text, theme, size, delay = 0, stagger = 4, emphasis, align = "center", weight, upper }) => {
  const frame = useCurrentFrame();
  const words = (upper ?? theme.titleUpper ? text.toUpperCase() : text).split(/\s+/).filter(Boolean);
  const emph = (emphasis || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: align === "center" ? "center" : "flex-start",
        columnGap: size * 0.28,
        rowGap: size * 0.08,
        fontFamily: theme.titleFont,
        fontWeight: weight ?? theme.titleWeight,
        fontSize: size,
        lineHeight: 1.05,
        letterSpacing: theme.titleUpper ? 0 : -size * 0.02,
        color: theme.text,
        perspective: 900,
        textAlign: align,
      }}
    >
      {words.map((w, i) => {
        const d = delay + i * stagger;
        const s = interpolate(frame, [d, d + 16], [0, 1], { ...CLAMP, easing: Easing.out(Easing.back(1.6)) });
        const o = interpolate(frame, [d, d + 8], [0, 1], CLAMP);
        const isEmph = emph && w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") === emph;
        const hl = interpolate(frame, [d + 8, d + 20], [0, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) });
        return (
          <span key={i} style={{ position: "relative", display: "inline-block", opacity: o, transform: `translateY(${(1 - s) * size * 0.7}px) rotateX(${(1 - s) * 80}deg)`, filter: `blur(${(1 - o) * 8}px)`, transformOrigin: "50% 100%" }}>
            {isEmph && (
              <span
                style={{
                  position: "absolute",
                  left: -size * 0.12,
                  right: -size * 0.12,
                  top: "12%",
                  bottom: "4%",
                  background: theme.accent,
                  borderRadius: theme.name === "bold" ? 4 : size * 0.16,
                  transform: `scaleX(${hl}) skewX(-6deg)`,
                  transformOrigin: "0 50%",
                  zIndex: 0,
                }}
              />
            )}
            <span style={{ position: "relative", zIndex: 1, color: isEmph ? (theme.name === "bold" ? "#000" : "#fff") : theme.text }}>{w}</span>
          </span>
        );
      })}
    </div>
  );
};

const Sub: React.FC<{ text: string; theme: Theme; delay: number; size?: number }> = ({ text, theme, delay, size = 40 }) => {
  const s = useIn(delay, { damping: 200 });
  if (!text) return null;
  return (
    <div style={{ marginTop: 36, fontSize: size, color: theme.muted, fontFamily: theme.bodyFont, fontWeight: 500, textAlign: "center", opacity: s, transform: `translateY(${(1 - s) * 30}px)`, maxWidth: W }}>
      {text}
    </div>
  );
};

const Counter: React.FC<{ value: number; prefix: string; suffix: string; locale: string; start: number; length: number; size: number; color: string; font: string }> = ({
  value, prefix, suffix, locale, start, length, size, color, font,
}) => {
  const p = useProgress(start, length, Easing.out(Easing.exp));
  const dec = decimalsOf(value);
  const unit = suffix.trim();
  const shown = formatValue(value * p, locale, dec, Boolean(unit));
  const longUnit = unit.length > 3; // "million USD", "out of 5" go on their own line
  const unitIn = interpolate(p, [0.4, 0.8], [0, 1], CLAMP);
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center" }}>
      <span style={{ fontFamily: font, fontWeight: 800, fontSize: size, color, fontVariantNumeric: "tabular-nums", letterSpacing: -size * 0.03, whiteSpace: "nowrap", lineHeight: 1 }}>
        {prefix && <span style={{ fontSize: size * 0.45, marginRight: size * 0.06, verticalAlign: "0.9em" }}>{prefix}</span>}
        {shown}
        {unit && !longUnit && <span style={{ fontSize: size * 0.5, marginLeft: suffix.startsWith(" ") ? size * 0.08 : 0 }}>{unit}</span>}
      </span>
      {longUnit && (
        <span style={{ marginTop: size * 0.12, fontFamily: font, fontWeight: 700, fontSize: Math.max(34, size * 0.24), color, opacity: 0.75 * unitIn, letterSpacing: 2, textTransform: "uppercase", transform: `translateY(${(1 - unitIn) * 20}px)`, whiteSpace: "nowrap" }}>
          {unit}
        </span>
      )}
    </span>
  );
};

const Title: React.FC<{ text: string; theme: Theme; delay?: number }> = ({ text, theme, delay = 0 }) => (
  <div style={{ width: W, marginBottom: 56 }}>
    <AnimatedWords text={text} theme={theme} size={fitFont(text, 76, 54, 1.1, 18)} delay={delay} stagger={3} align="left" />
  </div>
);

// ---------- scenes ----------

const Hook: React.FC<SceneProps> = ({ scene, theme }) => {
  const frame = useCurrentFrame();
  const ring = useIn(0, { damping: 30, stiffness: 60 });
  const line = useProgress(18, 20);
  const words = scene.headline.split(" ");
  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center" }}>
      {[620, 860, 1100].map((s, i) => (
        <div
          key={s}
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: s,
            height: s,
            marginLeft: -s / 2,
            marginTop: -s / 2,
            borderRadius: "50%",
            border: `${i === 0 ? 3 : 2}px ${i === 1 ? "dashed" : "solid"} ${i === 1 ? theme.accent2 : theme.accent}`,
            opacity: ring * (0.5 - i * 0.12),
            transform: `scale(${0.4 + ring * 0.6}) rotate(${frame * (i % 2 ? -0.4 : 0.3)}deg)`,
          }}
        />
      ))}
      <AnimatedWords text={scene.headline} theme={theme} size={fitFont(scene.headline, 124, 78, 2.2, 14)} delay={4} stagger={5} emphasis={scene.emphasis || words[words.length - 1]} />
      <div style={{ marginTop: 40, height: 8, width: 420 * line, borderRadius: 4, background: `linear-gradient(90deg, ${theme.accent}, ${theme.accent2})` }} />
      <Sub text={scene.sub} theme={theme} delay={24} />
    </div>
  );
};

const Kinetic: React.FC<SceneProps> = ({ scene, theme }) => {
  const frame = useCurrentFrame();
  const bg = useIn(0, { damping: 200 });
  const big = (scene.emphasis || scene.headline.split(" ")[0] || "").toUpperCase();
  return (
    <div style={{ position: "relative", width: W }}>
      <div
        style={{
          position: "absolute",
          top: -260,
          left: -200,
          whiteSpace: "nowrap",
          fontFamily: theme.titleFont,
          fontWeight: 900,
          fontSize: 300,
          color: "transparent",
          WebkitTextStroke: `3px ${theme.accent}`,
          opacity: 0.22 * bg,
          transform: `translateX(${-frame * 2.2}px)`,
        }}
      >
        {big} {big}
      </div>
      <AnimatedWords text={scene.headline} theme={theme} size={fitFont(scene.headline, 116, 74, 2, 14)} delay={2} stagger={4} emphasis={scene.emphasis} align="left" />
    </div>
  );
};

const Stat: React.FC<SceneProps> = ({ scene, theme, locale, dur }) => {
  const frame = useCurrentFrame();
  const value = scene.value ?? 0;
  const pct = scene.suffix.includes("%") && value >= 0 && value <= 100 ? value / 100 : 1;
  const draw = useProgress(4, Math.min(48, dur * 0.6), Easing.out(Easing.exp));
  const pop = useIn(0, { damping: 12, stiffness: 140 });
  const size = 640;
  const burst = interpolate(frame, [40, 62], [0, 1], CLAMP);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ position: "relative", width: size, height: size, transform: `scale(${0.6 + pop * 0.4})` }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          <defs>
            <linearGradient id="statg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={theme.accent} />
              <stop offset="1" stopColor={theme.accent2} />
            </linearGradient>
          </defs>
          <circle cx={size / 2} cy={size / 2} r={290} stroke={theme.cardBorder} strokeWidth={26} fill="none" />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={290}
            stroke="url(#statg)"
            strokeWidth={26}
            fill="none"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={1 - draw * pct}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{ filter: `drop-shadow(0 0 20px ${theme.accent})` }}
          />
          <circle cx={size / 2} cy={size / 2} r={330} stroke={theme.accent2} strokeWidth={3} strokeDasharray="4 22" fill="none" opacity={0.6} transform={`rotate(${frame * 0.6} ${size / 2} ${size / 2})`} />
          {Array.from({ length: 12 }).map((_, i) => {
            const a = (i / 12) * Math.PI * 2;
            const r1 = 350 + burst * 30;
            const r2 = r1 + 40 * (1 - burst);
            return (
              <line key={i} x1={size / 2 + Math.cos(a) * r1} y1={size / 2 + Math.sin(a) * r1} x2={size / 2 + Math.cos(a) * r2} y2={size / 2 + Math.sin(a) * r2}
                stroke={i % 2 ? theme.accent : theme.accent2} strokeWidth={6} strokeLinecap="round" opacity={burst > 0 && burst < 1 ? 1 - burst : 0} />
            );
          })}
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Counter value={value} prefix={scene.prefix} suffix={scene.suffix} locale={locale} start={4} length={Math.min(48, dur * 0.6)} size={fitFont(scene.prefix + String(value) + (scene.suffix.trim().length > 3 ? "" : scene.suffix), 190, 110, 12, 4)} color={theme.text} font={theme.titleFont} />
        </div>
      </div>
      <div style={{ marginTop: 50, width: W }}>
        <AnimatedWords text={scene.headline} theme={theme} size={fitFont(scene.headline, 64, 46, 1, 20)} delay={14} stagger={3} weight={700} />
      </div>
    </div>
  );
};

const BarChart: React.FC<SceneProps> = ({ scene, theme, locale }) => {
  const frame = useCurrentFrame();
  const items = scene.items.filter((i) => i.value !== null) as { label: string; value: number }[];
  const max = Math.max(...items.map((i) => i.value), 1);
  const maxIdx = items.findIndex((i) => i.value === max);
  const horizontal = items.length > 5 || items.some((i) => i.label.length > 9);
  const grid = useProgress(4, 20);
  const unit = Boolean(scene.suffix.trim());

  if (horizontal) {
    return (
      <div style={{ width: W }}>
        <Title text={scene.headline} theme={theme} />
        <div style={{ display: "flex", flexDirection: "column", gap: 34 }}>
          {items.map((it, i) => {
            const g = interpolate(frame, [10 + i * 5, 40 + i * 5], [0, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) });
            return (
              <div key={i}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 38, color: theme.text, fontFamily: theme.bodyFont, marginBottom: 10, opacity: g }}>
                  <span style={{ fontWeight: 600 }}>{it.label}</span>
                  <span style={{ fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
                    {scene.prefix}{formatValue(it.value * g, locale, decimalsOf(it.value), unit)}{scene.suffix}
                  </span>
                </div>
                <div style={{ height: 40, borderRadius: 20, background: theme.cardBorder, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${(it.value / max) * 100 * g}%`, borderRadius: 20, background: i === maxIdx ? `linear-gradient(90deg, ${theme.accent}, ${theme.accent2})` : theme.accent, boxShadow: i === maxIdx ? `0 0 30px ${theme.accent2}` : undefined }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const chartH = 760;
  const gap = 36;
  const barW = (W - gap * (items.length - 1)) / items.length;
  return (
    <div style={{ width: W }}>
      <Title text={scene.headline} theme={theme} />
      <div style={{ position: "relative", height: chartH, display: "flex", alignItems: "flex-end", gap }}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <div key={f} style={{ position: "absolute", left: 0, width: `${grid * 100}%`, bottom: chartH * f * 0.82, height: 2, background: theme.cardBorder }} />
        ))}
        {items.map((it, i) => {
          const g = interpolate(frame, [10 + i * 6, 42 + i * 6], [0, 1], { ...CLAMP, easing: Easing.out(Easing.back(1.2)) });
          const h = (it.value / max) * chartH * 0.82 * Math.max(0, g);
          const best = i === maxIdx;
          return (
            <div key={i} style={{ width: barW, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%" }}>
              <div style={{ fontSize: Math.min(44, barW * 0.3), fontWeight: 800, color: best ? theme.accent2 : theme.text, marginBottom: 12, opacity: Math.min(1, g * 2), fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                {scene.prefix}{formatValue(it.value * Math.min(1, g), locale, decimalsOf(it.value), unit)}{scene.suffix}
              </div>
              <div
                style={{
                  width: "100%",
                  height: h,
                  borderRadius: theme.name === "bold" ? 4 : "18px 18px 6px 6px",
                  background: best ? `linear-gradient(180deg, ${theme.accent2}, ${theme.accent})` : `linear-gradient(180deg, ${theme.accent}, ${theme.accent}88)`,
                  boxShadow: best ? `0 0 40px ${theme.accent2}88` : undefined,
                }}
              />
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap, marginTop: 18, borderTop: `3px solid ${theme.muted}` , paddingTop: 16 }}>
        {items.map((it, i) => (
          <div key={i} style={{ width: barW, textAlign: "center", fontSize: 32, color: theme.muted, fontFamily: theme.bodyFont, fontWeight: 600, opacity: interpolate(frame, [14 + i * 6, 26 + i * 6], [0, 1], CLAMP) }}>
            {it.label}
          </div>
        ))}
      </div>
    </div>
  );
};

/** Smooth path through points (Catmull-Rom → cubic Bézier). */
const smoothPath = (pts: { x: number; y: number }[]) => {
  if (pts.length < 2) return "";
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`;
  }
  return d;
};

const LineChart: React.FC<SceneProps> = ({ scene, theme, locale, dur }) => {
  const frame = useCurrentFrame();
  const items = scene.items.filter((i) => i.value !== null) as { label: string; value: number }[];
  const values = items.map((i) => i.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const H = 700;
  const padY = 80;
  const pts = items.map((it, i) => ({ x: 40 + (i / Math.max(1, items.length - 1)) * (W - 80), y: padY + (1 - (it.value - min) / span) * (H - padY * 2) }));
  const d = smoothPath(pts);
  const draw = useProgress(8, Math.min(60, dur * 0.6), Easing.inOut(Easing.cubic));
  const last = items[items.length - 1];
  const rising = last.value >= items[0].value;
  const unit = Boolean(scene.suffix.trim());
  const pulse = 1 + 0.25 * Math.sin(frame / 5);
  return (
    <div style={{ width: W }}>
      <Title text={scene.headline} theme={theme} />
      <svg width={W} height={H} style={{ overflow: "visible" }}>
        <defs>
          <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={theme.accent} stopOpacity={0.55} />
            <stop offset="1" stopColor={theme.accent} stopOpacity={0} />
          </linearGradient>
          <clipPath id="reveal">
            <rect x={0} y={-100} width={W * draw} height={H + 200} />
          </clipPath>
        </defs>
        {[0, 0.33, 0.66, 1].map((f) => (
          <line key={f} x1={0} x2={W} y1={padY + f * (H - padY * 2)} y2={padY + f * (H - padY * 2)} stroke={theme.cardBorder} strokeWidth={2} strokeDasharray="8 10" />
        ))}
        <path d={`${d} L ${pts[pts.length - 1].x} ${H} L ${pts[0].x} ${H} Z`} fill="url(#area)" clipPath="url(#reveal)" />
        <path d={d} fill="none" stroke={theme.accent2} strokeWidth={10} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw}
          style={{ filter: `drop-shadow(0 0 16px ${theme.accent2})` }} />
        {pts.map((p, i) => {
          const at = i / Math.max(1, pts.length - 1);
          const s = interpolate(draw, [at - 0.1, at + 0.0001], [0, 1], CLAMP);
          return (
            <g key={i} opacity={s}>
              <circle cx={p.x} cy={p.y} r={14 * s * (i === pts.length - 1 ? pulse : 1)} fill={theme.bg} stroke={theme.accent2} strokeWidth={6} />
              <text x={p.x} y={H + 50} fill={theme.muted} fontSize={30} fontWeight={600} textAnchor="middle" fontFamily={theme.bodyFont}>{items[i].label}</text>
            </g>
          );
        })}
      </svg>
      <div style={{ marginTop: 90, display: "flex", alignItems: "center", gap: 24, opacity: interpolate(draw, [0.7, 1], [0, 1], CLAMP) }}>
        <div style={{ fontSize: 34, fontWeight: 800, padding: "10px 22px", borderRadius: 999, background: rising ? "#10B98133" : "#EF444433", color: rising ? "#34D399" : "#F87171" }}>
          {rising ? "▲" : "▼"} {items[0].value ? `${Math.abs(((last.value - items[0].value) / items[0].value) * 100).toFixed(0)}%` : ""}
        </div>
        <div style={{ fontSize: 46, fontWeight: 800, color: theme.text, fontVariantNumeric: "tabular-nums" }}>
          {scene.prefix}{formatValue(last.value, locale, decimalsOf(last.value), unit)}{scene.suffix}
          <span style={{ fontSize: 30, color: theme.muted, marginLeft: 12 }}>{last.label}</span>
        </div>
      </div>
    </div>
  );
};

const Donut: React.FC<SceneProps> = ({ scene, theme, locale, dur }) => {
  const value = Math.max(0, Math.min(100, scene.value ?? 0));
  const draw = useProgress(6, Math.min(50, dur * 0.6), Easing.out(Easing.exp));
  const pop = useIn(0, { damping: 13 });
  const size = 620;
  const r = 240;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ position: "relative", width: size, height: size, transform: `scale(${0.7 + pop * 0.3}) rotate(${(1 - pop) * -40}deg)` }}>
        <svg width={size} height={size}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={theme.cardBorder} strokeWidth={90} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={theme.accent} strokeWidth={90} pathLength={1} strokeDasharray={1}
            strokeDashoffset={1 - (value / 100) * draw} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
          <circle cx={size / 2} cy={size / 2} r={r + 62} fill="none" stroke={theme.accent2} strokeWidth={4} pathLength={1} strokeDasharray={1}
            strokeDashoffset={1 - (value / 100) * draw} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Counter value={value} prefix="" suffix="%" locale={locale} start={6} length={Math.min(50, dur * 0.6)} size={150} color={theme.text} font={theme.titleFont} />
        </div>
      </div>
      <div style={{ marginTop: 60, width: W }}>
        <AnimatedWords text={scene.headline} theme={theme} size={fitFont(scene.headline, 66, 46, 1, 20)} delay={16} stagger={3} weight={700} />
      </div>
    </div>
  );
};

const Comparison: React.FC<SceneProps> = ({ scene, theme, locale, dur }) => {
  const frame = useCurrentFrame();
  const [a, b] = scene.items as { label: string; value: number }[];
  const max = Math.max(a.value, b.value, 1);
  const vs = useIn(16, { damping: 9, stiffness: 160 });
  const unit = Boolean(scene.suffix.trim());
  const change = a.value ? ((b.value - a.value) / Math.abs(a.value)) * 100 : null;
  const card = (it: { label: string; value: number }, i: number) => {
    const s = useIn(i * 6, { damping: 15 });
    const g = interpolate(frame, [12 + i * 6, 50 + i * 6], [0, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) });
    const win = it.value === max;
    return (
      <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", opacity: s, transform: `translateX(${(1 - s) * (i ? 200 : -200)}px)` }}>
        <div style={{ height: 560, width: 200, display: "flex", alignItems: "flex-end", marginBottom: 30 }}>
          <div style={{ width: "100%", height: `${(it.value / max) * 100 * g}%`, borderRadius: 24, background: win ? `linear-gradient(180deg, ${theme.accent2}, ${theme.accent})` : `${theme.muted}55`, boxShadow: win ? `0 0 50px ${theme.accent2}88` : undefined }} />
        </div>
        <div style={{ fontSize: fitFont(String(it.value) + scene.suffix, 84, 52, 4, 5), fontWeight: 800, color: win ? theme.text : theme.muted, fontFamily: theme.titleFont, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
          {scene.prefix}{formatValue(it.value * g, locale, decimalsOf(it.value), unit)}{scene.suffix}
        </div>
        <div style={{ fontSize: 36, color: theme.muted, fontWeight: 600, marginTop: 8, textAlign: "center" }}>{it.label}</div>
      </div>
    );
  };
  return (
    <div style={{ width: W }}>
      <Title text={scene.headline} theme={theme} />
      <div style={{ position: "relative", display: "flex", gap: 60 }}>
        {card(a, 0)}
        {card(b, 1)}
        <div style={{ position: "absolute", left: "50%", top: 220, width: 130, height: 130, marginLeft: -65, borderRadius: "50%", background: theme.accent, color: theme.name === "bold" ? "#000" : "#fff",
          display: "flex", alignItems: "center", justifyContent: "center", fontSize: 50, fontWeight: 900, transform: `scale(${vs}) rotate(${(1 - vs) * 180}deg)`, boxShadow: `0 0 40px ${theme.accent}` }}>
          VS
        </div>
      </div>
      {change !== null && isFinite(change) && (
        <div style={{ marginTop: 40, display: "flex", justifyContent: "center", opacity: interpolate(frame, [40, 52], [0, 1], CLAMP) }}>
          <div style={{ fontSize: 40, fontWeight: 800, padding: "12px 28px", borderRadius: 999, background: change >= 0 ? "#10B98133" : "#EF444433", color: change >= 0 ? "#34D399" : "#F87171" }}>
            {change >= 0 ? "▲ +" : "▼ "}{Math.abs(change).toFixed(Math.abs(change) < 10 ? 1 : 0)}%
          </div>
        </div>
      )}
    </div>
  );
};

const List: React.FC<SceneProps> = ({ scene, theme, dur }) => {
  const frame = useCurrentFrame();
  const n = scene.items.length;
  const gap = Math.max(8, Math.floor((dur * 0.55) / Math.max(1, n)));
  return (
    <div style={{ width: W }}>
      <Title text={scene.headline} theme={theme} />
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        {scene.items.map((it, i) => {
          const d = 12 + i * gap;
          const s = interpolate(frame, [d, d + 18], [0, 1], { ...CLAMP, easing: Easing.out(Easing.back(1.4)) });
          const dir = i % 2 ? 1 : -1;
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 30, padding: "30px 34px", borderRadius: theme.name === "bold" ? 8 : 30, background: theme.card, border: `2px solid ${theme.cardBorder}`,
              opacity: Math.min(1, s * 1.5), transform: `translateX(${(1 - s) * dir * 300}px) rotate(${(1 - s) * dir * 4}deg)` }}>
              <div style={{ flexShrink: 0, width: 84, height: 84, borderRadius: theme.name === "bold" ? 8 : 42, background: i % 2 ? theme.accent2 : theme.accent, color: theme.name === "bold" ? "#000" : "#fff",
                display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44, fontWeight: 900 }}>
                {i + 1}
              </div>
              <div style={{ fontSize: 48, fontWeight: 700, color: theme.text, lineHeight: 1.15 }}>{it.label}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const IconScene: React.FC<SceneProps> = ({ scene, theme }) => {
  const frame = useCurrentFrame();
  const pop = useIn(0, { damping: 11, stiffness: 120 });
  const draw = useProgress(6, 34);
  const float = Math.sin(frame / 18) * 14;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ position: "relative", width: 520, height: 520, display: "flex", alignItems: "center", justifyContent: "center", transform: `translateY(${float}px) scale(${pop})` }}>
        <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: `radial-gradient(circle, ${theme.accent}55 0%, ${theme.accent}10 60%, transparent 70%)` }} />
        <div style={{ position: "absolute", inset: 40, borderRadius: "50%", border: `3px solid ${theme.accent}`, transform: `rotate(${frame}deg)`, borderTopColor: "transparent", borderBottomColor: "transparent" }} />
        <div style={{ position: "absolute", inset: 0, borderRadius: "50%", border: `2px dashed ${theme.accent2}`, opacity: 0.6, transform: `rotate(${-frame * 0.5}deg)` }} />
        <DrawIcon name={scene.icon} size={260} color={theme.name === "minimal" ? theme.accent : theme.text} progress={draw} strokeWidth={1.4} glow={theme.accent} />
      </div>
      <div style={{ marginTop: 70, width: W }}>
        <AnimatedWords text={scene.headline} theme={theme} size={fitFont(scene.headline, 92, 60, 1.6, 16)} delay={14} stagger={4} emphasis={scene.emphasis} />
      </div>
    </div>
  );
};

const Quote: React.FC<SceneProps> = ({ scene, theme }) => {
  const mark = useIn(0, { damping: 10 });
  const line = useProgress(10, 30);
  return (
    <div style={{ width: W, position: "relative" }}>
      <div style={{ fontSize: 400, lineHeight: 0.6, fontFamily: "Georgia, serif", color: theme.accent, opacity: 0.9, transform: `scale(${mark}) rotate(${(1 - mark) * -30}deg)`, transformOrigin: "0 0", height: 180 }}>“</div>
      <div style={{ display: "flex", gap: 34 }}>
        <div style={{ width: 10, borderRadius: 5, background: theme.accent2, height: `${line * 100}%`, minHeight: 0 }} />
        <AnimatedWords text={scene.headline} theme={theme} size={fitFont(scene.headline, 92, 64, 0.6, 40)} delay={6} stagger={2} align="left" weight={700} upper={false} />
      </div>
    </div>
  );
};

const Outro: React.FC<SceneProps> = ({ scene, theme }) => {
  const frame = useCurrentFrame();
  const conv = useIn(0, { damping: 20, stiffness: 50 });
  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center" }}>
      {Array.from({ length: 8 }).map((_, i) => {
        const a = (i / 8) * Math.PI * 2 + frame / 60;
        const r = 900 * (1 - conv) + 380;
        return <div key={i} style={{ position: "absolute", left: "50%", top: "50%", width: 26, height: 26, marginLeft: -13, marginTop: -13, borderRadius: "50%", background: i % 2 ? theme.accent : theme.accent2, transform: `translate(${Math.cos(a) * r}px, ${Math.sin(a) * r}px)`, boxShadow: `0 0 24px ${theme.accent}` }} />;
      })}
      <AnimatedWords text={scene.headline} theme={theme} size={fitFont(scene.headline, 116, 76, 2, 14)} delay={6} stagger={5} emphasis={scene.emphasis || scene.headline.split(" ").slice(-1)[0]} />
      <Sub text={scene.sub} theme={theme} delay={26} />
    </div>
  );
};

export const SceneSwitch: React.FC<SceneProps> = (props) => {
  switch (props.scene.type) {
    case "hook": return <Hook {...props} />;
    case "stat": return <Stat {...props} />;
    case "bar_chart": return props.scene.items.length >= 2 ? <BarChart {...props} /> : <Kinetic {...props} />;
    case "line_chart": return props.scene.items.length >= 2 ? <LineChart {...props} /> : <Kinetic {...props} />;
    case "donut": return <Donut {...props} />;
    case "comparison": return props.scene.items.length >= 2 ? <Comparison {...props} /> : <Kinetic {...props} />;
    case "list": return props.scene.items.length >= 2 ? <List {...props} /> : <Kinetic {...props} />;
    case "icon": return <IconScene {...props} />;
    case "quote": return <Quote {...props} />;
    case "outro": return <Outro {...props} />;
    default: return <Kinetic {...props} />;
  }
};
