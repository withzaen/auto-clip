import {
  AbsoluteFill,
  Audio,
  Video,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

function getCropCenterX(crops, absTime, fallbackFocusX) {
  if (typeof fallbackFocusX === "number") {
    return Math.max(0, Math.min(1, fallbackFocusX));
  }
  if (!Array.isArray(crops) || crops.length === 0) return 0.5;
  let best = crops[0];
  let bestDiff = Math.abs((best.t ?? best.time ?? 0) - absTime);
  for (let i = 1; i < crops.length; i++) {
    const t = crops[i].t ?? crops[i].time ?? 0;
    const diff = Math.abs(t - absTime);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = crops[i];
    }
  }
  if (typeof best.cx === "number") return Math.max(0, Math.min(1, best.cx));
  if (typeof best.x === "number" && typeof best.w === "number") {
    return Math.max(0, Math.min(1, best.x + best.w / 2));
  }
  return 0.5;
}

function resolveMedia(src) {
  if (!src) return "";
  if (
    src.startsWith("http://") ||
    src.startsWith("https://") ||
    src.startsWith("file://") ||
    src.startsWith("data:") ||
    src.startsWith("blob:")
  ) {
    return src;
  }
  const clean = src.replace(/^\/+/, "");
  if (clean.startsWith("render_tmp/")) {
    return staticFile(clean);
  }
  return `http://127.0.0.1:8000/${clean}`;
}

