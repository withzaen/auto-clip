import {
  DEFAULT_MOMENT_OPTIONS,
  MOMENT_PRESETS,
  PERSONA_OPTIONS,
} from "../../constants.js";

export default function ExtractOptionsModal({
  t,
  optionModal,
  momentOpts,
  setMomentOpts,
  minClipScore,
  setMinClipScore,
  autoClipCount,
  setAutoClipCount,
  overrideClipCount,
  setOverrideClipCount,
  normalizedWeights,
  durationErrors,
  onSubmit,
  onClose,
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="card modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>
            {optionModal.reprocess
              ? t("optionModalReprocessTitle")
              : t("optionModalExtractTitle")}
          </h3>
          <button className="pill" onClick={onClose}>
            {t("close")}
          </button>
        </div>

        <div className="sec">
          <h4>{t("personaAndPresetTitle")}</h4>
          <label className="field">
            {t("contentStylePersonaLabel")}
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
                  {t(p.labelKey)}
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
                {t(p.labelKey)}
              </button>
            ))}
          </div>
        </div>

        <div className="row">
          <label className="field">
            {t("minDurLabel")}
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
            {t("maxDurLabel")}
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
            {t("strideLabel")}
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
            {t("minScoreLabel")}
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
          <h4>{t("weightsNormalizedTitle")}</h4>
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
            {t("normalizedPreview", {
              hook: normalizedWeights.hook.toFixed(2),
              mandiri: normalizedWeights.mandiri.toFixed(2),
              emosi: normalizedWeights.emosi.toFixed(2),
              payoff: normalizedWeights.payoff.toFixed(2),
            })}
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
            <label className="label">{t("clipCountLabel")}</label>
            <div className="flex" style={{ flex: "none", gap: 6 }}>
              <button
                type="button"
                className={"pill" + (autoClipCount ? " on" : "")}
                onClick={() => setAutoClipCount(true)}
              >
                {t("autoScoreBtn", {
                  score: Number(minClipScore).toFixed(1),
                })}
              </button>
              <button
                type="button"
                className={"pill" + (!autoClipCount ? " on" : "")}
                onClick={() => setAutoClipCount(false)}
              >
                {t("overrideCountBtn")}
              </button>
            </div>
          </div>

          {autoClipCount ? (
            <p className="hint">
              {t("autoClipDescBefore")} <b>{Number(minClipScore).toFixed(1)}</b>{" "}
              {t("autoClipDescAfter")}
            </p>
          ) : (
            <div className="override-box">
              <label className="sub-label">
                {t("overrideClipLabel", {
                  score: Number(minClipScore).toFixed(1),
                })}
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={overrideClipCount}
                onChange={(e) =>
                  setOverrideClipCount(Math.max(1, Number(e.target.value) || 1))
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
            onClick={onSubmit}
          >
            {t("processBtn")}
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
            {t("resetDefaultBtn")}
          </button>
        </div>
      </div>
    </div>
  );
}
