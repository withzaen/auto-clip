import { useState } from "react";
import { CANVASES, LAYOUTS } from "../../constants.js";

export default function LayoutTab({
  t,
  s,
  st,
  patch,
  patchStyle,
  globalStyle,
  patchGlobalStyle,
  onSavePixabayKey,
}) {
  const [pixabayKeyDraft, setPixabayKeyDraft] = useState("");
  const [keyStatusMsg, setKeyStatusMsg] = useState("");

  const gs = globalStyle || {
    warm_grading: true,
    warm_intensity: 0.35,
    vignette: true,
    vignette_strength: 0.45,
    serif_font: "Playfair Display",
    sans_font: "Inter",
  };

  const handleSaveKey = async () => {
    if (!pixabayKeyDraft.trim() || !onSavePixabayKey) return;
    try {
      await onSavePixabayKey(pixabayKeyDraft.trim());
      setPixabayKeyDraft("");
      setKeyStatusMsg(t("saved"));
    } catch (err) {
      setKeyStatusMsg(String(err.message || err));
    }
    setTimeout(() => setKeyStatusMsg(""), 3000);
  };

  return (
    <>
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
                  onChange={(e) => patch({ focus_x: +e.target.value / 100 })}
                />
              </label>
            )}
          </>
        )}
      </div>

      {/* EDITORIAL LOOK (GLOBAL WARM GRADING & VIGNETTE) */}
      <div className="sec">
        <h4>Editorial Look (Global)</h4>

        <label className="check">
          <input
            type="checkbox"
            className="toggle-switch"
            checked={gs.warm_grading !== false}
            onChange={(e) =>
              patchGlobalStyle({ warm_grading: e.target.checked })
            }
          />{" "}
          Warm Color Grading
        </label>
        {gs.warm_grading !== false && (
          <label className="field">
            Warmth Intensity: {Math.round((gs.warm_intensity ?? 0.35) * 100)}%
            <input
              type="range"
              min="0"
              max="100"
              value={Math.round((gs.warm_intensity ?? 0.35) * 100)}
              onChange={(e) =>
                patchGlobalStyle({ warm_intensity: +e.target.value / 100 })
              }
            />
          </label>
        )}

        <label className="check">
          <input
            type="checkbox"
            className="toggle-switch"
            checked={gs.vignette !== false}
            onChange={(e) => patchGlobalStyle({ vignette: e.target.checked })}
          />{" "}
          Cinematic Vignette
        </label>
        {gs.vignette !== false && (
          <label className="field">
            Vignette Strength:{" "}
            {Math.round((gs.vignette_strength ?? 0.45) * 100)}%
            <input
              type="range"
              min="0"
              max="90"
              value={Math.round((gs.vignette_strength ?? 0.45) * 100)}
              onChange={(e) =>
                patchGlobalStyle({ vignette_strength: +e.target.value / 100 })
              }
            />
          </label>
        )}

        <div className="row">
          <label className="field">
            Hero Serif Font
            <select
              value={gs.serif_font || "Playfair Display"}
              onChange={(e) => patchGlobalStyle({ serif_font: e.target.value })}
            >
              <option value="Playfair Display">Playfair Display</option>
              <option value="Instrument Serif">Instrument Serif</option>
              <option value="Lora">Lora</option>
              <option value="Georgia">Georgia</option>
            </select>
          </label>
          <label className="field">
            Connector Sans
            <select
              value={gs.sans_font || "Inter"}
              onChange={(e) => patchGlobalStyle({ sans_font: e.target.value })}
            >
              <option value="Inter">Inter</option>
              <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
              <option value="DM Sans">DM Sans</option>
            </select>
          </label>
        </div>
      </div>

      {/* PIXABAY B-ROLL API KEY & AUDIO */}
      <div className="sec">
        <h4>Pixabay B-Roll API Key</h4>
        <div className="row">
          <input
            type="password"
            placeholder="Paste Pixabay API Key..."
            value={pixabayKeyDraft}
            onChange={(e) => setPixabayKeyDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSaveKey()}
          />
          <button
            type="button"
            className="pill"
            style={{ flex: "none" }}
            disabled={!pixabayKeyDraft.trim()}
            onClick={handleSaveKey}
          >
            {keyStatusMsg || t("save")}
          </button>
        </div>

        <h4>{t("audioTitle")}</h4>
        <label className="check">
          <input
            type="checkbox"
            className="toggle-switch"
            checked={st.loudnorm !== false}
            onChange={(e) => patchStyle({ loudnorm: e.target.checked })}
          />{" "}
          {t("loudnormLabel")}
        </label>
      </div>
    </>
  );
}
