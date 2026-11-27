import React from "react";
import { AbsoluteFill, Audio, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { Captions } from "../components/Captions";
import { getTheme, themeFromStyle } from "../themes";
import { Backdrop } from "./Backdrop";
import { SceneSwitch } from "./Scenes";
import { SceneFrame } from "./Transitions";
import type { MotionProps } from "./types";
import { TRANSITION } from "./util";

const ProgressBar: React.FC<{ color: string }> = ({ color }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 5, background: "rgba(127,127,127,0.15)" }}>
      <div style={{ width: `${(frame / durationInFrames) * 100}%`, height: "100%", background: color }} />
    </div>
  );
};

export const MotionVideo: React.FC<MotionProps> = ({ template, style, locale, audioSrc, showCaptions, scenes, words, durationInFrames }) => {
  const theme = style ? themeFromStyle(style) : getTheme(template);
  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: theme.bodyFont }}>
      <Backdrop theme={theme} />
      {scenes.map((scene, i) => {
        const isLast = i === scenes.length - 1;
        const remaining = durationInFrames - scene.startFrame;
        const length = Math.max(1, Math.min(isLast ? remaining : scene.durationInFrames + TRANSITION, remaining));
        return (
          <Sequence key={i} from={scene.startFrame} durationInFrames={length} name={`${i + 1}. ${scene.type}`}>
            <SceneFrame dur={scene.durationInFrames} isFirst={i === 0} isLast={isLast}>
              <SceneSwitch scene={scene} theme={theme} locale={locale} dur={scene.durationInFrames} />
            </SceneFrame>
          </Sequence>
        );
      })}
      {showCaptions ? <Captions words={words} theme={theme} /> : null}
      <ProgressBar color={theme.accent} />
      {audioSrc ? <Audio src={audioSrc} /> : null}
    </AbsoluteFill>
  );
};
