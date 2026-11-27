import React from "react";
import { Composition } from "remotion";
import { AutoVideo } from "./AutoVideo";
import type { VideoProps } from "./types";

const fps = 30;

// Sample props so the composition can be previewed in Remotion Studio.
const sampleProps: VideoProps = {
  fps,
  durationInFrames: fps * 12,
  template: "modern",
  audioSrc: null,
  docTitle: "Contoh Dokumen",
  scenes: [
    {
      startFrame: 0,
      durationInFrames: fps * 6,
      title: "Ubah PDF Jadi Video Otomatis",
      bullets: ["Upload PDF dan audio", "Animasi dibuat otomatis", "Siap untuk Reels & TikTok"],
      image: null,
      imageAspect: 0.75,
      pageNumber: 1,
    },
    {
      startFrame: fps * 6,
      durationInFrames: fps * 6,
      title: "Subtitle Mengikuti Suara",
      bullets: ["Setiap kata disorot saat diucapkan"],
      image: null,
      imageAspect: 0.75,
      pageNumber: 2,
    },
  ],
  words: "Ini adalah contoh subtitle yang bergerak mengikuti suara narasi kamu.".split(" ").map((text, i) => ({
    text,
    startFrame: 15 + i * 12,
    endFrame: 15 + i * 12 + 10,
  })),
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="AutoVideo"
    component={AutoVideo}
    width={1080}
    height={1920}
    fps={fps}
    durationInFrames={sampleProps.durationInFrames}
    defaultProps={sampleProps}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.max(1, Math.round(props.durationInFrames)),
      fps: props.fps || fps,
    })}
  />
);
