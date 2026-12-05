import { useEffect } from "react";
import { Player } from "@remotion/player";
import { RetentionClip } from "../remotion/RetentionClip.jsx";
import { formatDuration } from "../constants.js";

export default function VideoStage({
  t,
  videoRef,
  canvasRef,
  playerRef,
  activeVideoSrc,
  directorPlan,
  isStageBusy,
  spinnerLabel,
  rawPreview,
  mediaTime,
  setMediaTime,
  mediaDuration,
  rangeStart,
  rangeEnd,
  sliderMax,
  sliderVal,
  videoReady,
  preparingClip,
  isPlaying,
  setIsPlaying,
  onScrub,
  onTogglePlay,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}) {
  const fps = directorPlan?.fps || 30;
  const compWidth = directorPlan?.width || 1080;
  const compHeight = directorPlan?.height || 1920;
  const durationInFrames = Math.max(
    1,
    Math.ceil(Math.max(0.5, sliderMax || 1) * fps),
  );

  const useRemotionPlayer =
    !rawPreview && Boolean(activeVideoSrc) && Boolean(directorPlan);

  // Pasang listener ke Remotion Player setiap kali Player siap dirender
  useEffect(() => {
    const player = playerRef?.current;
    if (!useRemotionPlayer || !player) return;

    const syncFrame = (frameVal) => {
      const f =
        typeof frameVal === "number"
          ? frameVal
          : (player.getCurrentFrame?.() ?? 0);
      setMediaTime(rangeStart + f / fps);
    };

    const onFrameUpdate = (e) => syncFrame(e?.detail?.frame);
    const onTimeUpdate = (e) => syncFrame(e?.detail?.frame);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => setIsPlaying(false);

    player.addEventListener("frameupdate", onFrameUpdate);
    player.addEventListener("timeupdate", onTimeUpdate);
    player.addEventListener("play", onPlay);
    player.addEventListener("pause", onPause);
    player.addEventListener("ended", onEnded);

    // Polling ringan saat playing untuk menjamin scrubber selalu update
    const poll = setInterval(() => {
      if (player.isPlaying?.()) {
        syncFrame();
      }
    }, 80);

    return () => {
      clearInterval(poll);
      player.removeEventListener("frameupdate", onFrameUpdate);
      player.removeEventListener("timeupdate", onTimeUpdate);
      player.removeEventListener("play", onPlay);
      player.removeEventListener("pause", onPause);
      player.removeEventListener("ended", onEnded);
    };
  }, [
    useRemotionPlayer,
    playerRef,
    fps,
    rangeStart,
    setMediaTime,
    setIsPlaying,
  ]);

  return (
    <section className="card stage">
      <video
        ref={videoRef}
        src={rawPreview ? activeVideoSrc : undefined}
        preload="auto"
        playsInline
        style={{
          position: "absolute",
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: "none",
        }}
      />

      <div className="stage-canvas-wrap">
        {useRemotionPlayer ? (
          <Player
            ref={playerRef}
            component={RetentionClip}
            inputProps={{
              videoSrc: activeVideoSrc,
              plan: directorPlan,
            }}
            durationInFrames={durationInFrames}
            compositionWidth={compWidth}
            compositionHeight={compHeight}
            fps={fps}
            controls={false}
            loop
            clickToPlay
            style={{
              width: "100%",
              height: "100%",
              maxHeight: "100%",
              aspectRatio: `${compWidth} / ${compHeight}`,
              borderRadius: 12,
              overflow: "hidden",
            }}
          />
        ) : (
          <canvas
            ref={canvasRef}
            className="canvas"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          />
        )}

        {isStageBusy && !useRemotionPlayer && (
          <div
            className="stage-spinner-overlay"
            role="status"
            aria-live="polite"
          >
            <div className="spinner-ring" />
            <span>{spinnerLabel}</span>
          </div>
        )}
      </div>

      <div className="stage-progress">
        <span>
          {rawPreview
            ? formatDuration(mediaTime)
            : formatDuration(
                Math.max(rangeStart, Math.min(mediaTime, rangeEnd)),
              )}
        </span>
        <input
          type="range"
          min={0}
          max={sliderMax > 0 ? sliderMax : 100}
          step={0.05}
          value={sliderVal}
          disabled={(!videoReady && !useRemotionPlayer) || preparingClip}
          onChange={onScrub}
        />
        <span>
          {rawPreview
            ? formatDuration(mediaDuration)
            : formatDuration(rangeEnd)}
        </span>
      </div>

      <div className="controls">
        <button
          className="pill main"
          disabled={
            !activeVideoSrc ||
            preparingClip ||
            (!videoReady && !useRemotionPlayer)
          }
          onClick={onTogglePlay}
        >
          {preparingClip
            ? t("preparingShort")
            : isPlaying
              ? t("pause")
              : t("play")}
        </button>
      </div>
    </section>
  );
}
