import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { Theme } from "../themes";
import { CLAMP, TRANSITION } from "./util";

/**
 * Shape transition played over a scene cut (After Effects style): it covers the screen at the
 * moment the scenes swap, then clears. Three variants rotate through the video.
 */
export const ShapeWipe: React.FC<{ variant: number; theme: Theme }> = ({ variant, theme }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const total = TRANSITION + 8;
  const p = interpolate(frame, [0, total], [0, 1], { ...CLAMP, easing: Easing.inOut(Easing.cubic) });
  const colors = [theme.accent, theme.accent2, theme.name === "minimal" ? theme.text : "#ffffff"];

  if (variant % 3 === 0) {
    // Three diagonal bands sweep across.
    return (
      <AbsoluteFill style={{ overflow: "hidden" }}>
        {colors.map((c, i) => {
          const local = interpolate(p, [i * 0.08, 0.84 + i * 0.08], [-1.4, 1.4], CLAMP);
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: -width,
                top: height / 2 - 700,
                width: width * 3,
                height: 1400,
                background: c,
                opacity: i === 2 ? 0.9 : 1,
                transform: `rotate(-24deg) translateX(${local * width * 1.6}px) scaleY(${0.35 + 0.15 * i})`,
              }}
            />
          );
        })}
      </AbsoluteFill>
    );
  }
  if (variant % 3 === 1) {
    // Circle iris grows and then opens from the centre.
    const outer = interpolate(p, [0, 0.55], [0, 2300], CLAMP);
    const inner = interpolate(p, [0.45, 1], [0, 2300], CLAMP);
    return (
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
        <div
          style={{
            width: outer,
            height: outer,
            borderRadius: "50%",
            background: `radial-gradient(circle, transparent ${inner / 2 - 1}px, ${theme.accent} ${inner / 2}px)`,
            boxShadow: `0 0 120px ${theme.accent2}`,
          }}
        />
      </AbsoluteFill>
    );
  }
  // Vertical blinds slide up.
  const strips = 6;
  return (
    <AbsoluteFill style={{ flexDirection: "row" }}>
      {Array.from({ length: strips }).map((_, i) => {
        const d = i * 0.05;
        const y = interpolate(p, [d, 0.5 + d, 0.55 + d, 1], [height, 0, 0, -height], CLAMP);
        return <div key={i} style={{ flex: 1, background: i % 2 ? theme.accent : theme.accent2, transform: `translateY(${y}px)` }} />;
      })}
    </AbsoluteFill>
  );
};

/** Scene wrapper: slow camera push-in and a blur/scale exit that overlaps the next scene. */
export const SceneFrame: React.FC<{ dur: number; isLast: boolean; children: React.ReactNode }> = ({ dur, isLast, children }) => {
  const frame = useCurrentFrame();
  const exit = isLast ? 0 : interpolate(frame, [dur - 2, dur + TRANSITION - 4], [0, 1], { ...CLAMP, easing: Easing.in(Easing.cubic) });
  const push = interpolate(frame, [0, dur + TRANSITION], [1, 1.06], CLAMP);
  return (
    <AbsoluteFill
      style={{
        opacity: 1 - exit,
        transform: `scale(${push * (1 + exit * 0.15)})`,
        filter: exit > 0.01 ? `blur(${exit * 18}px)` : undefined,
      }}
    >
      <AbsoluteFill style={{ padding: "210px 80px 440px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
