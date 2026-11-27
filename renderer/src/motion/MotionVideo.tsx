import React from "react";
import { AbsoluteFill, Audio, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { Captions } from "../components/Captions";
import { getTheme } from "../themes";
import { AudioPulse, Backdrop } from "./Backdrop";
import { SceneSwitch } from "./Scenes";
import { SceneFrame, ShapeWipe } from "./Transitions";
import type { MotionProps } from "./types";
import { TRANSITION } from "./util";

const ProgressBar: React.FC<{ a: string; b: string }> = ({ a, b }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 10, background: "rgba(127,127,127,0.18)" }}>
      <div style={{ width: `${(frame / durationInFrames) * 100}%`, height: "100%", background: `linear-gradient(90deg, ${a}, ${b})` }} />
    </div>
  );
};

export const MotionVideo: React.FC<MotionProps> = ({ template, locale, audioSrc, showCaptions, scenes, words, durationInFrames }) => {
  const theme = getTheme(template);
  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: theme.bodyFont }}>
      <Backdrop theme={theme} />
      {audioSrc ? <AudioPulse src={audioSrc} theme={theme} /> : null}

      {scenes.map((scene, i) => {
        const isLast = i === scenes.length - 1;
        const remaining = durationInFrames - scene.startFrame;
        const length = Math.max(1, Math.min(isLast ? remaining : scene.durationInFrames + TRANSITION, remaining));
        return (
          <Sequence key={i} from={scene.startFrame} durationInFrames={length} name={`${i + 1}. ${scene.type}`}>
            <SceneFrame dur={scene.durationInFrames} isLast={isLast}>
              <SceneSwitch scene={scene} theme={theme} locale={locale} dur={scene.durationInFrames} />
            </SceneFrame>
          </Sequence>
        );
      })}

      {scenes.slice(1).map((scene, i) => (
        <Sequence key={`w${i}`} from={Math.max(0, scene.startFrame - Math.round(TRANSITION / 2) - 3)} durationInFrames={TRANSITION + 8} name="transition">
          <ShapeWipe variant={i} theme={theme} />
        </Sequence>
      ))}

      {showCaptions ? <Captions words={words} theme={theme} /> : null}
      <ProgressBar a={theme.accent} b={theme.accent2} />
      {audioSrc ? <Audio src={audioSrc} /> : null}
    </AbsoluteFill>
  );
};
