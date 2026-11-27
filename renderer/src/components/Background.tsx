import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import type { Theme } from "../themes";

/** Slowly drifting gradient blobs plus a template-specific texture. */
export const Background: React.FC<{ theme: Theme }> = ({ theme }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = frame / 30;

  const blobs = [
    { color: theme.accent, size: 900, x: 0.15, y: 0.18, sx: 0.12, sy: 0.08, speed: 0.21 },
    { color: theme.accent2, size: 760, x: 0.85, y: 0.55, sx: 0.1, sy: 0.12, speed: 0.17 },
    { color: theme.accent, size: 640, x: 0.3, y: 0.92, sx: 0.14, sy: 0.06, speed: 0.13 },
  ];
  const blobOpacity = theme.name === "minimal" ? 0.18 : theme.name === "bold" ? 0.22 : 0.45;

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(160deg, ${theme.bg} 0%, ${theme.bg2} 55%, ${theme.bg} 100%)`,
        overflow: "hidden",
      }}
    >
      {blobs.map((b, i) => {
        const cx = (b.x + Math.sin(t * b.speed + i * 2) * b.sx) * width;
        const cy = (b.y + Math.cos(t * b.speed * 1.3 + i) * b.sy) * height;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: cx - b.size / 2,
              top: cy - b.size / 2,
              width: b.size,
              height: b.size,
              borderRadius: "50%",
              background: `radial-gradient(circle, ${b.color} 0%, transparent 65%)`,
              opacity: blobOpacity,
              filter: "blur(40px)",
            }}
          />
        );
      })}

      {theme.name === "modern" && (
        <AbsoluteFill
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)",
            backgroundSize: "90px 90px",
            backgroundPosition: `0px ${(frame * 0.6) % 90}px`,
          }}
        />
      )}

      {theme.name === "bold" && (
        <AbsoluteFill
          style={{
            backgroundImage: `repeating-linear-gradient(-45deg, rgba(250,204,21,0.07) 0px, rgba(250,204,21,0.07) 18px, transparent 18px, transparent 60px)`,
            backgroundPosition: `${(frame * 1.2) % 85}px 0px`,
          }}
        />
      )}

      {theme.name === "minimal" && (
        <AbsoluteFill
          style={{
            backgroundImage: "radial-gradient(rgba(28,27,25,0.08) 1.5px, transparent 1.5px)",
            backgroundSize: "36px 36px",
          }}
        />
      )}
    </AbsoluteFill>
  );
};