export const RetentionClip = ({ videoSrc, plan }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const currentTime = frame / fps;

  const gs = plan?.global_style || {};
  const layoutMode = plan?.layout || "follow";
  const proxyOffset = Math.max(0, Number(plan?.proxy_offset || 0));
  const rangeStart = Number(plan?.range_start || 0);
  const absTime = rangeStart + currentTime;
  const videoStartFrame = Math.round(proxyOffset * fps);

  const resolvedMainSrc = resolveMedia(videoSrc);
  const brollCues = plan?.broll_cues || [];
  const whiteCutaways = plan?.white_frame_cutaways || [];

  // 1. Slow Zoom Drift halus sepanjang segmen (1.0 -> 1.06) + Micro Punch-In (1.05 -> 1.0 dalam 5 frames)
  const driftScale = interpolate(
    frame,
    [0, Math.max(1, durationInFrames)],
    [1.0, 1.06],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  // Micro punch-in 5 frames pada awal klip & tepat setelah B-roll/cutaway selesai
  const segmentBoundaries = [
    0,
    ...brollCues.map((c) => Math.round(c.end * fps)),
    ...whiteCutaways.map((wf) => Math.round(wf.end * fps)),
  ];
  let microPunchScale = 1.0;
  for (const boundFrame of segmentBoundaries) {
    const diff = frame - boundFrame;
    if (diff >= 0 && diff <= 5) {
      microPunchScale = interpolate(diff, [0, 5], [1.05, 1.0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
      break;
    }
  }

  // Camera zoom accent tambahan bila dijadwalkan
  const activeZoom = (plan?.camera_zooms || []).find(
    (zm) => currentTime >= zm.start && currentTime <= zm.end,
  );
  let accentZoomScale = 1.0;
  if (activeZoom) {
    const zStartF = Math.round(activeZoom.start * fps);
    const zEndF = Math.round(activeZoom.end * fps);
    const zLocal = frame - zStartF;
    const zLen = Math.max(6, zEndF - zStartF);
    accentZoomScale = interpolate(
      zLocal,
      [0, 5, Math.max(6, zLen - 5), zLen],
      [1.0, 1.03, 1.03, 1.0],
      { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
    );
  }

  // 2. Pattern Interrupt: White-Frame Cutaway (skala 0.85, borderRadius 16px, 36 frames = 1.2s)
  const activeWhiteFrame = whiteCutaways.find((wf) => {
    const sF = Math.round(wf.start * fps);
    const eF = sF + 36;
    return frame >= sF && frame < eF;
  });

  let frameContainerScale = 1.0;
  let frameBorderRadius = 0;
  if (activeWhiteFrame) {
    const wfStartF = Math.round(activeWhiteFrame.start * fps);
    const wfLocal = frame - wfStartF;
    frameContainerScale = interpolate(
      wfLocal,
      [0, 5, 31, 36],
      [1.0, 0.85, 0.85, 1.0],
      { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
    );
    frameBorderRadius = interpolate(wfLocal, [0, 5, 31, 36], [0, 16, 16, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }

  const combinedVideoScale = driftScale * microPunchScale * accentZoomScale;

  // 3. Tone Warm Cinematic Podcast pada A-roll
  const aRollFilter =
    "contrast(1.08) saturate(1.12) brightness(0.98) sepia(0.12)";
  const centerX = getCropCenterX(plan?.crops, absTime, plan?.focus_x);
  const objectPos = `${Math.round(centerX * 100)}% 38%`;

  // 4. Kelompokkan 2–4 kata per layar disusun 2–3 baris bertingkat
  const words = plan?.words || [];
  let activeIdx = words.findIndex(
    (w) => currentTime >= w.a && currentTime <= w.b,
  );
  if (activeIdx === -1 && words.length > 0) {
    for (let i = words.length - 1; i >= 0; i--) {
      if (currentTime >= words[i].b && currentTime - words[i].b <= 0.35) {
        activeIdx = i;
        break;
      }
    }
  }

  const chunkSize = 3; // 2–4 kata per layar
  const chunkStart =
    activeIdx >= 0 ? Math.floor(activeIdx / chunkSize) * chunkSize : -1;
  const visibleWords =
    chunkStart >= 0 ? words.slice(chunkStart, chunkStart + chunkSize) : [];

  // Susun menjadi 2–3 baris bertingkat (maksimal 2 kata di baris pertama bila 3–4 kata)
  const wordLines = [];
  if (visibleWords.length === 1) {
    wordLines.push(visibleWords);
  } else if (visibleWords.length === 2) {
    wordLines.push([visibleWords[0]], [visibleWords[1]]);
  } else if (visibleWords.length === 3) {
    wordLines.push([visibleWords[0], visibleWords[1]], [visibleWords[2]]);
  } else if (visibleWords.length >= 4) {
    wordLines.push(
      [visibleWords[0], visibleWords[1]],
      [visibleWords[2]],
      [visibleWords[3]],
    );
  }

  // 5. Audio Levels: Musik ambient volume 0.05 (fade-in 15f, fade-out 20f)
  const bgmSrc = resolveMedia(plan?.bgm_url || gs.bgm_url || "");
  const whooshSrc = resolveMedia(
    plan?.sfx_whoosh_url || gs.sfx_whoosh_url || "",
  );
  const popSrc = resolveMedia(plan?.sfx_pop_url || gs.sfx_pop_url || "");

  const bgmVolume = interpolate(
    frame,
    [0, 15, Math.max(16, durationInFrames - 20), durationInFrames],
    [0, 0.05, 0.05, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  // Kumpulkan frame munculnya kata beraksen untuk SFX subtle pop (volume 0.12)
  const accentPopFrames = words
    .filter((w) => w.accent)
    .map((w) => Math.max(0, Math.round(w.a * fps)));

  // Kumpulkan frame 2 frames sebelum pergantian B-roll / white-frame cutaway untuk SFX soft whoosh (0.20)
  const transitionTriggerFrames = [
    ...brollCues.map((c) => Math.max(0, Math.round(c.start * fps) - 2)),
    ...whiteCutaways.map((wf) => Math.max(0, Math.round(wf.start * fps) - 2)),
  ];

  return (
    <AbsoluteFill
      style={{
        backgroundColor: activeWhiteFrame ? "#F7F7F5" : "#0B0A09",
        overflow: "hidden",
      }}
    >
      {/* AUDIO LAYER: Musik Ambient (0.05) + SFX Transition Whoosh (0.20) + Accent Pop (0.12) */}
      {bgmSrc && <Audio src={bgmSrc} volume={bgmVolume} loop />}

      {whooshSrc &&
        transitionTriggerFrames.map((trigF, idx) => (
          <Sequence
            key={`sfx_whoosh_${idx}_${trigF}`}
            from={trigF}
            durationInFrames={24}
          >
            <Audio src={whooshSrc} volume={0.2} />
          </Sequence>
        ))}

      {popSrc &&
        accentPopFrames.map((popF, idx) => (
          <Sequence
            key={`sfx_pop_${idx}_${popF}`}
            from={popF}
            durationInFrames={15}
          >
            <Audio src={popSrc} volume={0.12} />
          </Sequence>
        ))}

      {/* BINGKAI KONTEN UTAMA (menyusut ke 0.85 dengan radius 16px saat White-Frame Cutaway) */}
      <AbsoluteFill
        style={{
          transform: `scale(${frameContainerScale})`,
          borderRadius: `${frameBorderRadius}px`,
          overflow: "hidden",
          boxShadow: activeWhiteFrame
            ? "0 24px 60px rgba(0, 0, 0, 0.22)"
            : "none",
        }}
      >
        {/* LAYER 1: A-Roll Pembicara (Volume 1.0, Warm Cinematic Filter, Slow Zoom Drift) */}
        <AbsoluteFill
          style={{
            transform: `scale(${combinedVideoScale})`,
            transformOrigin: "50% 38%",
            overflow: "hidden",
          }}
        >
          {resolvedMainSrc && layoutMode === "blur" && (
            <AbsoluteFill style={{ overflow: "hidden" }}>
              <Video
                src={resolvedMainSrc}
                startFrom={videoStartFrame}
                muted
                style={{
                  position: "absolute",
                  inset: "-12%",
                  width: "124%",
                  height: "124%",
                  objectFit: "cover",
                  filter: "blur(26px) brightness(0.48)",
                }}
              />
              <Video
                src={resolvedMainSrc}
                startFrom={videoStartFrame}
                volume={1.0}
                style={{
                  position: "relative",
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  filter: aRollFilter,
                }}
              />
            </AbsoluteFill>
          )}

          {resolvedMainSrc && layoutMode !== "blur" && (
            <Video
              src={resolvedMainSrc}
              startFrom={videoStartFrame}
              volume={1.0}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: objectPos,
                filter: aRollFilter,
              }}
            />
          )}
        </AbsoluteFill>

        {/* LAYER 2: Sisipan B-Roll dalam 3 Variasi Suasana + Cross-Dissolve 5 Frames */}
        {brollCues.map((cue) => {
          const resolvedBrollSrc = resolveMedia(cue.source_url);
          if (!resolvedBrollSrc) return null;

          const startFrame = Math.round(cue.start * fps);
          const durationFrames = Math.max(
            6,
            Math.round((cue.end - cue.start) * fps),
          );
          const localFrame = frame - startFrame;

          // Cross-dissolve cepat 5 frames saat masuk & keluar B-roll
          const dissolveOpacity = interpolate(
            localFrame,
            [0, 5, Math.max(6, durationFrames - 5), durationFrames],
            [0, 1, 1, 0],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
          );

          const zoomRange =
            cue.motion_dir === "out" ? [1.06, 1.0] : [1.0, 1.06];
          const brollScale = interpolate(
            localFrame,
            [0, durationFrames],
            zoomRange,
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
          );

          const effectType = cue.effect || "dark_cinematic";
          let brollCssFilter = "brightness(0.46) contrast(1.16) saturate(0.82)";
          if (effectType === "halftone_mono") {
            brollCssFilter = "grayscale(1) contrast(1.45) brightness(0.75)";
          } else if (effectType === "warm_duotone") {
            brollCssFilter = "sepia(0.65) hue-rotate(-12deg) saturate(1.8)";
          }

          return (
            <Sequence
              key={cue.id}
              from={startFrame}
              durationInFrames={durationFrames}
            >
              <AbsoluteFill
                style={{
                  opacity: dissolveOpacity,
                  backgroundColor: "#0B0A09",
                  overflow: "hidden",
                }}
              >
                <Video
                  src={resolvedBrollSrc}
                  muted
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    objectPosition: "center center",
                    transform: `scale(${brollScale})`,
                    filter: brollCssFilter,
                  }}
                />

                {/* Variasi 1: Gradasi gelap di bagian bawah untuk dark_cinematic */}
                {effectType === "dark_cinematic" && (
                  <AbsoluteFill
                    style={{
                      pointerEvents: "none",
                      background:
                        "linear-gradient(to top, rgba(0, 0, 0, 0.84) 0%, rgba(0, 0, 0, 0.36) 45%, transparent 78%)",
                    }}
                  />
                )}

                {/* Variasi 2: Lapisan titik halftone SVG (opacity: 0.28) + garis siku putih #FFFFFF dalam Safe Zone */}
                {effectType === "halftone_mono" && (
                  <svg
                    width="100%"
                    height="100%"
                    viewBox="0 0 1080 1920"
                    style={{
                      position: "absolute",
                      inset: 0,
                      pointerEvents: "none",
                    }}
                  >
                    <defs>
                      <pattern
                        id={`halftone_${cue.id}`}
                        width="14"
                        height="14"
                        patternUnits="userSpaceOnUse"
                      >
                        <circle cx="4" cy="4" r="2.2" fill="#FFFFFF" />
                      </pattern>
                    </defs>
                    <rect
                      width="1080"
                      height="1920"
                      fill={`url(#halftone_${cue.id})`}
                      opacity="0.28"
                    />
                    {/* Garis siku putih di sudut Safe Zone (top: 140, bottom: 1500, left: 88, right: 992) */}
                    <path
                      d="M 88 188 L 88 140 L 136 140 M 944 140 L 992 140 L 992 188 M 88 1452 L 88 1500 L 136 1500 M 944 1500 L 992 1500 L 992 1452"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="3.5"
                      strokeLinecap="square"
                    />
                  </svg>
                )}

                {/* Variasi 3: Lapisan tint amber hangat halus untuk warm_duotone */}
                {effectType === "warm_duotone" && (
                  <AbsoluteFill
                    style={{
                      pointerEvents: "none",
                      background:
                        "linear-gradient(180deg, rgba(242, 159, 56, 0.14) 0%, rgba(18, 12, 6, 0.58) 100%)",
                    }}
                  />
                )}
              </AbsoluteFill>
            </Sequence>
          );
        })}

        {/* LAYER 3: Radial Vignette Gelap Tipis di Tepi Layar */}
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            background:
              "radial-gradient(circle at 50% 45%, transparent 50%, rgba(0, 0, 0, 0.42) 100%)",
          }}
        />
      </AbsoluteFill>

      {/* LAYER 4: Editorial Podcast Kinetic Typography
          Safe Zone: top >= 140px, bottom >= 420px, left/right = 88px
          Posisi rata kiri pada center-lower third (left: 88px, top: 56%) */}
      {wordLines.length > 0 && !activeWhiteFrame && (
        <div
          style={{
            position: "absolute",
            left: 88,
            right: 88,
            top: "56%",
            maxHeight: "calc(100% - 56% - 420px)",
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            justifyContent: "flex-start",
            gap: "6px",
            textAlign: "left",
            pointerEvents: "none",
          }}
        >
          {wordLines.map((lineWords, lineIdx) => {
            const lineStartSec = lineWords[0]?.a ?? 0;
            const lineStartFrame = Math.round(lineStartSec * fps);
            const lineElapsedFrames = Math.max(0, frame - lineStartFrame);

            // Animasi kemunculan baris teks berurutan: translateY 16px -> 0px selama 7 frames
            const lineTranslateY = interpolate(
              lineElapsedFrames,
              [0, 7],
              [16, 0],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
            );
            const lineOpacity = interpolate(lineElapsedFrames, [0, 5], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });

            return (
              <div
                key={`line_${chunkStart}_${lineIdx}`}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "baseline",
                  gap: "0px 14px",
                  transform: `translateY(${lineTranslateY}px)`,
                  opacity: lineOpacity,
                }}
              >
                {lineWords.map((w) => {
                  const isHero = w.tier === "hero";
                  const isBoldCaps = w.tier === "bold_caps";
                  const isAccent = Boolean(w.accent);

                  let fontFamily = '"Plus Jakarta Sans", "Inter", sans-serif';
                  let fontSize = 34;
                  let fontWeight = 500;
                  let fontStyle = "normal";
                  let textTransform = "none";
                  let color = "#E2DFD7";

                  if (isHero) {
                    fontFamily =
                      '"Instrument Serif", "Playfair Display", Georgia, serif';
                    fontSize = 72;
                    fontWeight = 400;
                    fontStyle = "italic";
                    color = "#FFFFFF";
                  } else if (isBoldCaps) {
                    fontFamily = '"Plus Jakarta Sans", "Inter", sans-serif';
                    fontSize = 68;
                    fontWeight = 800;
                    textTransform = "uppercase";
                    color = "#FFFFFF";
                  }

                  if (isAccent) {
                    color = "#F29F38";
                  }

                  const textShadow = isAccent
                    ? "0 4px 24px rgba(0, 0, 0, 0.82), 0 0 22px rgba(242, 159, 56, 0.42)"
                    : "0 4px 24px rgba(0, 0, 0, 0.82)";

                  return (
                    <span
                      key={w.i}
                      style={{
                        display: "inline-block",
                        fontFamily,
                        fontSize,
                        fontWeight,
                        fontStyle,
                        lineHeight: 1.08,
                        color,
                        textTransform,
                        textShadow,
                        letterSpacing: isBoldCaps
                          ? "-0.02em"
                          : isHero
                            ? "-0.01em"
                            : "0.01em",
                      }}
                    >
                      {w.text}
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </AbsoluteFill>
  );
};
