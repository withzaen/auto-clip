export const TABS = [
  ["work", "archive"],
  ["layout", "layout"],
  ["caption", "text"],
  ["input", "folder"],
  ["export", "export"],
];

export const CANVASES = ["9:16", "4:5", "1:1", "16:9"];
export const LAYOUTS = ["blur", "follow", "split"];

export const PERSONA_OPTIONS = [
  { id: "podcast", labelKey: "persona_podcast" },
  { id: "edukasi", labelKey: "persona_edukasi" },
  { id: "cerita", labelKey: "persona_cerita" },
  { id: "debat", labelKey: "persona_debat" },
  { id: "affiliate", labelKey: "persona_affiliate" },
];

export const DEFAULT_STYLE = {
  font_family: "Liberation Sans",
  font_weight: 700,
  italic: false,
  font_size: 78,
  letter_spacing: 0,
  align: "center",
  v_align: "bottom",
  auto_position: true,
  pos_x: 0.5,
  pos_y: 0.78,
  color: "#FFFFFF",
  opacity: 100,
  highlight: "#FFFF00",
  stroke_color: "#000000",
  stroke_width: 7,
  uppercase: true,
  words_per_line: 4,
  box_width: 0.88,
  hook_enabled: true,
  hook_text: "",
  hook_duration: 3.0,
  hook_font_size: 54,
  hook_pos_x: 0.5,
  hook_pos_y: 0.14,
  hook_color: "#111111",
  hook_bg_color: "#FACC15",
  hook_bg_opacity: 95,
  hook_uppercase: true,
  loudnorm: true,
};

export const DEFAULT = {
  canvas: "9:16",
  layout: "blur",
  texts: {},
  cut: [],
  start: null,
  end: null,
  focus_x: null,
  style: DEFAULT_STYLE,
};

export const DEFAULT_MOMENT_OPTIONS = {
  min_dur: 25,
  max_dur: 60,
  stride: 20,
  top_n: 5,
  persona: "podcast",
  weights: {
    hook: 0.35,
    mandiri: 0.2,
    emosi: 0.2,
    payoff: 0.25,
  },
};

export const MOMENT_PRESETS = [
  {
    id: "default",
    labelKey: "preset_default",
    opts: DEFAULT_MOMENT_OPTIONS,
  },
  {
    id: "short_hook",
    labelKey: "preset_short_hook",
    opts: {
      min_dur: 15,
      max_dur: 35,
      stride: 15,
      top_n: 5,
      persona: "podcast",
      weights: { hook: 0.45, mandiri: 0.2, emosi: 0.15, payoff: 0.2 },
    },
  },
  {
    id: "deep_story",
    labelKey: "preset_deep_story",
    opts: {
      min_dur: 45,
      max_dur: 90,
      stride: 30,
      top_n: 5,
      persona: "cerita",
      weights: { hook: 0.25, mandiri: 0.25, emosi: 0.2, payoff: 0.3 },
    },
  },
];

export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const clampPct = (v) => Math.min(100, Math.max(0, v || 0));

export function mergeSettings(saved) {
  const base = saved || {};
  return {
    ...DEFAULT,
    ...base,
    style: { ...DEFAULT_STYLE, ...(base.style || {}) },
  };
}

export async function pickPath(kind, question, suggestion) {
  if (window.desktop) return window.desktop[kind](suggestion);
  return window.prompt(question, suggestion || "");
}

export function weightsFor(installed, family) {
  const list = [
    ...new Set(
      installed
        .filter((f) => f.family === family && !f.italic)
        .map((f) => f.weight),
    ),
  ];
  list.sort((a, b) => a - b);
  return list.length ? list : [400, 700];
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return null;
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let val = bytes;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}

export function formatDuration(sec) {
  if (!sec || !Number.isFinite(sec)) return "0:00";
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

export function stripExt(filename) {
  if (!filename) return "";
  const idx = filename.lastIndexOf(".");
  return idx > 0 ? filename.slice(0, idx) : filename;
}
