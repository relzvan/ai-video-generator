import React from "react";
import { AbsoluteFill, Audio, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { Background } from "./components/Background";
import { Captions } from "./components/Captions";
import { Scene, TRANSITION_FRAMES } from "./components/Scene";
import { getTheme } from "./themes";
import type { VideoProps } from "./types";

const ProgressBar: React.FC<{ color: string }> = ({ color }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 10, background: "rgba(127,127,127,0.18)" }}>
      <div style={{ width: `${(frame / durationInFrames) * 100}%`, height: "100%", background: color }} />
    </div>
  );
};

export const AutoVideo: React.FC<VideoProps> = ({ template, audioSrc, scenes, words, durationInFrames }) => {
  const theme = getTheme(template);
  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: theme.bodyFont }}>
      <Background theme={theme} />
      {scenes.map((scene, i) => {
        const isLast = i === scenes.length - 1;
        const remaining = durationInFrames - scene.startFrame;
        const length = Math.max(1, Math.min(isLast ? remaining : scene.durationInFrames + TRANSITION_FRAMES, remaining));
        return (
          <Sequence key={i} from={scene.startFrame} durationInFrames={length} name={`Halaman ${scene.pageNumber}`}>
            <Scene scene={scene} theme={theme} index={i} total={scenes.length} isLast={isLast} />
          </Sequence>
        );
      })}
      <Captions words={words} theme={theme} />
      <ProgressBar color={theme.accent} />
      {audioSrc ? <Audio src={audioSrc} /> : null}
    </AbsoluteFill>
  );
};
