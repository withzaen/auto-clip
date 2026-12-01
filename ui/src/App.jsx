/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useRef, useState } from "react";
import { API, api, loadFonts } from "./api.js";
import { makeT, weightName } from "./i18n.js";
import { anchorToAlign, drawFrame } from "./draw.js";

const TABS = [
  ["work", "archive"],
  ["layout", "layout"],
  ["caption", "text"],
  ["input", "folder"],
  ["export", "export"],
];
const CANVASES = ["9:16", "4:5", "1:1", "16:9"];
const LAYOUTS = ["blur", "follow", "split"];
const PERSONA_OPTIONS = [
  { id: "podcast", label: "Podcast Umum (2 Orang)" },
  { id: "edukasi", label: "Edukasi & Tips Praktis" },
  { id: "cerita", label: "Storytelling / Cerita Lucu" },
  { id: "debat", label: "Debat / Opini Kontroversial" },
  { id: "affiliate", label: "Review Produk / Affiliate" },
];
const DEFAULT_STYLE = {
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
const DEFAULT = {
  canvas: "9:16",
  layout: "blur",
  texts: {},
  cut: [],
  start: null,
  end: null,
  focus_x: null,
  style: DEFAULT_STYLE,
};
const DEFAULT_MOMENT_OPTIONS = {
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

const MOMENT_PRESETS = [
  {
    id: "default",
    label: "Default (25–60s)",
    opts: DEFAULT_MOMENT_OPTIONS,
  },
  {
    id: "short_hook",
    label: "Short (15–35s)",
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
    label: "Deep (45–90s)",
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
const ICONS = {
  plus: "M12 5v14M5 12h14",
  folder:
    "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z",
  archive: "M21 8v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8M1 3h22v5H1zM10 12h4",
  layout: "M4 5h16v14H4zM12 5v14",
  text: "M5 6h14M12 6v13M9 19h6",
  export: "M12 4v10M8 10l4 4 4-4M5 19h14",
  eye: "M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7zm11-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  play: "M6 4l14 8-14 8V4z",
  film: "M4 6h16v12H4zM8 6v12M16 6v12M4 12h16",
  trash: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6",
  edit: "M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z",
  check: "M20 6L9 17l-5-5",
  close: "M18 6L6 18M6 6l12 12",
  align_left: "M4 6h16M4 10h10M4 14h16M4 18h10",
  align_center: "M4 6h16M7 10h10M4 14h16M7 18h10",
  align_right: "M4 6h16M10 10h10M4 14h16M10 18h10",
  v_top: "M5 4h14M12 20V8M8 12l4-4 4 4",
  v_middle: "M5 12h14M12 4v5M9 6l3 3 3-3M12 20v-5M9 18l3-3 3 3",
  v_bottom: "M5 20h14M12 4v12M8 12l4 4 4-4",
  more_vert:
    "M12 5a1.5 1.5 0 1 0 0 .001A1.5 1.5 0 0 0 12 5zm0 5.5a1.5 1.5 0 1 0 0 .001A1.5 1.5 0 0 0 12 10.5zm0 5.5a1.5 1.5 0 1 0 0 .001A1.5 1.5 0 0 0 12 16z",
};

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const clampPct = (v) => Math.min(100, Math.max(0, v || 0));

function Icon({ name, size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

function mergeSettings(saved) {
  const base = saved || {};
  return {
    ...DEFAULT,
    ...base,
    style: { ...DEFAULT_STYLE, ...(base.style || {}) },
  };
}

async function pickPath(kind, question, suggestion) {
  if (window.desktop) return window.desktop[kind](suggestion);
  return window.prompt(question, suggestion || "");
}

function weightsFor(installed, family) {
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

function formatBytes(bytes) {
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

function formatDuration(sec) {
  if (!sec || !Number.isFinite(sec)) return "0:00";
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

function stripExt(filename) {
  if (!filename) return "";
  const idx = filename.lastIndexOf(".");
  return idx > 0 ? filename.slice(0, idx) : filename;
}

export default function App() {
  const [lang, setLang] = useState(localStorage.getItem("lang") || "en");
  const [stems, setStems] = useState([]);
  const [stem, setStem] = useState("");
  const [version, setVersion] = useState(0);
  const [clips, setClips] = useState([]);
  const [edits, setEdits] = useState({});
  const [number, setNumber] = useState(1);
  const [s, setS] = useState(DEFAULT);
  const [loadId, setLoadId] = useState(0);
  const [plan, setPlan] = useState(null);
  const [proxy, setProxy] = useState(null);
  const [preparingClip, setPreparingClip] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [exportingClip, setExportingClip] = useState(false);
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState("");
  const [tab, setTab] = useState("work");
  const [fonts, setFonts] = useState({ catalog: {}, installed: [] });
  const [config, setConfig] = useState({ output_dir: "" });
  const [status, setStatus] = useState({ running: false, log: "" });
  const [batchStatus, setBatchStatus] = useState({
    running: false,
    current: 0,
    total: 0,
    progress: 0,
    files: [],
    error: "",
  });
  const [processingVideo, setProcessingVideo] = useState("");
  const [confirmDeleteStem, setConfirmDeleteStem] = useState(null);
  const [openMenuStem, setOpenMenuStem] = useState(null);
  const [reprocessWarningStem, setReprocessWarningStem] = useState(null);
  const [conflictCopy, setConflictCopy] = useState(null);
  const [optionModal, setOptionModal] = useState(null);
  const [momentOpts, setMomentOpts] = useState(DEFAULT_MOMENT_OPTIONS);
  const [showLogModal, setShowLogModal] = useState(false);
  const [autoScrollLog, setAutoScrollLog] = useState(true);
  const logPreRef = useRef(null);
  const [autoClipCount, setAutoClipCount] = useState(true);
  const [overrideClipCount, setOverrideClipCount] = useState(6);
  const [minClipScore, setMinClipScore] = useState(7.0);

  const [rawPreview, setRawPreview] = useState(null);
  const [mediaTime, setMediaTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(0);
  const activeVideoLabel = rawPreview ? rawPreview.name : stem;

  const [inputFiles, setInputFiles] = useState([]);
  const [renameDrafts, setRenameDrafts] = useState({});
  const [editingInputName, setEditingInputName] = useState(null);
  const [confirmDeleteInputName, setConfirmDeleteInputName] = useState(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [ytUrl, setYtUrl] = useState("");
  const [ytLoading, setYtLoading] = useState(false);
  const [ytInfo, setYtInfo] = useState(null);
  const [ytHeight, setYtHeight] = useState(1080);
  const [ytError, setYtError] = useState("");
  const [ytRenameStem, setYtRenameStem] = useState("");
  const [ytStatus, setYtStatus] = useState({
    downloading: false,
    progress: 0,
    speed: "",
    eta: "",
    status: "",
    file: "",
    filename: "",
    error: "",
  });

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const latest = useRef({});
  const capInfo = useRef(null);
  const drag = useRef(null);
  const requestId = useRef(0);
  const prepareReqId = useRef(0);
  const t = makeT(lang);
  const st = s.style;

  useEffect(() => {
    latest.current = { plan, proxy, style: st, rawPreview };
  });

  useEffect(() => {
    if (showLogModal && autoScrollLog && logPreRef.current) {
      logPreRef.current.scrollTop = logPreRef.current.scrollHeight;
    }
  }, [status.log, showLogModal, autoScrollLog]);

  const handleSelectWorkProject = (targetStem) => {
    setOpenMenuStem(null);
    setConfirmDeleteStem(null);
    selectWorkProject(targetStem);
  };

  const handleConfirmDeleteWorkProject = async (targetStem) => {
    setOpenMenuStem(null);
    setConfirmDeleteStem(null);
    await deleteWorkProject(targetStem);
  };

  const copyVideoAndOpenOptions = async (
    sourcePath,
    mode = "check",
    newStem = null,
  ) => {
    const res = await api("/api/inputs/copy", {
      source_path: sourcePath,
      mode,
      new_stem: newStem,
    });
    if (res.conflict) {
      setConflictCopy({
        sourcePath,
        existingName: res.existing_name,
        suggestedStem: res.suggested_stem,
        renameInput: res.suggested_stem,
      });
      return;
    }
    setConflictCopy(null);
    refreshInputs();
    setOptionModal({
      videoPath: res.path,
      stem: res.stem,
      reprocess: false,
    });
  };

  const addLocalVideo = async () => {
    const video = await pickPath("pickVideo", t("enterVideoPath"));
    if (!video) return;
    try {
      await copyVideoAndOpenOptions(video, "check");
    } catch (e) {
      setMessage(String(e.message || e));
    }
  };

  const openReprocessFlow = (targetStem) => {
    setOpenMenuStem(null);
    setConfirmDeleteStem(null);
    setReprocessWarningStem(targetStem);
  };

  const confirmReprocessAndOpenOptions = (targetStem) => {
    setReprocessWarningStem(null);
    setOptionModal({
      videoPath: null,
      stem: targetStem,
      reprocess: true,
    });
  };

  const rawWeightSum =
    Number(momentOpts.weights.hook || 0) +
    Number(momentOpts.weights.mandiri || 0) +
    Number(momentOpts.weights.emosi || 0) +
    Number(momentOpts.weights.payoff || 0);

  const normalizedWeights =
    rawWeightSum > 0
      ? {
          hook: Number(momentOpts.weights.hook || 0) / rawWeightSum,
          mandiri: Number(momentOpts.weights.mandiri || 0) / rawWeightSum,
          emosi: Number(momentOpts.weights.emosi || 0) / rawWeightSum,
          payoff: Number(momentOpts.weights.payoff || 0) / rawWeightSum,
        }
      : DEFAULT_MOMENT_OPTIONS.weights;

  const durationErrors = [];
  if (Number(momentOpts.min_dur) <= 0) {
    durationErrors.push("MIN_DUR harus lebih dari 0 detik.");
  }
  if (Number(momentOpts.max_dur) < Number(momentOpts.min_dur)) {
    durationErrors.push("MAX_DUR tidak boleh lebih kecil dari MIN_DUR.");
  }
  if (Number(momentOpts.stride) <= 0) {
    durationErrors.push("STRIDE harus lebih dari 0 detik.");
  }
  if (!autoClipCount && Number(overrideClipCount) < 1) {
    durationErrors.push("Jumlah klip override minimal 1 klip.");
  }
  if (rawWeightSum <= 0) {
    durationErrors.push("Total bobot WEIGHTS harus lebih dari 0.");
  }

  const submitProcessWithOptions = () => {
    if (!optionModal || durationErrors.length > 0) return;
    const effectiveCount = autoClipCount
      ? 0
      : Math.max(1, Number(overrideClipCount) || 1);
    const payload = {
      video: optionModal.videoPath || undefined,
      stem: optionModal.stem || undefined,
      reprocess: Boolean(optionModal.reprocess),
      min_dur: Number(momentOpts.min_dur) || 25,
      max_dur: Number(momentOpts.max_dur) || 60,
      soft_max_dur: 95,
      stride: Number(momentOpts.stride) || 20,
      min_score: Number(minClipScore) || 7.0,
      override_count: effectiveCount,
      top_n: autoClipCount ? 5 : effectiveCount,
      persona: momentOpts.persona || "podcast",
      weights: normalizedWeights,
    };
    const label = optionModal.videoPath || optionModal.stem || "";
    setRawPreview(null);
    setShowAddModal(false);
    setOptionModal(null);
    api("/api/process", payload)
      .then(() => {
        setProcessingVideo(label);
        setStatus({ running: true, progress: 0, stage: "transcribe", log: "" });
      })
      .catch((e) => setMessage(String(e)));
  };

  useEffect(() => {
    if (!openMenuStem) return;
    const onDocMouseDown = (e) => {
      if (!e.target.closest(".menu-wrap")) {
        setOpenMenuStem(null);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setOpenMenuStem(null);
        setConfirmDeleteStem(null);
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenuStem]);

  const refreshInputs = () => {
    api("/api/inputs")
      .then((list) => {
        setInputFiles(list);
        setRenameDrafts((prev) => {
          const next = { ...prev };
          for (const item of list) {
            if (next[item.name] === undefined)
              next[item.name] = item.stem || stripExt(item.name);
          }
          return next;
        });
      })
      .catch(() => {});
  };

  const refreshProjects = (preferredStem) => {
    return api("/api/projects").then((list) => {
      setStems(list);
      if (preferredStem && list.includes(preferredStem)) {
        setStem(preferredStem);
      } else if (!list.includes(stem)) {
        setStem(list[0] || "");
      }
      return list;
    });
  };

  useEffect(() => {
    refreshProjects().catch((e) => setMessage(String(e)));
    api("/api/fonts")
      .then((d) => {
        setFonts(d);
        loadFonts(d.installed);
      })
      .catch(() => {});
    api("/api/config")
      .then(setConfig)
      .catch(() => {});
    refreshInputs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    localStorage.setItem("lang", lang);
  }, [lang]);

  useEffect(() => {
    if (!stem) {
      setClips([]);
      setEdits({});
      setPlan(null);
      setProxy(null);
      setVideoReady(false);
      return;
    }
    api("/api/project/" + encodeURIComponent(stem))
      .then((d) => {
        const list = d.clips || [];
        setClips(list);
        setEdits(d.edits || {});
        const firstActive = list.findIndex((c) => !c?.deleted);
        setNumber(firstActive >= 0 ? firstActive + 1 : 1);
      })
      .catch((e) => setMessage(String(e)));
  }, [stem, version]);

  useEffect(() => {
    if (rawPreview) return;
    if (!stem || !clips.length) return;
    const currentClip = clips[number - 1];
    if (!currentClip || currentClip.deleted) return;

    const reqId = ++prepareReqId.current;
    setProxy(null);
    setPlan(null);
    setSelected(null);
    setVideoReady(false);
    setIsPlaying(false);
    setPreparingClip(true);

    const merged = mergeSettings(edits[String(number)]);
    if (!merged.style.hook_text && currentClip.title) {
      merged.style.hook_text = currentClip.title;
    }
    setS(merged);
    setLoadId((x) => x + 1);
    setMessage(t("preparing"));

    api(`/api/prepare/${encodeURIComponent(stem)}/${number}`, {})
      .then((p) => {
        if (reqId !== prepareReqId.current) return;
        setProxy(p);
        setPreparingClip(false);
        setMessage("");
      })
      .catch((e) => {
        if (reqId !== prepareReqId.current) return;
        setPreparingClip(false);
        setMessage(String(e.message || e));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stem, number, clips, rawPreview]);

  const structural = JSON.stringify([
    s.canvas,
    s.layout,
    s.texts,
    s.cut,
    s.start,
    s.end,
    s.focus_x,
    st.uppercase,
    st.words_per_line,
  ]);
  useEffect(() => {
    if (rawPreview) return;
    if (!stem || !clips.length) return;
    const currentClip = clips[number - 1];
    if (!currentClip || currentClip.deleted) return;

    const timer = setTimeout(() => {
      const id = ++requestId.current;
      setMessage(t("calculating"));
      api(`/api/plan/${encodeURIComponent(stem)}/${number}`, s)
        .then((p) => {
          if (id === requestId.current) {
            setPlan(p);
            setMessage(p.note || "");
          }
        })
        .catch((e) => {
          if (id === requestId.current) setMessage(String(e.message || e));
        });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stem, number, clips, loadId, structural, rawPreview]);

  useEffect(() => {
    let raf;
    const loop = () => {
      const {
        plan: curPlan,
        proxy: curProxy,
        style: curStyle,
        rawPreview: curRaw,
      } = latest.current;
      const v = videoRef.current;
      const c = canvasRef.current;
      if (v && c && v.videoWidth && v.readyState >= 2) {
        if (curRaw) {
          const vw = v.videoWidth;
          const vh = v.videoHeight;
          if (c.width !== vw || c.height !== vh) {
            c.width = vw;
            c.height = vh;
          }
          const ctx = c.getContext("2d");
          ctx.drawImage(v, 0, 0, vw, vh);
          capInfo.current = null;
        } else if (curPlan && curProxy) {
          capInfo.current = drawFrame(v, c, curPlan, curProxy, curStyle);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const activeClipObj = clips[number - 1] || null;
  const rangeStart = rawPreview
    ? 0
    : s.start !== null && s.start !== undefined
      ? Number(s.start)
      : Number(activeClipObj?.start || 0);
  const rangeEnd = rawPreview
    ? mediaDuration
    : s.end !== null && s.end !== undefined
      ? Number(s.end)
      : Number(activeClipObj?.end || (proxy?.t0 || 0) + (plan?.total || 0));
  const rangeSpan = Math.max(0.1, rangeEnd - rangeStart);

  const activeVideoSrc = rawPreview
    ? API + encodeURI(rawPreview.url)
    : proxy
      ? API + encodeURI(proxy.url)
      : undefined;

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (!activeVideoSrc) {
      v.removeAttribute("src");
      v.load();
      setVideoReady(false);
      setIsPlaying(false);
      return;
    }
    setVideoReady(false);
    v.load();
  }, [activeVideoSrc]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onTimeUpdate = () => {
      if (rawPreview) {
        setMediaTime(v.currentTime || 0);
        setMediaDuration(v.duration || 0);
      } else if (proxy) {
        const absTime = (proxy.t0 || 0) + (v.currentTime || 0);
        setMediaTime(absTime);
        setMediaDuration(rangeSpan);
        if (
          s.end !== null &&
          s.end !== undefined &&
          absTime >= Number(s.end) &&
          !v.paused
        ) {
          v.pause();
        }
      }
    };
    const onLoadedData = () => {
      setVideoReady(true);
      if (!rawPreview && proxy) {
        const initialSeek =
          s.start !== null && s.start !== undefined
            ? Number(s.start)
            : Number(activeClipObj?.start || proxy.t0 || 0);
        v.currentTime = Math.max(0, initialSeek - (proxy.t0 || 0));
      }
      onTimeUpdate();
    };
    const onCanPlay = () => setVideoReady(true);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onError = () => {
      setVideoReady(false);
      setIsPlaying(false);
      if (activeVideoSrc) {
        setMessage("Gagal memuat stream video preview. Coba pilih ulang klip.");
      }
    };

    v.addEventListener("timeupdate", onTimeUpdate);
    v.addEventListener("loadeddata", onLoadedData);
    v.addEventListener("canplay", onCanPlay);
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("error", onError);
    return () => {
      v.removeEventListener("timeupdate", onTimeUpdate);
      v.removeEventListener("loadeddata", onLoadedData);
      v.removeEventListener("canplay", onCanPlay);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("error", onError);
    };
  }, [
    rawPreview,
    proxy,
    rangeStart,
    rangeSpan,
    s.start,
    s.end,
    activeClipObj,
    activeVideoSrc,
  ]);

  useEffect(() => {
    if (!status.running) return;
    const timer = setInterval(() => {
      api("/api/status").then((d) => {
        setStatus(d);
        if (!d.running) {
          const base = processingVideo.split(/[/\\]/).pop() || "";
          const newStem = base.includes(".")
            ? base.slice(0, base.lastIndexOf("."))
            : base;
          setRawPreview(null);
          refreshProjects(newStem).then(() => setVersion((x) => x + 1));
          refreshInputs();
        }
      });
    }, 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.running, processingVideo]);

  useEffect(() => {
    if (!batchStatus.running) return;
    const timer = setInterval(() => {
      api("/api/export-status")
        .then((d) => {
          setBatchStatus(d);
          if (!d.running) {
            if (d.error) setMessage(`Batch export gagal: ${d.error}`);
            else
              setMessage(
                `Batch export selesai (${d.files?.length || 0} klip disimpan di ${config.output_dir})`,
              );
          }
        })
        .catch(() => {});
    }, 1500);
    return () => clearInterval(timer);
  }, [batchStatus.running, config.output_dir]);

  useEffect(() => {
    if (!ytStatus.downloading) return;
    const timer = setInterval(() => {
      api("/api/youtube/status")
        .then((d) => {
          setYtStatus(d);
          if (!d.downloading) {
            refreshInputs();
            if (d.status === "done" && d.filename) {
              setYtRenameStem(stripExt(d.filename));
            } else if (d.status === "error") {
              setYtError(d.error || "Download failed");
            }
          }
        })
        .catch(() => {});
    }, 1000);
    return () => clearInterval(timer);
  }, [ytStatus.downloading]);

  const patch = (o) => setS((prev) => ({ ...prev, ...o }));
  const patchStyle = (o) =>
    setS((prev) => ({ ...prev, style: { ...prev.style, ...o } }));
  const setText = (i, value, original) => {
    if (value === original) return;
    setS((prev) => ({ ...prev, texts: { ...prev.texts, [i]: value } }));
  };
  const toggleCut = (i) =>
    setS((prev) => ({
      ...prev,
      cut: prev.cut.includes(i)
        ? prev.cut.filter((x) => x !== i)
        : [...prev.cut, i],
    }));

  const seek = (time) => {
    if (!videoRef.current) return;
    if (rawPreview) {
      videoRef.current.currentTime = Math.max(0, time);
    } else if (proxy) {
      videoRef.current.currentTime = Math.max(0, time - (proxy.t0 || 0));
    }
  };

  const onScrub = (e) => {
    const val = Number(e.target.value);
    if (!videoRef.current) return;
    if (rawPreview) {
      setMediaTime(val);
      videoRef.current.currentTime = val;
    } else if (proxy) {
      const targetAbs = rangeStart + val;
      setMediaTime(targetAbs);
      videoRef.current.currentTime = Math.max(0, targetAbs - (proxy.t0 || 0));
    }
  };

  const togglePlay = async () => {
    const v = videoRef.current;
    if (!v || !activeVideoSrc) return;
    if (v.readyState < 2) {
      v.load();
    }
    if (!rawPreview && proxy) {
      const absNow = (proxy.t0 || 0) + (v.currentTime || 0);
      if (absNow >= rangeEnd - 0.05 || absNow < rangeStart - 0.1) {
        v.currentTime = Math.max(0, rangeStart - (proxy.t0 || 0));
      }
    }
    if (v.paused) {
      try {
        await v.play();
      } catch (err) {
        setMessage(`Playback tertunda: ${err?.message || "video belum siap"}`);
      }
    } else {
      v.pause();
    }
  };

  const selectClipForEditor = (clipIdx) => {
    setRawPreview(null);
    setNumber(clipIdx);
  };

  const selectWorkProject = (targetStem) => {
    setRawPreview(null);
    setStem(targetStem);
    setVersion((x) => x + 1);
    setMessage(`${t("editMode")}: ${targetStem}`);
  };

  const deleteWorkProject = async (targetStem) => {
    try {
      await api("/api/projects/delete", { stem: targetStem });
      const remaining = stems.filter((x) => x !== targetStem);
      setStems(remaining);
      if (stem === targetStem) {
        const nextStem = remaining[0] || "";
        setStem(nextStem);
        if (!nextStem) {
          setClips([]);
          setEdits({});
          setPlan(null);
          setProxy(null);
        }
      }
      setMessage(`${t("projectDeletedOk")} (${targetStem})`);
    } catch (e) {
      setMessage(String(e.message || e));
    }
  };

  const previewRawInCanvas = (item) => {
    setPreparingClip(false);
    setVideoReady(false);
    setRawPreview({
      name: item.name,
      path: item.path,
      url: item.url,
    });
    setMediaTime(0);
    setMediaDuration(0);
    setMessage(`${t("previewMode")}: ${item.name}`);
  };

  const editClipFromInputItem = (item) => {
    const targetStem = item.stem || stripExt(item.name);
    setRawPreview(null);
    if (stems.includes(targetStem)) {
      selectWorkProject(targetStem);
      setTab("work");
    } else {
      setMessage(t("projectNotFound"));
    }
  };

  const triggerProcessVideo = (videoPath) => {
    if (!videoPath) return;
    setRawPreview(null);
    setShowAddModal(false);
    setOptionModal({
      videoPath,
      stem: stripExt(videoPath.split(/[/\\]/).pop() || ""),
      reprocess: false,
    });
  };

  const openAddModal = () => {
    setYtError("");
    setShowAddModal(true);
  };

  const fetchYoutube = async () => {
    if (!ytUrl.trim()) return;
    setYtLoading(true);
    setYtError("");
    setYtInfo(null);
    try {
      const info = await api("/api/youtube/info", { url: ytUrl.trim() });
      setYtInfo(info);
      if (info.resolutions?.length) {
        const pref =
          info.resolutions.find((r) => r.height <= 1080) || info.resolutions[0];
        setYtHeight(pref.height);
      }
    } catch (e) {
      setYtError(String(e.message || e));
    } finally {
      setYtLoading(false);
    }
  };

  const startYoutubeDownload = async () => {
    if (!ytUrl.trim()) return;
    setYtError("");
    try {
      await api("/api/youtube/download", {
        url: ytUrl.trim(),
        height: Number(ytHeight),
      });
      setYtStatus({
        downloading: true,
        progress: 0,
        speed: "",
        eta: "",
        status: "starting",
        file: "",
        filename: "",
        error: "",
      });
    } catch (e) {
      setYtError(String(e.message || e));
    }
  };

  const renameDownloadedVideo = async () => {
    if (!ytStatus.filename || !ytRenameStem.trim()) return;
    setYtError("");
    try {
      const updated = await api("/api/inputs/rename", {
        filename: ytStatus.filename,
        new_stem: ytRenameStem.trim(),
      });
      setYtStatus((prev) => ({
        ...prev,
        filename: updated.name,
        file: updated.path,
      }));
      setYtRenameStem(updated.stem || stripExt(updated.name));
      setMessage(`${t("renamedOk")} ${updated.name}`);
      refreshInputs();
    } catch (e) {
      setYtError(String(e.message || e));
    }
  };

  const renameInputItem = async (item) => {
    const originalStem = item.stem || stripExt(item.name);
    const draft = (renameDrafts[item.name] || "").trim();
    if (!draft || draft === originalStem) {
      setRenameDrafts((prev) => ({ ...prev, [item.name]: originalStem }));
      setEditingInputName(null);
      return;
    }
    try {
      const updated = await api("/api/inputs/rename", {
        filename: item.name,
        new_stem: draft,
      });
      if (rawPreview?.name === item.name) {
        setRawPreview({
          name: updated.name,
          path: updated.path,
          url: updated.url,
        });
      }
      setEditingInputName(null);
      setMessage(`${t("renamedOk")} ${updated.name}`);
      refreshInputs();
    } catch (e) {
      setMessage(String(e.message || e));
    }
  };

  const deleteInputItem = async (item) => {
    try {
      await api("/api/inputs/delete", { filename: item.name });
      setConfirmDeleteInputName(null);
      if (editingInputName === item.name) setEditingInputName(null);
      if (rawPreview?.name === item.name) setRawPreview(null);
      refreshInputs();
    } catch (e) {
      setMessage(String(e.message || e));
    }
  };

  const deleteProjectClip = async (clipNumber) => {
    if (!stem) return;
    try {
      await api(
        `/api/project/${encodeURIComponent(stem)}/clip/${clipNumber}`,
        undefined,
        "DELETE",
      );
      const updatedClips = clips.map((c, idx) =>
        idx + 1 === clipNumber ? { ...c, deleted: true } : c,
      );
      setClips(updatedClips);
      if (number === clipNumber) {
        const nextIdx = updatedClips.findIndex((c) => !c?.deleted);
        setNumber(nextIdx >= 0 ? nextIdx + 1 : 1);
      }
      setMessage(t("clipDeletedOk"));
    } catch (e) {
      setMessage(String(e.message || e));
    }
  };

  const chooseFolder = async () => {
    const dir = await pickPath(
      "pickFolder",
      t("enterFolder"),
      config.output_dir,
    );
    if (dir)
      api("/api/config", { output_dir: dir })
        .then(setConfig)
        .catch((e) => setMessage(String(e)));
  };
  const saveSettings = () =>
    api(`/api/save/${encodeURIComponent(stem)}/${number}`, s)
      .then(() => {
        setEdits((prev) => ({ ...prev, [number]: s }));
        setMessage(t("saved"));
      })
      .catch((e) => setMessage(String(e)));

  const exportClip = async (saveAs) => {
    let outputPath = null;
    if (saveAs) {
      outputPath = await pickPath(
        "saveVideo",
        t("enterOutputPath"),
        `${config.output_dir}/${stem}_clip${number}.mp4`,
      );
      if (!outputPath) return;
    }
    setExportingClip(true);
    setMessage(t("exporting"));
    api(`/api/export/${encodeURIComponent(stem)}/${number}`, {
      settings: s,
      output_path: outputPath,
    })
      .then((d) => setMessage(t("exportDone") + " " + d.file))
      .catch((e) => setMessage(String(e.message || e)))
      .finally(() => setExportingClip(false));
  };

  const exportAllClips = async () => {
    if (!stem) return;
    try {
      await api(`/api/save/${encodeURIComponent(stem)}/${number}`, s);
      await api(`/api/export-batch/${encodeURIComponent(stem)}`, {
        default_settings: s,
      });
      setBatchStatus({
        running: true,
        stem,
        current: 0,
        total: activeClips.length,
        progress: 0,
        files: [],
        error: "",
      });
    } catch (e) {
      setMessage(String(e.message || e));
    }
  };

  const onFamily = async (family) => {
    let installed = fonts.installed;
    if (!installed.some((f) => f.family === family) && fonts.catalog[family]) {
      setMessage(t("downloadingFont") + " " + family + "...");
      try {
        const d = await api("/api/fonts/download", { family });
        installed = d.installed;
        setFonts((f) => ({ ...f, installed }));
        await loadFonts(installed);
        setMessage("");
      } catch (e) {
        setMessage(String(e));
        return;
      }
    }
    const w = weightsFor(installed, family);
    patchStyle({
      font_family: family,
      font_weight: w.includes(st.font_weight)
        ? st.font_weight
        : w.includes(400)
          ? 400
          : w[0],
    });
  };
  const importFont = async () => {
    const path = await pickPath("pickFont", t("enterFontPath"));
    if (!path) return;
    try {
      const d = await api("/api/fonts/import", { path });
      setFonts((f) => ({ ...f, installed: d.installed }));
      await loadFonts(d.installed);
      const w = weightsFor(d.installed, d.family);
      patchStyle({
        font_family: d.family,
        font_weight: w.includes(400) ? 400 : w[0],
      });
    } catch (e) {
      setMessage(String(e));
    }
  };

  const toCanvas = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / r.width) * plan.canvas[0],
      ((e.clientY - r.top) / r.height) * plan.canvas[1],
    ];
  };
  const onDown = (e) => {
    if (rawPreview) return;
    const info = capInfo.current;
    if (!plan || !info) return;
    const [x, y] = toCanvas(e);
    const [W, H] = plan.canvas;

    if (info.hook) {
      const hb = info.hook.bbox;
      if (
        x >= hb.x - 16 &&
        x <= hb.x + hb.w + 16 &&
        y >= hb.y - 16 &&
        y <= hb.y + hb.h + 16
      ) {
        drag.current = {
          target: "hook",
          dx: info.hook.anchor.x - x,
          dy: info.hook.anchor.y - y,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }

    if (info.bbox && info.anchor) {
      const b = info.bbox;
      if (
        x >= b.x - 24 &&
        x <= b.x + b.w + 24 &&
        y >= b.y - 24 &&
        y <= b.y + b.h + 24
      ) {
        drag.current = {
          target: "caption",
          dx: info.anchor.x - x,
          dy: info.anchor.y - y,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        patchStyle({
          ...anchorToAlign(info.anchor.an),
          auto_position: false,
          pos_x: info.anchor.x / W,
          pos_y: info.anchor.y / H,
        });
      }
    }
  };
  const onMove = (e) => {
    if (rawPreview || !drag.current || !plan) return;
    const [x, y] = toCanvas(e);
    const [W, H] = plan.canvas;
    if (drag.current.target === "hook") {
      patchStyle({
        hook_pos_x: clamp01((x + drag.current.dx) / W),
        hook_pos_y: clamp01((y + drag.current.dy) / H),
      });
    } else {
      patchStyle({
        pos_x: clamp01((x + drag.current.dx) / W),
        pos_y: clamp01((y + drag.current.dy) / H),
      });
    }
  };
  const onUp = () => {
    drag.current = null;
  };

  const families = [
    ...new Set([st.font_family, ...fonts.installed.map((f) => f.family)]),
  ];
  const catalogOnly = Object.keys(fonts.catalog).filter(
    (f) => !families.includes(f),
  );
  const weights = weightsFor(fonts.installed, st.font_family);
  const selectedWord =
    plan && selected !== null ? plan.words.find((w) => w.i === selected) : null;
  const activeClips = clips
    .map((c, idx) => ({ clip: c, num: idx + 1 }))
    .filter(({ clip }) => !clip?.deleted);

  const sliderMax = rawPreview ? mediaDuration || 100 : rangeSpan;
  const sliderVal = rawPreview
    ? Math.min(mediaTime, sliderMax)
    : Math.min(Math.max(0, mediaTime - rangeStart), sliderMax);

  const isStageBusy =
    preparingClip ||
    exportingClip ||
    batchStatus.running ||
    (Boolean(activeVideoSrc) && !videoReady);

  const spinnerLabel = exportingClip
    ? "Merender & mengexport klip..."
    : batchStatus.running
      ? `Batch Export (${batchStatus.current}/${batchStatus.total})...`
      : preparingClip
        ? `Menyiapkan preview klip #${number}...`
        : "Memuat stream video...";

  return (
    <div className="app">
      <main className="content">
        <header className="card topbar">
          <span className="title">{t("appName")}</span>
          {activeVideoLabel && (
            <span className="topbar-title" title={activeVideoLabel}>
              {activeVideoLabel}
            </span>
          )}

          {(status.running || status.log) && (
            <div className="proc-inline">
              <span className="proc-label">
                {status.running
                  ? `${t("processing")} (${Number(status.progress || 0).toFixed(0)}%)`
                  : status.code === 0
                    ? `Selesai (${Number(status.progress || 100).toFixed(0)}%)`
                    : "Proses Gagal"}
              </span>
              <div className="progress-bar proc-bar">
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.min(100, Math.max(0, Number(status.progress || 0)))}%`,
                  }}
                />
              </div>
              <button
                type="button"
                className="pill"
                onClick={() => setShowLogModal(true)}
              >
                Log
              </button>
            </div>
          )}

          <span className="msg">{status.running ? "" : message}</span>
        </header>
        <div className="grid">
          <section className="card clips">
            {rawPreview ? (
              <>
                <h4>{t("manageClipsTitle")}</h4>
                {clips.length === 0 && <p className="hint">{t("noClips")}</p>}
                {clips.map((c, idx) => {
                  const clipNum = idx + 1;
                  const isDeleted = Boolean(c?.deleted);
                  return (
                    <div
                      key={clipNum}
                      className={"clip-row" + (isDeleted ? " is-deleted" : "")}
                    >
                      <div className="clip-row-title">
                        <span>
                          #{clipNum} — {c.title || "-"}
                        </span>
                        {isDeleted && <small>DELETED</small>}
                      </div>
                      {!isDeleted && (
                        <div className="row wrap">
                          <button
                            className="pill"
                            onClick={() => selectClipForEditor(clipNum)}
                          >
                            {t("editClipBtn")} #{clipNum}
                          </button>
                          <button
                            className="pill danger"
                            onClick={() => deleteProjectClip(clipNum)}
                          >
                            {t("deleteClipBtn")} #{clipNum}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            ) : (
              <>
                <h4>{t("clips")}</h4>
                {activeClips.length === 0 && (
                  <p className="hint">{t("noClips")}</p>
                )}
                {activeClips.map(({ clip: c, num }) => (
                  <div
                    key={num}
                    className={"clip" + (num === number ? " on" : "")}
                    onClick={() => selectClipForEditor(num)}
                  >
                    <div>
                      #{num} — {c.title}
                    </div>
                    <div className="clip-info">
                      <small>
                        {t("score")} {c.score}
                      </small>
                      <small>
                        {num === number && plan
                          ? "    - " +
                            plan.total.toFixed(1) +
                            " " +
                            t("seconds")
                          : ""}
                      </small>
                    </div>
                  </div>
                ))}
              </>
            )}
          </section>

          <section className="card stage">
            <video
              ref={videoRef}
              src={activeVideoSrc}
              preload="auto"
              playsInline
              style={{ display: "none" }}
            />
            <div className="stage-canvas-wrap">
              <canvas
                ref={canvasRef}
                className="canvas"
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
              />
              {isStageBusy && (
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
                step={0.1}
                value={sliderVal}
                disabled={!videoReady || preparingClip}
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
                disabled={!activeVideoSrc || preparingClip || !videoReady}
                onClick={togglePlay}
              >
                {preparingClip
                  ? "Menyiapkan..."
                  : isPlaying
                    ? "Pause"
                    : t("play")}
              </button>
            </div>
          </section>

          <aside className="card side">
            {tab === "input" && (
              <div className="sec">
                <h4>{t("inputFilesTitle")}</h4>
                {inputFiles.length === 0 && (
                  <p className="hint">{t("noInputFiles")}</p>
                )}
                {inputFiles.map((item) => {
                  const isEditingThis = editingInputName === item.name;
                  const isConfirmingDelete =
                    confirmDeleteInputName === item.name;
                  const originalStem = item.stem || stripExt(item.name);
                  const hasProject = stems.includes(originalStem);

                  return (
                    <div
                      key={item.name}
                      className={
                        "media-item selectable" +
                        (rawPreview?.name === item.name ? " on" : "")
                      }
                      onClick={() => {
                        if (!isEditingThis) previewRawInCanvas(item);
                      }}
                    >
                      {isEditingThis ? (
                        <div
                          className="row"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameDrafts[item.name] ?? originalStem}
                            onChange={(e) =>
                              setRenameDrafts((prev) => ({
                                ...prev,
                                [item.name]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") renameInputItem(item);
                              if (e.key === "Escape") {
                                setRenameDrafts((prev) => ({
                                  ...prev,
                                  [item.name]: originalStem,
                                }));
                                setEditingInputName(null);
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="pill main icon-btn"
                            title={t("renameBtn")}
                            onClick={() => renameInputItem(item)}
                          >
                            <Icon name="check" size={16} />
                          </button>
                          <button
                            type="button"
                            className="pill icon-btn"
                            title={t("close")}
                            onClick={() => {
                              setRenameDrafts((prev) => ({
                                ...prev,
                                [item.name]: originalStem,
                              }));
                              setEditingInputName(null);
                            }}
                          >
                            <Icon name="close" size={16} />
                          </button>
                        </div>
                      ) : (
                        <div className="media-item-head">
                          <div
                            className="row"
                            style={{
                              minWidth: 0,
                              flex: 1,
                              gap: 6,
                              alignItems: "center",
                            }}
                          >
                            <strong
                              title={item.name}
                              style={{
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {item.name}
                            </strong>
                            <button
                              type="button"
                              className="pill icon-btn"
                              style={{
                                flex: "none",
                                width: 26,
                                height: 26,
                                padding: 0,
                              }}
                              title={t("renameBtn")}
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteInputName(null);
                                setRenameDrafts((prev) => ({
                                  ...prev,
                                  [item.name]: originalStem,
                                }));
                                setEditingInputName(item.name);
                              }}
                            >
                              <Icon name="edit" size={14} />
                            </button>
                          </div>
                          <small style={{ flex: "none" }}>
                            {formatBytes(item.size) || ""}
                          </small>
                        </div>
                      )}

                      <div
                        className="row icon-actions"
                        style={{ alignItems: "center" }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="pill main"
                          style={{
                            flex: "none",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "6px 14px",
                          }}
                          title={t("processThisVideo")}
                          onClick={() => triggerProcessVideo(item.path)}
                        >
                          <Icon name="play" size={14} />
                          <span>Proses</span>
                        </button>

                        <button
                          type="button"
                          className="pill icon-btn"
                          title={t("previewInCanvas")}
                          onClick={() => previewRawInCanvas(item)}
                        >
                          <Icon name="eye" />
                        </button>

                        {hasProject && (
                          <button
                            type="button"
                            className="pill icon-btn"
                            title={t("editClipBtn")}
                            onClick={() => editClipFromInputItem(item)}
                          >
                            <Icon name="film" />
                          </button>
                        )}

                        <button
                          type="button"
                          className="pill danger icon-btn"
                          style={{ marginLeft: "auto" }}
                          title={t("deleteFileBtn")}
                          onClick={() => {
                            setEditingInputName(null);
                            setConfirmDeleteInputName(
                              isConfirmingDelete ? null : item.name,
                            );
                          }}
                        >
                          <Icon name="trash" />
                        </button>
                      </div>

                      {isConfirmingDelete && (
                        <div
                          className="confirm-box"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <small>
                            {t("deleteFileBtn")} <b>{item.name}</b>?
                          </small>
                          <div className="row">
                            <button
                              type="button"
                              className="pill danger"
                              onClick={() => deleteInputItem(item)}
                            >
                              {t("deleteFileBtn")}
                            </button>
                            <button
                              type="button"
                              className="pill"
                              onClick={() => setConfirmDeleteInputName(null)}
                            >
                              {t("close")}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {tab === "work" && (
              <div className="sec">
                <h4>{t("workProjectsTitle")}</h4>
                {stems.length === 0 && (
                  <p className="hint">{t("noWorkProjects")}</p>
                )}
                {stems.map((itemStem) => {
                  const isMenuOpen = openMenuStem === itemStem;
                  const isConfirming = confirmDeleteStem === itemStem;
                  return (
                    <div
                      key={itemStem}
                      className={
                        "media-item selectable" +
                        (!rawPreview && stem === itemStem ? " on" : "")
                      }
                      onClick={() => handleSelectWorkProject(itemStem)}
                    >
                      <div className="media-item-head">
                        <strong title={itemStem}>{itemStem}</strong>
                        <div
                          className="menu-wrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            className="pill icon-btn"
                            aria-label="More actions"
                            onClick={() => {
                              setConfirmDeleteStem(null);
                              setOpenMenuStem(isMenuOpen ? null : itemStem);
                            }}
                          >
                            <Icon name="more_vert" />
                          </button>

                          {isMenuOpen && (
                            <div className="action-menu">
                              <button
                                type="button"
                                className="action-menu-item"
                                onClick={() => openReprocessFlow(itemStem)}
                              >
                                Reproses
                              </button>
                              <button
                                type="button"
                                className="action-menu-item danger"
                                onClick={() => {
                                  setOpenMenuStem(null);
                                  setConfirmDeleteStem(itemStem);
                                }}
                              >
                                {t("deleteProjectBtn")}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {isConfirming && (
                        <div
                          className="confirm-box"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <small>
                            {t("deleteProjectBtn")} <b>{itemStem}</b>?
                          </small>
                          <div className="row">
                            <button
                              type="button"
                              className="pill danger"
                              onClick={() =>
                                handleConfirmDeleteWorkProject(itemStem)
                              }
                            >
                              {t("deleteProjectBtn")}
                            </button>
                            <button
                              type="button"
                              className="pill"
                              onClick={() => setConfirmDeleteStem(null)}
                            >
                              {t("close")}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {tab === "layout" && (
              <div className="sec">
                <h4>{t("canvasSize")}</h4>
                <div className="row">
                  {CANVASES.map((c) => (
                    <button
                      key={c}
                      className={"pill" + (s.canvas === c ? " on" : "")}
                      onClick={() => patch({ canvas: c })}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <h4>{t("layoutMode")}</h4>
                <div className="row wrap">
                  {LAYOUTS.map((l) => (
                    <button
                      key={l}
                      className={"pill" + (s.layout === l ? " on" : "")}
                      onClick={() => patch({ layout: l })}
                    >
                      {t("layout_" + l)}
                    </button>
                  ))}
                </div>
                {s.layout === "follow" && (
                  <>
                    <label className="check">
                      <input
                        type="checkbox"
                        className="toggle-switch"
                        checked={s.focus_x !== null}
                        onChange={(e) =>
                          patch({ focus_x: e.target.checked ? 0.5 : null })
                        }
                      />{" "}
                      {t("manualCrop")}
                    </label>
                    {s.focus_x !== null && (
                      <label className="field">
                        {t("cropHint")}: {Math.round(s.focus_x * 100)}%
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={Math.round(s.focus_x * 100)}
                          onChange={(e) =>
                            patch({ focus_x: +e.target.value / 100 })
                          }
                        />
                      </label>
                    )}
                  </>
                )}

                <h4>Audio</h4>
                <label className="check">
                  <input
                    type="checkbox"
                    className="toggle-switch"
                    checked={st.loudnorm !== false}
                    onChange={(e) => patchStyle({ loudnorm: e.target.checked })}
                  />{" "}
                  Normalisasi Suara (-14 LUFS)
                </label>
              </div>
            )}

            {tab === "caption" && (
              <>
                <div className="sec">
                  <h4>Hook Banner (Awal Video)</h4>
                  <label className="check">
                    <input
                      type="checkbox"
                      className="toggle-switch"
                      checked={st.hook_enabled !== false}
                      onChange={(e) =>
                        patchStyle({ hook_enabled: e.target.checked })
                      }
                    />{" "}
                    Tampilkan Judul Hook Atas
                  </label>
                  {st.hook_enabled !== false && (
                    <>
                      <label className="field">
                        Teks Hook
                        <input
                          type="text"
                          value={st.hook_text ?? activeClipObj?.title ?? ""}
                          onChange={(e) =>
                            patchStyle({ hook_text: e.target.value })
                          }
                        />
                      </label>
                      <div className="row">
                        <label className="field">
                          Durasi (detik)
                          <input
                            type="number"
                            min="0.5"
                            max="15"
                            step="0.5"
                            value={st.hook_duration ?? 3.0}
                            onChange={(e) =>
                              patchStyle({
                                hook_duration: Math.max(
                                  0.5,
                                  Number(e.target.value) || 3.0,
                                ),
                              })
                            }
                          />
                        </label>
                        <label className="field">
                          Ukuran Font
                          <input
                            type="number"
                            min="24"
                            max="120"
                            value={st.hook_font_size ?? 54}
                            onChange={(e) =>
                              patchStyle({
                                hook_font_size: Number(e.target.value) || 54,
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="row">
                        <div className="row" style={{ gap: 6 }}>
                          <input
                            type="color"
                            className="swatch"
                            title="Warna Teks Hook"
                            value={st.hook_color || "#111111"}
                            onChange={(e) =>
                              patchStyle({
                                hook_color: e.target.value.toUpperCase(),
                              })
                            }
                          />
                          <small>Teks</small>
                        </div>
                        <div className="row" style={{ gap: 6 }}>
                          <input
                            type="color"
                            className="swatch"
                            title="Warna Kotak Hook"
                            value={st.hook_bg_color || "#FACC15"}
                            onChange={(e) =>
                              patchStyle({
                                hook_bg_color: e.target.value.toUpperCase(),
                              })
                            }
                          />
                          <small>Kotak</small>
                        </div>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          title="Opacity Kotak (%)"
                          value={st.hook_bg_opacity ?? 95}
                          onChange={(e) =>
                            patchStyle({
                              hook_bg_opacity: clampPct(+e.target.value),
                            })
                          }
                        />
                      </div>
                      <div className="row">
                        <label className="field">
                          Hook X (%)
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={Math.round((st.hook_pos_x ?? 0.5) * 100)}
                            onChange={(e) =>
                              patchStyle({
                                hook_pos_x: clampPct(+e.target.value) / 100,
                              })
                            }
                          />
                        </label>
                        <label className="field">
                          Hook Y (%)
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={Math.round((st.hook_pos_y ?? 0.14) * 100)}
                            onChange={(e) =>
                              patchStyle({
                                hook_pos_y: clampPct(+e.target.value) / 100,
                              })
                            }
                          />
                        </label>
                      </div>
                      <label className="check">
                        <input
                          type="checkbox"
                          className="toggle-switch"
                          checked={st.hook_uppercase !== false}
                          onChange={(e) =>
                            patchStyle({ hook_uppercase: e.target.checked })
                          }
                        />{" "}
                        Huruf Kapital (Hook)
                      </label>
                    </>
                  )}
                </div>

                <div className="sec">
                  <h4>{t("typography")}</h4>
                  <select
                    value={st.font_family}
                    onChange={(e) => onFamily(e.target.value)}
                  >
                    <optgroup label={t("installedFonts")}>
                      {families.map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </optgroup>
                    <optgroup label={t("googleFonts")}>
                      {catalogOnly.map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </optgroup>
                  </select>
                  <div className="row">
                    <select
                      value={st.font_weight}
                      onChange={(e) =>
                        patchStyle({ font_weight: +e.target.value })
                      }
                    >
                      {weights.map((w) => (
                        <option key={w} value={w}>
                          {weightName(w)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="20"
                      max="200"
                      value={st.font_size}
                      title={t("fontSize")}
                      onChange={(e) =>
                        patchStyle({ font_size: +e.target.value || 78 })
                      }
                    />
                    <button
                      className={"pill sq" + (st.italic ? " on" : "")}
                      onClick={() => patchStyle({ italic: !st.italic })}
                    >
                      I
                    </button>
                  </div>
                  <label className="field">
                    {t("letterSpacing")}
                    <input
                      type="number"
                      step="0.5"
                      value={st.letter_spacing}
                      onChange={(e) =>
                        patchStyle({ letter_spacing: +e.target.value })
                      }
                    />
                  </label>
                  <div className="field">
                    {t("alignment")}
                    <div className="row">
                      <div className="seg">
                        {["left", "center", "right"].map((a) => (
                          <button
                            key={a}
                            className={st.align === a ? " on" : ""}
                            onClick={() =>
                              patchStyle({ align: a, auto_position: false })
                            }
                          >
                            <Icon name={"align_" + a} />
                          </button>
                        ))}
                      </div>
                      <div className="seg">
                        {["top", "middle", "bottom"].map((a) => (
                          <button
                            key={a}
                            className={st.v_align === a ? "on" : ""}
                            onClick={() =>
                              patchStyle({ v_align: a, auto_position: false })
                            }
                          >
                            <Icon name={"v_" + a} />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <button className="pill" onClick={importFont}>
                    {t("importFont")}
                  </button>
                </div>
                <div className="sec">
                  <h4>{t("fill")}</h4>
                  <div className="row">
                    <input
                      type="color"
                      className="swatch"
                      value={st.color}
                      onChange={(e) =>
                        patchStyle({ color: e.target.value.toUpperCase() })
                      }
                    />
                    <code>{st.color}</code>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={st.opacity}
                      title={t("opacity")}
                      onChange={(e) =>
                        patchStyle({ opacity: clampPct(+e.target.value) })
                      }
                    />
                  </div>
                  <div className="row">
                    <input
                      type="color"
                      className="swatch"
                      value={st.highlight}
                      onChange={(e) =>
                        patchStyle({ highlight: e.target.value.toUpperCase() })
                      }
                    />
                    <span>{t("activeWord")}</span>
                  </div>
                </div>
                <div className="sec">
                  <h4>{t("stroke")}</h4>
                  <div className="row">
                    <input
                      type="color"
                      className="swatch"
                      value={st.stroke_color}
                      onChange={(e) =>
                        patchStyle({
                          stroke_color: e.target.value.toUpperCase(),
                        })
                      }
                    />
                    <input
                      type="number"
                      min="0"
                      max="30"
                      step="0.5"
                      value={st.stroke_width}
                      onChange={(e) =>
                        patchStyle({
                          stroke_width: Math.max(0, +e.target.value),
                        })
                      }
                    />
                  </div>
                </div>
                <div className="sec">
                  <h4>{t("position")}</h4>
                  <label className="check">
                    <input
                      type="checkbox"
                      className="toggle-switch"
                      checked={st.auto_position}
                      onChange={(e) =>
                        patchStyle({ auto_position: e.target.checked })
                      }
                    />{" "}
                    {t("autoPosition")}
                  </label>
                  <div className="row">
                    <label className="field">
                      X (%)
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={Math.round(st.pos_x * 100)}
                        onChange={(e) =>
                          patchStyle({
                            pos_x: clampPct(+e.target.value) / 100,
                            auto_position: false,
                          })
                        }
                      />
                    </label>
                    <label className="field">
                      Y (%)
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={Math.round(st.pos_y * 100)}
                        onChange={(e) =>
                          patchStyle({
                            pos_y: clampPct(+e.target.value) / 100,
                            auto_position: false,
                          })
                        }
                      />
                    </label>
                  </div>
                </div>
                <div className="sec">
                  <h4>{t("textOptions")}</h4>
                  <label className="check">
                    <input
                      type="checkbox"
                      className="toggle-switch"
                      checked={st.uppercase}
                      onChange={(e) =>
                        patchStyle({ uppercase: e.target.checked })
                      }
                    />{" "}
                    {t("uppercase")}
                  </label>
                  <label className="field">
                    {t("wordsPerLine")}: {st.words_per_line}
                    <input
                      type="range"
                      min="1"
                      max="8"
                      value={st.words_per_line}
                      onChange={(e) =>
                        patchStyle({ words_per_line: +e.target.value })
                      }
                    />
                  </label>
                </div>
              </>
            )}

            {tab === "export" && (
              <div className="sec">
                <h4>{t("outputFolder")}</h4>
                <code className="path">{config.output_dir}</code>
                <button className="pill" onClick={chooseFolder}>
                  {t("chooseFolder")}
                </button>
                <button className="pill" onClick={saveSettings}>
                  {t("save")}
                </button>
                <button
                  className="pill"
                  disabled={exportingClip || batchStatus.running}
                  onClick={() => exportClip(false)}
                >
                  {exportingClip ? "Merender MP4..." : t("exportMp4")}
                </button>
                <button
                  className="pill"
                  disabled={exportingClip || batchStatus.running}
                  onClick={() => exportClip(true)}
                >
                  {t("saveAs")}
                </button>

                <h4>Batch Export</h4>
                <button
                  className="pill main"
                  disabled={
                    exportingClip ||
                    batchStatus.running ||
                    activeClips.length === 0
                  }
                  onClick={exportAllClips}
                >
                  {batchStatus.running
                    ? `Merender ${batchStatus.current}/${batchStatus.total} (${Math.round(batchStatus.progress)}%)`
                    : `Export Semua Klip (${activeClips.length})`}
                </button>
                {batchStatus.running && (
                  <div className="progress-bar">
                    <div
                      className="progress-fill"
                      style={{ width: `${batchStatus.progress}%` }}
                    />
                  </div>
                )}

                {activeClipObj?.social_caption && (
                  <div className="sec">
                    <h4>Metadata Siap Posting</h4>
                    <small className="hint">
                      {activeClipObj.social_caption}
                    </small>
                    {activeClipObj.hashtags?.length > 0 && (
                      <code>{activeClipObj.hashtags.join(" ")}</code>
                    )}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>

        <section className="card words">
          <h4>{t("transcript")}</h4>
          {selectedWord && (
            <div className="tools">
              <span>
                {t("selectedWord")}: <b>{selectedWord.text}</b>
              </span>
              <button
                className="pill"
                onClick={() => setEditing(selectedWord.i)}
              >
                {t("editText")}
              </button>
              <button
                className="pill"
                onClick={() => toggleCut(selectedWord.i)}
              >
                {selectedWord.cut ? t("restoreWord") : t("cutWord")}
              </button>
              <button
                className="pill"
                onClick={() => patch({ start: selectedWord.a - 0.05 })}
              >
                {t("startHere")}
              </button>
              <button
                className="pill"
                onClick={() => patch({ end: selectedWord.b + 0.1 })}
              >
                {t("endHere")}
              </button>
              <button
                className="pill"
                onClick={() => patch({ start: null, end: null })}
              >
                {t("resetRange")}
              </button>
            </div>
          )}
          <div className="chips">
            {plan &&
              plan.words.map((w) => (
                <span
                  key={w.i}
                  className={
                    "chip" +
                    (w.cut ? " cut" : "") +
                    (w.in ? "" : " out") +
                    (selected === w.i ? " sel" : "")
                  }
                  onClick={() => {
                    setSelected(w.i);
                    seek(w.a);
                  }}
                  onDoubleClick={() => setEditing(w.i)}
                >
                  {editing === w.i ? (
                    <input
                      autoFocus
                      defaultValue={w.text}
                      size={Math.max(4, w.text.length)}
                      onBlur={(e) => {
                        setText(w.i, e.target.value, w.text);
                        setEditing(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.target.blur();
                      }}
                    />
                  ) : (
                    w.text
                  )}
                </span>
              ))}
          </div>
          <p className="hint">{t("wordHint")}</p>
        </section>
      </main>

      <nav className="rail">
        <button
          className="circle accent btn-plus"
          title={t("addVideo")}
          onClick={openAddModal}
        >
          <Icon name="plus" />
        </button>
        {TABS.map(([id, icon]) => (
          <button
            key={id}
            className={"circle" + (tab === id ? " on" : "")}
            title={t(id)}
            onClick={() => setTab(id)}
          >
            <Icon name={icon} />
          </button>
        ))}
        <div className="grow" />
        <button
          className="lang"
          title={t("language")}
          onClick={() => setLang(lang === "en" ? "id" : "en")}
        >
          {lang === "en" ? "EN" : "ID"}
        </button>
      </nav>

      {showAddModal && (
        <div
          className="modal-backdrop"
          onClick={() => !ytStatus.downloading && setShowAddModal(false)}
        >
          <div className="card modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{t("addSourceTitle")}</h3>
              <button
                className="pill"
                disabled={ytStatus.downloading}
                onClick={() => setShowAddModal(false)}
              >
                {t("close")}
              </button>
            </div>

            <div className="row">
              <button
                className="pill"
                disabled={ytStatus.downloading}
                onClick={addLocalVideo}
              >
                {t("fromLocalFile")}
              </button>
            </div>

            <div className="sec yt-box">
              <h4>{t("fromYoutube")}</h4>
              <div className="row">
                <input
                  type="text"
                  placeholder="https://www.youtube.com/watch?v=..."
                  value={ytUrl}
                  disabled={ytLoading || ytStatus.downloading}
                  onChange={(e) => setYtUrl(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && fetchYoutube()}
                />
                <button
                  className="pill"
                  style={{ flex: "none" }}
                  disabled={!ytUrl.trim() || ytLoading || ytStatus.downloading}
                  onClick={fetchYoutube}
                >
                  {ytLoading ? t("fetchingInfo") : t("fetchInfo")}
                </button>
              </div>

              {ytError && <p className="yt-err">{ytError}</p>}

              {ytInfo && (
                <div className="yt-card">
                  <div className="yt-meta">
                    {ytInfo.thumbnail && (
                      <img src={ytInfo.thumbnail} alt="" className="yt-thumb" />
                    )}
                    <div className="yt-details">
                      <b>{ytInfo.title}</b>
                      <small>
                        {ytInfo.channel} • {t("duration")}:{" "}
                        {formatDuration(ytInfo.duration)}
                      </small>
                    </div>
                  </div>

                  <label className="field">
                    {t("resolution")}
                    <select
                      value={ytHeight}
                      disabled={ytStatus.downloading}
                      onChange={(e) => setYtHeight(Number(e.target.value))}
                    >
                      {ytInfo.resolutions.map((r) => (
                        <option key={r.height} value={r.height}>
                          {r.label} —{" "}
                          {formatBytes(r.filesize) || t("unknownSize")}
                        </option>
                      ))}
                    </select>
                  </label>

                  <button
                    className="pill main"
                    disabled={ytStatus.downloading}
                    onClick={startYoutubeDownload}
                  >
                    {ytStatus.downloading
                      ? ytStatus.status === "merging"
                        ? t("mergingYt")
                        : `${t("downloadingYt")} ${ytStatus.progress}% ${ytStatus.speed ? `(${ytStatus.speed})` : ""}`
                      : t("downloadBtn")}
                  </button>

                  {ytStatus.downloading && (
                    <div className="progress-bar">
                      <div
                        className="progress-fill"
                        style={{ width: `${ytStatus.progress}%` }}
                      />
                    </div>
                  )}
                </div>
              )}

              {ytStatus.status === "done" && ytStatus.filename && (
                <div className="yt-done">
                  <p className="yt-ok">
                    {t("downloadComplete")} <code>{ytStatus.filename}</code>
                  </p>
                  <div className="row">
                    <input
                      type="text"
                      placeholder={t("renamePlaceholder")}
                      value={ytRenameStem}
                      onChange={(e) => setYtRenameStem(e.target.value)}
                    />
                    <button
                      className="pill"
                      style={{ flex: "none" }}
                      onClick={renameDownloadedVideo}
                    >
                      {t("renameBtn")}
                    </button>
                  </div>
                  <div className="row wrap">
                    <button
                      className="pill main"
                      onClick={() => {
                        setShowAddModal(false);
                        setTab("input");
                        refreshInputs();
                      }}
                    >
                      Selesai
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {conflictCopy && (
        <div className="modal-backdrop" onClick={() => setConflictCopy(null)}>
          <div className="card modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>File Sudah Ada di Folder Input</h3>
              <button className="pill" onClick={() => setConflictCopy(null)}>
                {t("close")}
              </button>
            </div>
            <p className="hint">
              File <b>{conflictCopy.existingName}</b> sudah ada di folder{" "}
              <code>input/</code>. Timpa file tersebut atau simpan dengan nama
              baru?
            </p>
            <div className="row">
              <input
                type="text"
                value={conflictCopy.renameInput}
                onChange={(e) =>
                  setConflictCopy((prev) => ({
                    ...prev,
                    renameInput: e.target.value,
                  }))
                }
              />
              <button
                className="pill"
                style={{ flex: "none" }}
                onClick={() =>
                  copyVideoAndOpenOptions(
                    conflictCopy.sourcePath,
                    "rename",
                    conflictCopy.renameInput,
                  )
                }
              >
                Simpan Nama Baru
              </button>
            </div>
            <div className="row">
              <button
                className="pill danger"
                onClick={() =>
                  copyVideoAndOpenOptions(conflictCopy.sourcePath, "overwrite")
                }
              >
                Timpa File
              </button>
              <button className="pill" onClick={() => setConflictCopy(null)}>
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {reprocessWarningStem && (
        <div
          className="modal-backdrop"
          onClick={() => setReprocessWarningStem(null)}
        >
          <div className="card modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Peringatan Reproses Proyek</h3>
              <button
                className="pill"
                onClick={() => setReprocessWarningStem(null)}
              >
                {t("close")}
              </button>
            </div>
            <p className="hint">
              Reproses proyek <b>{reprocessWarningStem}</b> akan melakukan
              transkripsi ulang dan menimpa hasil klip serta edit sebelumnya.
              Lanjutkan ke pengaturan opsi?
            </p>
            <div className="row">
              <button
                className="pill main"
                onClick={() =>
                  confirmReprocessAndOpenOptions(reprocessWarningStem)
                }
              >
                Ya, Lanjutkan
              </button>
              <button
                className="pill"
                onClick={() => setReprocessWarningStem(null)}
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {optionModal && (
        <div className="modal-backdrop" onClick={() => setOptionModal(null)}>
          <div className="card modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>
                {optionModal.reprocess
                  ? "Opsi Reproses Video"
                  : "Opsi Ekstraksi Klip"}
              </h3>
              <button className="pill" onClick={() => setOptionModal(null)}>
                {t("close")}
              </button>
            </div>

            <div className="sec">
              <h4>Persona &amp; Preset</h4>
              <label className="field">
                Gaya Konten (Persona AI)
                <select
                  value={momentOpts.persona || "podcast"}
                  onChange={(e) =>
                    setMomentOpts((prev) => ({
                      ...prev,
                      persona: e.target.value,
                    }))
                  }
                >
                  {PERSONA_OPTIONS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="row wrap">
                {MOMENT_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="pill"
                    onClick={() => setMomentOpts(p.opts)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="row">
              <label className="field">
                MIN_DUR (detik)
                <input
                  type="number"
                  min="1"
                  value={momentOpts.min_dur}
                  onChange={(e) =>
                    setMomentOpts((prev) => ({
                      ...prev,
                      min_dur: Number(e.target.value),
                    }))
                  }
                />
              </label>
              <label className="field">
                MAX_DUR (detik)
                <input
                  type="number"
                  min="1"
                  value={momentOpts.max_dur}
                  onChange={(e) =>
                    setMomentOpts((prev) => ({
                      ...prev,
                      max_dur: Number(e.target.value),
                    }))
                  }
                />
              </label>
            </div>

            <div className="row">
              <label className="field">
                STRIDE (detik)
                <input
                  type="number"
                  min="1"
                  value={momentOpts.stride}
                  onChange={(e) =>
                    setMomentOpts((prev) => ({
                      ...prev,
                      stride: Number(e.target.value),
                    }))
                  }
                />
              </label>
              <label className="field">
                Skor Minimal (1–10)
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  max="10"
                  value={minClipScore}
                  onChange={(e) => {
                    const val = Math.min(
                      10,
                      Math.max(1, Number(e.target.value) || 7.0),
                    );
                    setMinClipScore(val);
                  }}
                />
              </label>
            </div>

            <div className="sec">
              <h4>WEIGHTS (Otomatis Dinormalisasi)</h4>
              <div className="row">
                {["hook", "mandiri", "emosi", "payoff"].map((k) => (
                  <label key={k} className="field">
                    {k}
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      value={momentOpts.weights[k]}
                      onChange={(e) =>
                        setMomentOpts((prev) => ({
                          ...prev,
                          weights: {
                            ...prev.weights,
                            [k]: Number(e.target.value),
                          },
                        }))
                      }
                    />
                  </label>
                ))}
              </div>
              <small className="hint">
                Normalisasi: hook {normalizedWeights.hook.toFixed(2)} • mandiri{" "}
                {normalizedWeights.mandiri.toFixed(2)} • emosi{" "}
                {normalizedWeights.emosi.toFixed(2)} • payoff{" "}
                {normalizedWeights.payoff.toFixed(2)}
              </small>
            </div>

            <div className="field-group">
              <div
                className="row"
                style={{
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <label className="label">Jumlah Klip</label>
                <div className="flex" style={{ flex: "none", gap: 6 }}>
                  <button
                    type="button"
                    className={"pill" + (autoClipCount ? " on" : "")}
                    onClick={() => setAutoClipCount(true)}
                  >
                    Auto (Skor ≥ {Number(minClipScore).toFixed(1)})
                  </button>
                  <button
                    type="button"
                    className={"pill" + (!autoClipCount ? " on" : "")}
                    onClick={() => setAutoClipCount(false)}
                  >
                    Override Jumlah
                  </button>
                </div>
              </div>

              {autoClipCount ? (
                <p className="hint">
                  Menampilkan semua momen layak tanpa tumpang tindih dengan skor
                  minimal <b>{Number(minClipScore).toFixed(1)}</b> (durasi ideal
                  25–60 dtk, fleksibel hingga 95 dtk jika konteks &amp; hook
                  kuat).
                </p>
              ) : (
                <div className="override-box">
                  <label className="sub-label">
                    Jumlah Klip Pasti (ambil terbaik jika yang ≥{" "}
                    {Number(minClipScore).toFixed(1)} kurang dari target):
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={overrideClipCount}
                    onChange={(e) =>
                      setOverrideClipCount(
                        Math.max(1, Number(e.target.value) || 1),
                      )
                    }
                  />
                </div>
              )}
            </div>

            {durationErrors.length > 0 && (
              <div className="sec">
                {durationErrors.map((err) => (
                  <p key={err} className="yt-err">
                    {err}
                  </p>
                ))}
              </div>
            )}

            <div className="row">
              <button
                type="button"
                className="pill main"
                disabled={durationErrors.length > 0}
                onClick={submitProcessWithOptions}
              >
                Proses
              </button>
              <button
                type="button"
                className="pill"
                onClick={() => {
                  setMomentOpts(DEFAULT_MOMENT_OPTIONS);
                  setAutoClipCount(true);
                  setOverrideClipCount(6);
                  setMinClipScore(7.0);
                }}
              >
                Reset Default
              </button>
            </div>
          </div>
        </div>
      )}

      {showLogModal && (
        <div className="modal-backdrop" onClick={() => setShowLogModal(false)}>
          <div
            className="card modal-box log-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-head">
              <h3>Monitoring Log Proses</h3>
              <div className="flex" style={{ flex: "none", gap: 6 }}>
                <button
                  type="button"
                  className={"pill" + (autoScrollLog ? " on" : "")}
                  onClick={() => setAutoScrollLog((v) => !v)}
                >
                  Auto scroll
                </button>
                <button
                  type="button"
                  className="pill"
                  onClick={() => setShowLogModal(false)}
                >
                  {t("close")}
                </button>
              </div>
            </div>

            <div className="proc-meta">
              <span>
                Status:{" "}
                <b>
                  {status.running
                    ? `Running (${status.stage || "process"})`
                    : status.code === 0
                      ? "Completed"
                      : `Failed (code ${status.code ?? 1})`}
                </b>
              </span>
              <span>{Number(status.progress || 0).toFixed(1)}%</span>
            </div>

            <div className="progress-bar">
              <div
                className="progress-fill"
                style={{
                  width: `${Math.min(100, Math.max(0, Number(status.progress || 0)))}%`,
                }}
              />
            </div>

            <pre ref={logPreRef} className="log-modal-pre">
              {status.log || "Menunggu output log..."}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
