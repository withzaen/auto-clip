/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useRef, useState } from "react";
import { API, api, loadFonts } from "./api.js";
import { makeT } from "./i18n.js";
import { anchorToAlign, drawFrame } from "./draw.js";
import {
  DEFAULT,
  DEFAULT_MOMENT_OPTIONS,
  clamp01,
  mergeSettings,
  pickPath,
  stripExt,
  weightsFor,
} from "./constants.js";

import Topbar from "./components/Topbar.jsx";
import NavRail from "./components/NavRail.jsx";
import ClipsSidebar from "./components/ClipsSidebar.jsx";
import VideoStage from "./components/VideoStage.jsx";
import TranscriptPanel from "./components/TranscriptPanel.jsx";

import InputTab from "./components/tabs/InputTab.jsx";
import WorkTab from "./components/tabs/WorkTab.jsx";
import LayoutTab from "./components/tabs/LayoutTab.jsx";
import CaptionTab from "./components/tabs/CaptionTab.jsx";
import ExportTab from "./components/tabs/ExportTab.jsx";

import AddSourceModal from "./components/modals/AddSourceModal.jsx";
import ConflictModal from "./components/modals/ConflictModal.jsx";
import ReprocessModal from "./components/modals/ReprocessModal.jsx";
import ExtractOptionsModal from "./components/modals/ExtractOptionsModal.jsx";
import LogModal from "./components/modals/LogModal.jsx";

