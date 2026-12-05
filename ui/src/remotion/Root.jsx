import { Composition, registerRoot } from "remotion";
import { RetentionClip } from "./RetentionClip";

const DEFAULT_PLAN = {
  fps: 30,
  width: 1080,
  height: 1920,
  total: 15,
  layout: "follow",
  proxy_offset: 0,
  range_start: 0,
  words: [],
  broll_cues: [],
  white_frame_cutaways: [],
  camera_zooms: [],
  global_style: {
    warm_grading: true,
    warm_intensity: 0.12,
    vignette: true,
    vignette_strength: 0.34,
    serif_font: "Instrument Serif",
    sans_font: "Plus Jakarta Sans",
    canvas_bg: "#F7F7F5",
    accent_color: "#F29F38",
  },
  caption_style: {
    font_family: "Plus Jakarta Sans",
    serif_font: "Instrument Serif",
    color: "#FFFFFF",
    connector_color: "#E2DFD7",
    highlight_color: "#F29F38",
    font_size: 34,
    pos_y: 0.56,
    uppercase: false,
  },
};

export const RemotionRoot = () => {
  return (
    <>
      <Composition
        id="RetentionClip"
        component={RetentionClip}
        durationInFrames={450}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          videoSrc: "",
          plan: DEFAULT_PLAN,
        }}
        calculateMetadata={({ props }) => {
          const plan = props?.plan || {};
          const fps = Number(plan.fps) || 30;
          const totalSec = Math.max(1, Number(plan.total) || 15);
          const durationInFrames = Math.max(1, Math.round(totalSec * fps));
          const width = Number(plan.width) || 1080;
          const height = Number(plan.height) || 1920;

          return {
            durationInFrames,
            fps,
            width,
            height,
          };
        }}
      />
    </>
  );
};

registerRoot(RemotionRoot);
