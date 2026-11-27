import React from "react";
import { AbsoluteFill, Img, interpolate, spring, useCurrentFrame, useVideoConfig, Easing } from "remotion";
import type { Theme } from "../themes";
import type { SceneData } from "../types";

export const TRANSITION_FRAMES = 14;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

type Props = {
  scene: SceneData;
  theme: Theme;
  index: number;
  total: number;
  isLast: boolean;
};

/** One PDF page as an animated scene: counter chip, kinetic title, floating image card, bullets. */
export const Scene: React.FC<Props> = ({ scene, theme, index, total, isLast }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const dur = Math.max(1, scene.durationInFrames);

  // Scene-level enter / exit.
  const enter = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 18 });
  const exit = isLast ? 0 : interpolate(frame, [dur, dur + TRANSITION_FRAMES], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  const sceneOpacity = Math.min(enter, 1 - exit);
  const sceneY = (1 - enter) * 80 - exit * 120;
  const sceneScale = 1 - exit * 0.06;
  const sceneBlur = exit * 12;

  // Title: word-by-word reveal.
  const titleText = theme.titleUpper ? scene.title.toUpperCase() : scene.title;
  const titleWords = titleText.split(/\s+/).filter(Boolean);
  const titleSize = titleText.length > 60 ? 70 : titleText.length > 35 ? 84 : 100;

  // Image card.
  const hasImage = Boolean(scene.image);
  const cardW = width - 160;
  const aspect = scene.imageAspect > 0 ? scene.imageAspect : 0.75;
  const cardH = Math.min(cardW / aspect, scene.bullets.length > 0 ? 760 : 980);
  const cardIn = spring({ frame: frame - 8, fps, config: { damping: 14, stiffness: 90, mass: 0.9 } });
  const kenBurns = interpolate(frame, [0, dur + TRANSITION_FRAMES], [1.04, 1.18], clamp);
  const panY = interpolate(frame, [0, dur + TRANSITION_FRAMES], [0, -40], clamp);
  const floatRotX = Math.sin(frame / 38) * 3;
  const floatRotY = Math.cos(frame / 45) * 4;

  // Bullets spread across the first ~60% of the scene.
  const bulletStart = 20;
  const bulletGap = scene.bullets.length > 0 ? Math.max(10, Math.floor((dur * 0.6 - bulletStart) / scene.bullets.length)) : 0;

  // Counter chip.
  const chipIn = spring({ frame: frame - 2, fps, config: { damping: 200 }, durationInFrames: 14 });
  const counterWidth = interpolate(frame, [0, dur], [0, 1], clamp);

  return (
    <AbsoluteFill
      style={{
        opacity: sceneOpacity,
        transform: `translateY(${sceneY}px) scale(${sceneScale})`,
        filter: sceneBlur > 0.1 ? `blur(${sceneBlur}px)` : undefined,
        padding: "150px 80px 470px",
        display: "flex",
        flexDirection: "column",
        justifyContent: hasImage ? "flex-start" : "center",
        gap: 44,
        color: theme.text,
        fontFamily: theme.bodyFont,
      }}
    >
      {/* Counter chip */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 20,
          opacity: chipIn,
          transform: `translateX(${(1 - chipIn) * -40}px)`,
        }}
      >
        <div
          style={{
            fontSize: 30,
            fontWeight: 700,
            letterSpacing: 3,
            color: theme.name === "bold" ? "#000" : theme.text,
            background: theme.name === "bold" ? theme.accent : theme.card,
            border: `2px solid ${theme.cardBorder}`,
            borderRadius: theme.name === "bold" ? 6 : 999,
            padding: "10px 26px",
          }}
        >
          {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
        </div>
        <div style={{ flex: 1, height: 4, borderRadius: 4, background: theme.cardBorder, overflow: "hidden" }}>
          <div style={{ width: `${counterWidth * 100}%`, height: "100%", background: theme.accent }} />
        </div>
      </div>

      {/* Title */}
      <div
        style={{
          fontFamily: theme.titleFont,
          fontWeight: theme.titleWeight,
          fontSize: titleSize,
          lineHeight: 1.08,
          letterSpacing: theme.titleUpper ? 0 : -1.5,
          display: "flex",
          flexWrap: "wrap",
          columnGap: titleSize * 0.28,
        }}
      >
        {titleWords.map((word, i) => {
          const s = spring({ frame: frame - 4 - i * 3, fps, config: { damping: 15, stiffness: 120 } });
          const highlight = theme.name !== "minimal" && i === titleWords.length - 1 && titleWords.length > 1;
          return (
            <span
              key={i}
              style={{
                display: "inline-block",
                opacity: interpolate(s, [0, 0.6], [0, 1], clamp),
                transform: `translateY(${(1 - s) * 60}px) rotate(${(1 - s) * 4}deg)`,
                filter: `blur(${(1 - Math.min(1, s)) * 10}px)`,
                color: highlight ? theme.accent : theme.text,
                fontStyle: theme.name === "minimal" && i === titleWords.length - 1 ? "italic" : undefined,
              }}
            >
              {word}
            </span>
          );
        })}
      </div>

      {/* Image card */}
      {hasImage && (
        // The card takes whatever height is left, so long titles/bullets never push into the captions.
        <div style={{ perspective: 1600, display: "flex", justifyContent: "center", flex: "1 1 0", minHeight: 0 }}>
          <div
            style={{
              width: cardW,
              height: "100%",
              maxHeight: cardH,
              borderRadius: theme.name === "bold" ? 10 : 36,
              overflow: "hidden",
              background: theme.card,
              border: `${theme.name === "bold" ? 6 : 2}px solid ${theme.cardBorder}`,
              boxShadow:
                theme.name === "minimal"
                  ? "0 30px 80px rgba(28,27,25,0.18)"
                  : `0 40px 120px rgba(0,0,0,0.55), 0 0 80px ${theme.accent}33`,
              opacity: interpolate(cardIn, [0, 0.5], [0, 1], clamp),
              transform: `translateY(${(1 - cardIn) * 160}px) scale(${0.82 + 0.18 * cardIn}) rotateX(${floatRotX + (1 - cardIn) * 25}deg) rotateY(${floatRotY}deg)`,
            }}
          >
            <Img
              src={scene.image as string}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "top center",
                transform: `scale(${kenBurns}) translateY(${panY}px)`,
                transformOrigin: "50% 20%",
              }}
            />
          </div>
        </div>
      )}

      {/* Bullets */}
      {scene.bullets.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          {scene.bullets.map((b, i) => {
            const s = spring({ frame: frame - bulletStart - i * bulletGap, fps, config: { damping: 18, stiffness: 110 } });
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 22,
                  opacity: interpolate(s, [0, 0.5], [0, 1], clamp),
                  transform: `translateX(${(1 - s) * -120}px)`,
                  fontSize: 42,
                  lineHeight: 1.25,
                  fontWeight: theme.name === "bold" ? 600 : 400,
                  color: theme.text,
                }}
              >
                <div
                  style={{
                    flexShrink: 0,
                    marginTop: 14,
                    width: 22,
                    height: 22,
                    borderRadius: theme.name === "bold" ? 3 : 999,
                    background: i % 2 === 0 ? theme.accent : theme.accent2,
                    transform: `scale(${s})`,
                  }}
                />
                <span>{b}</span>
              </div>
            );
          })}
        </div>
      )}
    </AbsoluteFill>
  );
};
