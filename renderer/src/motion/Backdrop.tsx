import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import type { Theme } from "../themes";

/** Calm background: soft gradient with two very slowly drifting light pools. */
export const Backdrop: React.FC<{ theme: Theme }> = ({ theme }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = frame / 30;
  const light = theme.name === "minimal";
  const pools = [
    { c: theme.accent, s: 1300, x: 0.2, y: 0.22, sp: 0.05 },
    { c: theme.accent2, s: 1100, x: 0.85, y: 0.78, sp: 0.04 },
  ];
  return (
    <AbsoluteFill style={{ background: `linear-gradient(170deg, ${theme.bg} 0%, ${theme.bg2} 60%, ${theme.bg} 100%)`, overflow: "hidden" }}>
      {pools.map((p, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: (p.x + Math.sin(t * p.sp + i * 2) * 0.06) * width - p.s / 2,
            top: (p.y + Math.cos(t * p.sp + i) * 0.04) * height - p.s / 2,
            width: p.s,
            height: p.s,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${p.c} 0%, transparent 65%)`,
            opacity: light ? 0.12 : theme.name === "bold" ? 0.14 : 0.28,
            filter: "blur(40px)",
          }}
        />
      ))}
    </AbsoluteFill>
  );
};
