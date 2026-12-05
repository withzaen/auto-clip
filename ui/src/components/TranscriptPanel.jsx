import { useEffect, useRef, useState } from "react";

export default function TranscriptPanel({
  t,
  plan,
  directorPlan,
  selected,
  setSelected,
  editing,
  setEditing,
  selectedWord,
  setText,
  toggleCut,
  patch,
  seek,
  currentTime = 0,
  onUpdateWordTier,
  onAddBrollCue,
  onRemoveBrollCue,
  onGenerateDirector,
  generatingDirector,
}) {
  const [showBrollForm, setShowBrollForm] = useState(false);
  const [editingCueId, setEditingCueId] = useState(null);
  const [brollKeyword, setBrollKeyword] = useState("");
  const [brollLayout, setBrollLayout] = useState("fullscreen");
  const [brollEffect, setBrollEffect] = useState("dark_cinematic");
  const [brollDuration, setBrollDuration] = useState(2.6);
  const [resolvingBroll, setResolvingBroll] = useState(false);
  const [onlyInRange, setOnlyInRange] = useState(true);

  const activeChipRef = useRef(null);

  const dirWords = directorPlan?.words || [];
  const rangeStart = Number(directorPlan?.range_start || 0);

  const selectedDirWord =
    selected !== null ? dirWords.find((w) => w.i === selected) : null;

  const selectedRelTime = selectedWord
    ? (selectedDirWord?.a ?? Math.max(0, selectedWord.a - rangeStart))
    : 0;

  const activeBrollAtWord = selectedWord
    ? (directorPlan?.broll_cues || []).find(
        (c) =>
          selectedRelTime >= c.start - 0.1 && selectedRelTime <= c.end + 0.1,
      )
    : null;

  useEffect(() => {
    if (activeChipRef.current) {
      activeChipRef.current.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
    }
  }, [currentTime]);

  const buildContextKeyword = (wordObj) => {
    if (!wordObj) return "";
    const allWords = plan?.words || [];
    const idx = allWords.findIndex((item) => item.i === wordObj.i);
    if (idx === -1) {
      return wordObj.text.replace(/[.,!?"]/g, "").trim();
    }
    const slice = allWords
      .slice(Math.max(0, idx - 1), Math.min(allWords.length, idx + 2))
      .map((item) => item.text.replace(/[.,!?"]/g, "").trim())
      .filter(Boolean);
    return slice.join(" ");
  };

  const handleOpenCreateBroll = () => {
    if (!selectedWord) return;
    setEditingCueId(null);
    setBrollKeyword(buildContextKeyword(selectedWord));
    setBrollEffect("dark_cinematic");
    setBrollDuration(2.6);
    setShowBrollForm((v) => !v);
  };

  const handleOpenEditBroll = (cue) => {
    if (!cue) return;
    setEditingCueId(cue.id);
    setBrollKeyword(cue.keyword || "");
    const dur = Math.max(1.0, Number((cue.end - cue.start).toFixed(1)) || 2.6);
    setBrollDuration(dur);
    setBrollLayout(cue.layout || "fullscreen");
    setBrollEffect(cue.effect || "dark_cinematic");
    setShowBrollForm((v) => (editingCueId === cue.id ? !v : true));
  };

  const handleSaveBroll = async () => {
    if (!brollKeyword.trim() || !onAddBrollCue) return;
    setResolvingBroll(true);
    try {
      const targetStart =
        editingCueId && activeBrollAtWord
          ? rangeStart + Number(activeBrollAtWord.start)
          : Number(selectedWord?.a || 0);
      const dur = Math.max(1.0, Number(brollDuration) || 2.6);

      if (editingCueId && onRemoveBrollCue) {
        await onRemoveBrollCue(editingCueId);
      }

      await onAddBrollCue({
        start: targetStart,
        end: targetStart + dur,
        keyword: brollKeyword.trim(),
        layout: brollLayout,
        effect: brollEffect,
      });

      setShowBrollForm(false);
      setEditingCueId(null);
      setBrollKeyword("");
    } finally {
      setResolvingBroll(false);
    }
  };

  const displayedWords = (plan?.words || []).filter((w) =>
    onlyInRange ? Boolean(w.in) : true,
  );

  return (
    <section className="card words transcript-card">
      <div className="transcript-topbar">
        <div className="transcript-topbar-left">
          <h4>{t("transcript")}</h4>

          <div
            className="segmented-mini"
            role="group"
            aria-label="Filter words"
          >
            <button
              type="button"
              className={onlyInRange ? "seg-btn active" : "seg-btn"}
              onClick={() => setOnlyInRange(true)}
            >
              In-Clip
            </button>
            <button
              type="button"
              className={!onlyInRange ? "seg-btn active" : "seg-btn"}
              onClick={() => setOnlyInRange(false)}
            >
              All
            </button>
          </div>

          {selectedWord ? (
            <div className="inline-word-actions">
              <span className="selected-badge" title={selectedWord.text}>
                “{selectedWord.text}”
              </span>

              <button
                className="pill sm"
                onClick={() => setEditing(selectedWord.i)}
              >
                Edit
              </button>
              <button
                className="pill sm"
                onClick={() => toggleCut(selectedWord.i)}
              >
                {selectedWord.cut ? "Restore" : "Cut"}
              </button>
              <button
                className="pill sm"
                onClick={() => patch({ start: selectedWord.a - 0.05 })}
              >
                Start
              </button>
              <button
                className="pill sm"
                onClick={() => patch({ end: selectedWord.b + 0.1 })}
              >
                End
              </button>
              <button
                className="pill sm"
                onClick={() => patch({ start: null, end: null })}
              >
                Reset
              </button>

              <span className="v-divider" />

              {onUpdateWordTier && (
                <>
                  <button
                    type="button"
                    className={
                      "pill sm" +
                      ((selectedDirWord?.tier || "connector") === "connector"
                        ? " on"
                        : "")
                    }
                    onClick={() =>
                      onUpdateWordTier(selectedWord.i, "connector", false)
                    }
                  >
                    Connector
                  </button>
                  <button
                    type="button"
                    className={
                      "pill sm" +
                      (selectedDirWord?.tier === "hero" &&
                      !selectedDirWord?.accent
                        ? " on"
                        : "")
                    }
                    onClick={() =>
                      onUpdateWordTier(selectedWord.i, "hero", false)
                    }
                  >
                    Serif
                  </button>
                  <button
                    type="button"
                    className={
                      "pill sm" +
                      (selectedDirWord?.tier === "bold_caps" &&
                      !selectedDirWord?.accent
                        ? " on"
                        : "")
                    }
                    onClick={() =>
                      onUpdateWordTier(selectedWord.i, "bold_caps", false)
                    }
                  >
                    Bold Caps
                  </button>
                  <button
                    type="button"
                    className={
                      "pill sm" + (selectedDirWord?.accent ? " on" : "")
                    }
                    onClick={() =>
                      onUpdateWordTier(
                        selectedWord.i,
                        selectedDirWord?.tier === "connector"
                          ? "hero"
                          : selectedDirWord?.tier || "hero",
                        !selectedDirWord?.accent,
                      )
                    }
                  >
                    Accent
                  </button>
                  <span className="v-divider" />
                </>
              )}

              {activeBrollAtWord ? (
                <>
                  <button
                    type="button"
                    className={
                      "pill sm broll-pill-truncate" +
                      (showBrollForm && editingCueId === activeBrollAtWord.id
                        ? " on"
                        : "")
                    }
                    title={`Ganti keyword B-Roll: ${activeBrollAtWord.keyword}`}
                    onClick={() => handleOpenEditBroll(activeBrollAtWord)}
                  >
                    ✎ B-Roll: {activeBrollAtWord.keyword}
                  </button>
                  <button
                    type="button"
                    className="pill sm"
                    title={`Hapus B-Roll: ${activeBrollAtWord.keyword}`}
                    onClick={() => {
                      setShowBrollForm(false);
                      setEditingCueId(null);
                      onRemoveBrollCue(activeBrollAtWord.id);
                    }}
                  >
                    Hapus
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={"pill sm" + (showBrollForm ? " on" : "")}
                  onClick={handleOpenCreateBroll}
                >
                  + B-Roll
                </button>
              )}

              <button
                type="button"
                className="pill sm"
                title="Tutup toolbar kata"
                onClick={() => {
                  setSelected(null);
                  setShowBrollForm(false);
                  setEditingCueId(null);
                }}
              >
                ✕
              </button>
            </div>
          ) : (
            <div className="transcript-legend" aria-hidden="true">
              <span>
                <i className="dot dot-hero" /> Hero
              </span>
              <span>
                <i className="dot dot-broll" /> B-Roll
              </span>
            </div>
          )}
        </div>

        {onGenerateDirector && (
          <button
            type="button"
            className="pill main sm"
            style={{ flex: "none" }}
            disabled={generatingDirector || !plan}
            onClick={onGenerateDirector}
          >
            {generatingDirector ? "AI Analyzing..." : "Auto Motion-Graphic AI"}
          </button>
        )}
      </div>

      {selectedWord && showBrollForm && (
        <div className="broll-inline-form">
          <input
            type="text"
            placeholder="Keyword B-roll (mis. running workout, blood flow)"
            value={brollKeyword}
            onChange={(e) => setBrollKeyword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSaveBroll()}
          />
          <select
            value={brollLayout}
            onChange={(e) => setBrollLayout(e.target.value)}
          >
            <option value="fullscreen">Fullscreen</option>
          </select>
          <select
            value={brollEffect}
            onChange={(e) => setBrollEffect(e.target.value)}
          >
            <option value="dark_cinematic">Dark Cinematic</option>
            <option value="halftone_mono">Halftone Mono</option>
            <option value="warm_duotone">Warm Duotone</option>
          </select>
          <input
            type="number"
            min="1"
            max="10"
            step="0.5"
            style={{ width: 64 }}
            title="Durasi (detik)"
            value={brollDuration}
            onChange={(e) => setBrollDuration(e.target.value)}
          />
          <button
            type="button"
            className="pill main sm"
            style={{ flex: "none" }}
            disabled={resolvingBroll || !brollKeyword.trim()}
            onClick={handleSaveBroll}
          >
            {resolvingBroll
              ? "Searching..."
              : editingCueId
                ? "Re-Resolve"
                : "Apply"}
          </button>
        </div>
      )}

      <div className="chips transcript-chips-area">
        {displayedWords.map((w) => {
          const dWord = dirWords.find((dw) => dw.i === w.i);
          const relA = dWord?.a ?? Math.max(0, w.a - rangeStart);
          const relB = dWord?.b ?? Math.max(0, w.b - rangeStart);
          const isSpeakingNow =
            w.in && currentTime >= relA && currentTime <= relB;

          const hasBroll = (directorPlan?.broll_cues || []).some(
            (c) => relA >= c.start - 0.05 && relA <= c.end,
          );

          const isHero = dWord?.tier === "hero";
          const isBoldCaps = dWord?.tier === "bold_caps";
          const isAccent = Boolean(dWord?.accent);

          return (
            <span
              key={w.i}
              ref={isSpeakingNow ? activeChipRef : null}
              className={
                "chip" +
                (w.cut ? " cut" : "") +
                (w.in ? "" : " out") +
                (selected === w.i ? " sel" : "") +
                (isSpeakingNow ? " speaking" : "")
              }
              style={{
                fontStyle: isHero ? "italic" : "normal",
                fontWeight: isHero || isBoldCaps ? 700 : 400,
                textTransform: isBoldCaps ? "uppercase" : "none",
                color: isAccent ? "#F29F38" : undefined,
                borderBottom: hasBroll ? "2px solid #38BDF8" : undefined,
              }}
              onClick={() => {
                if (selected !== w.i) {
                  setShowBrollForm(false);
                  setEditingCueId(null);
                }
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
          );
        })}
      </div>
    </section>
  );
}
