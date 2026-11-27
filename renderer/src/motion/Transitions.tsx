import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { CLAMP, EASE, TRANSITION } from "./util";

/**
 * Scene wrapper: soft fade/rise in, a barely-noticeable push-in while on screen,
 * and a gentle fade/lift out that crossfades with the next scene.
 */
export const SceneFrame: React.FC<{ dur: number; isFirst: boolean; isLast: boolean; children: React.ReactNode }> = ({ dur, isFirst, isLast, children }) => {
  const frame = useCurrentFrame();
  const enter = isFirst ? 1 : interpolate(frame, [0, TRANSITION + 4], [0, 1], { ...CLAMP, easing: EASE });
  const exit = isLast ? 0 : interpolate(frame, [dur - 2, dur + TRANSITION - 2], [0, 1], { ...CLAMP, easing: Easing.inOut(Easing.quad) });
  const push = interpolate(frame, [0, dur + TRANSITION], [1, 1.02], CLAMP);
  return (
    <AbsoluteFill
      style={{
        opacity: Math.min(enter, 1 - exit),
        transform: `translateY(${(1 - enter) * 24 - exit * 24}px) scale(${push})`,
      }}
    >
      <AbsoluteFill style={{ padding: "210px 80px 440px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