const DEFAULT_GLOBAL_STYLE = {
  warm_grading: true,
  warm_intensity: 0.28,
  vignette: true,
  vignette_strength: 0.38,
  serif_font: "Playfair Display",
  sans_font: "Inter",
};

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
  const [directorPlan, setDirectorPlan] = useState(null);
  const [generatingDirector, setGeneratingDirector] = useState(false);
  const [preparingClip, setPreparingClip] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [streamRetry, setStreamRetry] = useState(0);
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
  const playerRef = useRef(null);
  const latest = useRef({});
  const capInfo = useRef(null);
  const drag = useRef(null);
  const requestId = useRef(0);
  const prepareReqId = useRef(0);
  const initialSeekDoneRef = useRef(false);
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

  const proxyOffset = proxy
    ? Math.max(0, rangeStart - Number(proxy.t0 || 0))
    : 0;

  // Sinkronisasi Director Plan untuk Remotion <Player> dan Export Renderer
  useEffect(() => {
    if (!plan) {
      setDirectorPlan(null);
      return;
    }
    const [W, H] = plan.canvas || [1080, 1920];
    const savedDirector = edits[String(number)]?.director_plan;

    setDirectorPlan((prev) => {
      const base =
        prev && prev._clipKey === `${stem}:${number}`
          ? prev
          : savedDirector || {
              fps: 30,
              global_style: { ...DEFAULT_GLOBAL_STYLE },
              lower_thirds: [],
              broll_cues: [],
              camera_zooms: [],
              frame_effects: [],
              words: (plan.words || []).map((w) => {
                const clean = w.text.replace(/[^\w\s-]/g, "").trim();
                const isHero = clean.length >= 6 || /\d/.test(clean);
                return {
                  i: w.i,
                  text: w.text,
                  a: Math.max(0, w.a - rangeStart),
                  b: Math.max(0, w.b - rangeStart),
                  tier: isHero ? "hero" : "connector",
                  accent: /\d/.test(clean),
                };
              }),
            };

      return {
        ...base,
        _clipKey: `${stem}:${number}`,
        fps: 30,
        width: W,
        height: H,
        total: plan.total,
        layout: s.layout,
        focus_x: s.focus_x,
        crops: plan.crops || [],
        proxy_offset: proxyOffset,
        range_start: rangeStart,
        caption_style: st,
        frame_effects: [],
      };
    });
  }, [
    plan,
    edits,
    stem,
    number,
    rangeStart,
    proxyOffset,
    s.layout,
    s.focus_x,
    st,
  ]);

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
  if (Number(momentOpts.min_dur) <= 0) durationErrors.push(t("errMinDur"));
  if (Number(momentOpts.max_dur) < Number(momentOpts.min_dur))
    durationErrors.push(t("errMaxDur"));
  if (Number(momentOpts.stride) <= 0) durationErrors.push(t("errStride"));
  if (!autoClipCount && Number(overrideClipCount) < 1)
    durationErrors.push(t("errOverrideCount"));
  if (rawWeightSum <= 0) durationErrors.push(t("errWeightsSum"));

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
      if (!e.target.closest(".menu-wrap")) setOpenMenuStem(null);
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
      setDirectorPlan(null);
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
    initialSeekDoneRef.current = false;
    setStreamRetry(0);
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

  const baseVideoSrc = rawPreview
    ? API + encodeURI(rawPreview.url)
    : proxy
      ? API + encodeURI(proxy.url)
      : undefined;

  const activeVideoSrc = baseVideoSrc
    ? streamRetry > 0
      ? `${baseVideoSrc}${baseVideoSrc.includes("?") ? "&" : "?"}r=${streamRetry}`
      : baseVideoSrc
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
    initialSeekDoneRef.current = false;
    setVideoReady(false);
    setIsPlaying(false);
  }, [activeVideoSrc]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !activeVideoSrc) return;

    const applyInitialSeek = () => {
      if (initialSeekDoneRef.current) return;
      if (!rawPreview && proxy) {
        const initialSeek =
          s.start !== null && s.start !== undefined
            ? Number(s.start)
            : Number(activeClipObj?.start || proxy.t0 || 0);
        const target = Math.max(0, initialSeek - (proxy.t0 || 0));
        if (Math.abs((v.currentTime || 0) - target) > 0.05) {
          v.currentTime = target;
        }
      }
      initialSeekDoneRef.current = true;
    };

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

    const onLoadedMetadata = () => {
      applyInitialSeek();
      onTimeUpdate();
    };

    const onReady = () => {
      applyInitialSeek();
      setVideoReady(true);
      onTimeUpdate();
    };

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);

    const onError = () => {
      setVideoReady(false);
      setIsPlaying(false);
      if (streamRetry < 2) {
        setTimeout(() => setStreamRetry((r) => r + 1), 600);
      } else {
        setMessage(t("streamLoadError"));
      }
    };

    v.addEventListener("loadedmetadata", onLoadedMetadata);
    v.addEventListener("loadeddata", onReady);
    v.addEventListener("canplay", onReady);
    v.addEventListener("canplaythrough", onReady);
    v.addEventListener("timeupdate", onTimeUpdate);
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("error", onError);

    if (v.readyState >= 1) {
      applyInitialSeek();
      onTimeUpdate();
    }
    if (v.readyState >= 2) {
      setVideoReady(true);
    }

    return () => {
      v.removeEventListener("loadedmetadata", onLoadedMetadata);
      v.removeEventListener("loadeddata", onReady);
      v.removeEventListener("canplay", onReady);
      v.removeEventListener("canplaythrough", onReady);
      v.removeEventListener("timeupdate", onTimeUpdate);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("error", onError);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    rawPreview,
    proxy,
    rangeStart,
    rangeSpan,
    s.start,
    s.end,
    activeClipObj,
    activeVideoSrc,
    streamRetry,
    lang,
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
            if (d.error) setMessage(t("batchExportFailed", { error: d.error }));
            else
              setMessage(
                t("batchExportDone", {
                  count: d.files?.length || 0,
                  dir: config.output_dir,
                }),
              );
          }
        })
        .catch(() => {});
    }, 1500);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batchStatus.running, config.output_dir, lang]);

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
    setDirectorPlan((prev) =>
      prev
        ? {
            ...prev,
            words: (prev.words || []).map((w) =>
              w.i === i ? { ...w, text: value } : w,
            ),
          }
        : prev,
    );
  };
  const toggleCut = (i) =>
    setS((prev) => ({
      ...prev,
      cut: prev.cut.includes(i)
        ? prev.cut.filter((x) => x !== i)
        : [...prev.cut, i],
    }));

  // --- Director Handlers (Global Style, Word Tiers, Fullscreen B-Roll) ---
  const patchGlobalStyle = (o) =>
    setDirectorPlan((prev) =>
      prev
        ? {
            ...prev,
            global_style: {
              ...(prev.global_style || DEFAULT_GLOBAL_STYLE),
              ...o,
            },
          }
        : prev,
    );

  const updateWordTier = (wordIdx, tier, accent) =>
    setDirectorPlan((prev) =>
      prev
        ? {
            ...prev,
            words: (prev.words || []).map((w) =>
              w.i === wordIdx ? { ...w, tier, accent } : w,
            ),
          }
        : prev,
    );

  const addBrollCue = async ({ start, end, keyword }) => {
    const res = await api("/api/broll/resolve", {
      keyword,
      orientation: s.canvas === "16:9" ? "landscape" : "portrait",
    });
    if (!res?.source_url) {
      setMessage(res?.error || `B-Roll tidak ditemukan untuk "${keyword}"`);
      return;
    }
    const newCue = {
      id: `br_${Date.now()}`,
      start: Math.max(0, start - rangeStart),
      end: Math.max(0.5, end - rangeStart),
      keyword,
      source_url: res.source_url,
      layout: "fullscreen",
      effect: "none",
    };
    setDirectorPlan((prev) =>
      prev
        ? { ...prev, broll_cues: [...(prev.broll_cues || []), newCue] }
        : prev,
    );
  };

  const removeBrollCue = (id) =>
    setDirectorPlan((prev) =>
      prev
        ? {
            ...prev,
            broll_cues: (prev.broll_cues || []).filter((c) => c.id !== id),
          }
        : prev,
    );

  const generateDirectorAI = async () => {
    if (!plan || !stem) return;
    setGeneratingDirector(true);
    setMessage("Analyzing motion-graphic cues...");
    try {
      const aiPlan = await api(
        `/api/director/${encodeURIComponent(stem)}/${number}`,
        {
          words: plan.words,
          start: rangeStart,
          end: rangeEnd,
          canvas: s.canvas,
        },
      );
      setDirectorPlan((prev) => ({
        ...prev,
        ...aiPlan,
        _clipKey: `${stem}:${number}`,
        global_style: prev?.global_style || aiPlan.global_style,
        frame_effects: [],
      }));
      setMessage("Motion-graphic applied!");
    } catch (e) {
      setMessage(String(e.message || e));
    } finally {
      setGeneratingDirector(false);
    }
  };

  const seek = (time) => {
    if (!rawPreview && playerRef.current && directorPlan) {
      const frame = Math.max(
        0,
        Math.round((time - rangeStart) * (directorPlan.fps || 30)),
      );
      playerRef.current.seekTo(frame);
      setMediaTime(time);
      return;
    }
    if (!videoRef.current) return;
    if (rawPreview) {
      videoRef.current.currentTime = Math.max(0, time);
    } else if (proxy) {
      videoRef.current.currentTime = Math.max(0, time - (proxy.t0 || 0));
    }
  };

  const onScrub = (e) => {
    const val = Number(e.target.value);
    if (!rawPreview && playerRef.current && directorPlan) {
      const targetAbs = rangeStart + val;
      setMediaTime(targetAbs);
      playerRef.current.seekTo(Math.round(val * (directorPlan.fps || 30)));
      return;
    }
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
    if (!rawPreview && playerRef.current) {
      if (isPlaying) playerRef.current.pause();
      else playerRef.current.play();
      return;
    }
    const v = videoRef.current;
    if (!v || !activeVideoSrc) return;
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
        setMessage(
          t("playbackDelayed", {
            reason: err?.message || t("videoNotReady"),
          }),
        );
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
    setOpenMenuStem(null);
    setConfirmDeleteStem(null);
    setRawPreview(null);
    setStem(targetStem);
    setVersion((x) => x + 1);
    setMessage(`${t("editMode")}: ${targetStem}`);
  };

  const deleteWorkProject = async (targetStem) => {
    setOpenMenuStem(null);
    setConfirmDeleteStem(null);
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
          setDirectorPlan(null);
        }
      }
      setMessage(`${t("projectDeletedOk")} (${targetStem})`);
    } catch (e) {
      setMessage(String(e.message || e));
    }
  };

  const previewRawInCanvas = (item) => {
    setPreparingClip(false);
    setStreamRetry(0);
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

  const nextPayload = { ...s, director_plan: directorPlan };

  const saveSettings = () =>
    api(`/api/save/${encodeURIComponent(stem)}/${number}`, nextPayload)
      .then(() => {
        setEdits((prev) => ({ ...prev, [number]: nextPayload }));
        setMessage(t("saved"));
      })
      .catch((e) => setMessage(String(e)));

  // Export single clip: 100% memakai state directorPlan & activeVideoSrc yang sama dengan Remotion Player
  const exportClip = async (saveAs) => {
    if (!stem || !directorPlan || !activeVideoSrc) return;

    const defaultDir = config.output_dir || "/home/zaen/Videos/Export Clip";
    const defaultFilename = `${stem}_clip${number}.mp4`;
    let outputPath = `${defaultDir}/${defaultFilename}`;

    if (saveAs) {
      const picked = await pickPath(
        "saveVideo",
        t("enterOutputPath"),
        outputPath,
      );
      if (!picked) return;
      outputPath = picked;
    }

    setExportingClip(true);
    setMessage(t("exporting"));
    try {
      // Simpan perubahan edit terakhir agar tidak hilang saat reload proyek
      await api(`/api/save/${encodeURIComponent(stem)}/${number}`, nextPayload);

      if (window.desktop?.renderRetentionClip) {
        const d = await window.desktop.renderRetentionClip({
          inputProps: {
            videoSrc: activeVideoSrc,
            plan: directorPlan,
          },
          outputPath,
        });
        setMessage(t("exportDone") + " " + (d?.file || outputPath));
      } else {
        const slashIdx = Math.max(
          outputPath.lastIndexOf("/"),
          outputPath.lastIndexOf("\\"),
        );
        const outDir =
          slashIdx >= 0 ? outputPath.slice(0, slashIdx) : defaultDir;
        const outFile =
          slashIdx >= 0 ? outputPath.slice(slashIdx + 1) : defaultFilename;

        const d = await api("/api/export-remotion", {
          output_dir: outDir,
          filename: outFile,
          video_url: activeVideoSrc,
          plan: directorPlan,
        });
        setMessage(t("exportDone") + " " + (d?.output_path || outputPath));
      }
    } catch (e) {
      setMessage(String(e.message || e));
    } finally {
      setExportingClip(false);
    }
  };

  const exportAllClips = async () => {
    if (!stem) return;
    try {
      await api(`/api/save/${encodeURIComponent(stem)}/${number}`, nextPayload);
      await api(`/api/export-batch/${encodeURIComponent(stem)}`, {
        default_settings: nextPayload,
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

  const useRemotionStage =
    !rawPreview && Boolean(activeVideoSrc) && Boolean(directorPlan);

  const isStageBusy =
    preparingClip ||
    exportingClip ||
    batchStatus.running ||
    (!useRemotionStage && Boolean(activeVideoSrc) && !videoReady);

  const spinnerLabel = exportingClip
    ? t("spinnerExportingClip")
    : batchStatus.running
      ? t("spinnerBatchExport", {
          current: batchStatus.current,
          total: batchStatus.total,
        })
      : preparingClip
        ? t("spinnerPreparingClip", { number })
        : t("spinnerLoadingStream");

  return (
    <div className="app">
      <main className="content">
        <Topbar
          t={t}
          activeVideoLabel={activeVideoLabel}
          status={status}
          message={message}
          onOpenLog={() => setShowLogModal(true)}
        />

        <div className="grid">
          <ClipsSidebar
            t={t}
            rawPreview={rawPreview}
            clips={clips}
            activeClips={activeClips}
            number={number}
            plan={plan}
            onSelectClip={selectClipForEditor}
            onDeleteClip={deleteProjectClip}
          />

          <VideoStage
            t={t}
            videoRef={videoRef}
            canvasRef={canvasRef}
            playerRef={playerRef}
            activeVideoSrc={activeVideoSrc}
            directorPlan={directorPlan}
            isStageBusy={isStageBusy}
            spinnerLabel={spinnerLabel}
            rawPreview={rawPreview}
            mediaTime={mediaTime}
            setMediaTime={setMediaTime}
            mediaDuration={mediaDuration}
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            sliderMax={sliderMax}
            sliderVal={sliderVal}
            videoReady={videoReady}
            preparingClip={preparingClip}
            isPlaying={isPlaying}
            setIsPlaying={setIsPlaying}
            onScrub={onScrub}
            onTogglePlay={togglePlay}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
          />

          <aside className="card side">
            {tab === "input" && (
              <InputTab
                t={t}
                inputFiles={inputFiles}
                stems={stems}
                rawPreview={rawPreview}
                renameDrafts={renameDrafts}
                setRenameDrafts={setRenameDrafts}
                editingInputName={editingInputName}
                setEditingInputName={setEditingInputName}
                confirmDeleteInputName={confirmDeleteInputName}
                setConfirmDeleteInputName={setConfirmDeleteInputName}
                onPreviewRaw={previewRawInCanvas}
                onRenameInput={renameInputItem}
                onTriggerProcess={triggerProcessVideo}
                onEditClipFromInput={editClipFromInputItem}
                onDeleteInput={deleteInputItem}
              />
            )}

            {tab === "work" && (
              <WorkTab
                t={t}
                stems={stems}
                stem={stem}
                rawPreview={rawPreview}
                openMenuStem={openMenuStem}
                setOpenMenuStem={setOpenMenuStem}
                confirmDeleteStem={confirmDeleteStem}
                setConfirmDeleteStem={setConfirmDeleteStem}
                onSelectProject={selectWorkProject}
                onOpenReprocess={openReprocessFlow}
                onConfirmDeleteProject={deleteWorkProject}
              />
            )}

            {tab === "layout" && (
              <LayoutTab
                t={t}
                s={s}
                st={st}
                patch={patch}
                patchStyle={patchStyle}
                globalStyle={directorPlan?.global_style}
                patchGlobalStyle={patchGlobalStyle}
                onSavePixabayKey={async (k) => {
                  await api("/api/config", {
                    output_dir: config.output_dir || "",
                    pixabay_api_key: k,
                  });
                  if (window.desktop?.savePixabayKey) {
                    try {
                      await window.desktop.savePixabayKey(k);
                    } catch {
                      // Key tetap tersimpan di config.json backend
                    }
                  }
                }}
              />
            )}

            {tab === "caption" && (
              <CaptionTab
                t={t}
                st={st}
                activeClipObj={activeClipObj}
                families={families}
                catalogOnly={catalogOnly}
                weights={weights}
                patchStyle={patchStyle}
                onFamily={onFamily}
                onImportFont={importFont}
              />
            )}

            {tab === "export" && (
              <ExportTab
                t={t}
                config={config}
                exportingClip={exportingClip}
                batchStatus={batchStatus}
                activeClips={activeClips}
                activeClipObj={activeClipObj}
                onChooseFolder={chooseFolder}
                onSaveSettings={saveSettings}
                onExportClip={exportClip}
                onExportAllClips={exportAllClips}
              />
            )}
          </aside>
        </div>

        <TranscriptPanel
          t={t}
          plan={plan}
          directorPlan={directorPlan}
          selected={selected}
          setSelected={setSelected}
          editing={editing}
          setEditing={setEditing}
          selectedWord={selectedWord}
          setText={setText}
          toggleCut={toggleCut}
          patch={patch}
          seek={seek}
          currentTime={Math.max(0, mediaTime - rangeStart)}
          onUpdateWordTier={updateWordTier}
          onAddBrollCue={addBrollCue}
          onRemoveBrollCue={removeBrollCue}
          onGenerateDirector={generateDirectorAI}
          generatingDirector={generatingDirector}
        />
      </main>

      <NavRail
        t={t}
        tab={tab}
        setTab={setTab}
        lang={lang}
        onToggleLang={() => setLang(lang === "en" ? "id" : "en")}
        onOpenAddModal={() => {
          setYtError("");
          setShowAddModal(true);
        }}
      />

      {showAddModal && (
        <AddSourceModal
          t={t}
          ytUrl={ytUrl}
          setYtUrl={setYtUrl}
          ytLoading={ytLoading}
          ytInfo={ytInfo}
          ytHeight={ytHeight}
          setYtHeight={setYtHeight}
          ytError={ytError}
          ytRenameStem={ytRenameStem}
          setYtRenameStem={setYtRenameStem}
          ytStatus={ytStatus}
          onClose={() => setShowAddModal(false)}
          onAddLocalVideo={addLocalVideo}
          onFetchYoutube={fetchYoutube}
          onStartYoutubeDownload={startYoutubeDownload}
          onRenameDownloadedVideo={renameDownloadedVideo}
          onFinishYoutube={() => {
            setShowAddModal(false);
            setTab("input");
            refreshInputs();
          }}
        />
      )}

      {conflictCopy && (
        <ConflictModal
          t={t}
          conflictCopy={conflictCopy}
          setConflictCopy={setConflictCopy}
          onResolveCopy={copyVideoAndOpenOptions}
          onClose={() => setConflictCopy(null)}
        />
      )}

      {reprocessWarningStem && (
        <ReprocessModal
          t={t}
          reprocessWarningStem={reprocessWarningStem}
          onConfirm={confirmReprocessAndOpenOptions}
          onClose={() => setReprocessWarningStem(null)}
        />
      )}

      {optionModal && (
        <ExtractOptionsModal
          t={t}
          optionModal={optionModal}
          momentOpts={momentOpts}
          setMomentOpts={setMomentOpts}
          minClipScore={minClipScore}
          setMinClipScore={setMinClipScore}
          autoClipCount={autoClipCount}
          setAutoClipCount={setAutoClipCount}
          overrideClipCount={overrideClipCount}
          setOverrideClipCount={setOverrideClipCount}
          normalizedWeights={normalizedWeights}
          durationErrors={durationErrors}
          onSubmit={submitProcessWithOptions}
          onClose={() => setOptionModal(null)}
        />
      )}

      {showLogModal && (
        <LogModal
          t={t}
          status={status}
          autoScrollLog={autoScrollLog}
          setAutoScrollLog={setAutoScrollLog}
          logPreRef={logPreRef}
          onClose={() => setShowLogModal(false)}
        />
      )}
    </div>
  );
}
