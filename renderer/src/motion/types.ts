import type { TemplateName, WordData } from "../types";

export type SceneType =
  | "hook"
  | "kinetic"
  | "stat"
  | "bar_chart"
  | "line_chart"
  | "donut"
  | "comparison"
  | "list"
  | "icon"
  | "quote"
  | "outro";

export type Item = { label: string; value: number | null };

export type MotionScene = {
  type: SceneType;
  startFrame: number;
  durationInFrames: number;
  headline: string;
  sub: string;
  emphasis: string;
  value: number | null;
  prefix: string;
  suffix: string;
  items: Item[];
  icon: string;
};

export type MotionProps = {
  fps: number;
  durationInFrames: number;
  template: TemplateName;
  locale: string;
  audioSrc: string | null;
  showCaptions: boolean;
  scenes: MotionScene[];
  words: WordData[];
};
