import React from "react";
import { AbsoluteFill, random, useCurrentFrame, useVideoConfig } from "remotion";
import { useAudioData, visualizeAudio } from "@remotion/media-utils";
import type { Theme } from "../themes";

/** Animated gradient mesh, drifting particles and a template texture. */
export const Backdrop: React.FC<{ theme: Theme }> = ({ theme }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = frame / 30;
  const light = theme.name === "minimal";

  const blobs = [
    { c: theme.accent, s: 1100, x: 0.1, y: 0.15, ax: 0.18, ay: 0.1, sp: 0.16 },
    { c: theme.accent2, s: 950, x: 0.95, y: 0.45, ax: 0.15, ay: 0.14, sp: 0.12 },
    { c: theme.accent, s: 800, x: 0.35, y: 0.95, ax: 0.2, ay: 0.08, sp: 0.1 },
    { c: theme.accent2, s: 600, x: 0.6, y: 0.1, ax: 0.12, ay: 0.06, sp: 0.2 },
  ];

  return (
    <AbsoluteFill style={{ background: `linear-gradient(165deg, ${theme.bg} 0%, ${theme.bg2} 50%, ${theme.bg} 100%)`, overflow: "hidden" }}>
      {blobs.map((b, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: (b.x + Math.sin(t * b.sp + i * 1.7) * b.ax) * width - b.s / 2,
            top: (b.y + Math.cos(t * b.sp * 1.2 + i) * b.ay) * height - b.s / 2,
            width: b.s,
            height: b.s,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${b.c} 0%, transparent 62%)`,
            opacity: light ? 0.16 : theme.name === "bold" ? 0.2 : 0.42,
            filter: "blur(30px)",
          }}
        />
      ))}

      {theme.name === "modern" && (
        // Perspective grid floor.
        <div style={{ position: "absolute", left: -600, right: -600, bottom: -200, height: 900, perspective: 700, overflow: "hidden" }}>
          <div
            style={{
              position: "absolute",
              inset: 0,
              transform: "rotateX(68deg)",
              transformOrigin: "50% 100%",
              backgroundImage: `linear-gradient(${theme.accent}55 2px, transparent 2px), linear-gradient(90deg, ${theme.accent}55 2px, transparent 2px)`,
              backgroundSize: "120px 120px",
              backgroundPosition: `0px ${(frame * 3) % 120}px`,
              maskImage: "linear-gradient(to top, black 10%, transparent 90%)",
              WebkitMaskImage: "linear-gradient(to top, black 10%, transparent 90%)",
            }}
          />
        </div>
      )}
      {theme.name === "bold" && (
        <AbsoluteFill
          style={{
            backgroundImage: `repeating-linear-gradient(-45deg, ${theme.accent}12 0px, ${theme.accent}12 16px, transparent 16px, transparent 64px)`,
            backgroundPosition: `${(frame * 1.5) % 90}px 0px`,
          }}
        />
      )}
      {light && (
        <AbsoluteFill style={{ backgroundImage: "radial-gradient(rgba(28,27,25,0.08) 1.6px, transparent 1.6px)", backgroundSize: "40px 40px" }} />
      )}

      {/* Particles drifting upward. */}
      {Array.from({ length: 36 }).map((_, i) => {
        const speed = 0.6 + random(`s${i}`) * 1.6;
        const y = (random(`y${i}`) * height - frame * speed) % height;
        const size = 3 + random(`z${i}`) * 7;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: random(`x${i}`) * width + Math.sin(frame / 40 + i) * 20,
              top: y < 0 ? y + height : y,
              width: size,
              height: size,
              borderRadius: "50%",
              background: i % 3 === 0 ? theme.accent2 : light ? theme.accent : "#ffffff",
              opacity: (0.15 + 0.35 * Math.abs(Math.sin(frame / 25 + i))) * (light ? 0.6 : 1),
            }}
          />
        );
      })}

      {/* Vignette */}
      {!light && <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)" }} />}
    </AbsoluteFill>
  );
};

/** Glow and equalizer that react to the narration's loudness. */
export const AudioPulse: React.FC<{ src: string; theme: Theme }> = ({ src, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const audioData = useAudioData(src);
  if (!audioData) return null;
  const bins = visualizeAudio({ fps, frame, audioData, numberOfSamples: 32 });
  const level = Math.min(1, (bins.slice(0, 8).reduce((a, b) => a + b, 0) / 8) * 2.2);
  const bars = bins.slice(0, 24);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "42%",
          width: 1100,
          height: 1100,
          marginLeft: -550,
          marginTop: -550,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${theme.accent}${theme.name === "minimal" ? "22" : "33"} 0%, transparent 60%)`,
          transform: `scale(${0.85 + level * 0.35})`,
        }}
      />
      <div style={{ position: "absolute", bottom: 70, left: 0, right: 0, display: "flex", justifyContent: "center", alignItems: "flex-end", gap: 8, height: 70, opacity: 0.45 }}>
        {bars.map((v, i) => (
          <div key={i} style={{ width: 10, borderRadius: 5, height: 6 + Math.min(1, v * 3) * 64, background: i % 2 ? theme.accent2 : theme.accent }} />
        ))}
      </div>
    </AbsoluteFill>
  );
};
