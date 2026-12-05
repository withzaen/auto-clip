export default function LogModal({
  t,
  status,
  autoScrollLog,
  setAutoScrollLog,
  logPreRef,
  onClose,
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="card modal-box log-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h3>{t("logModalTitle")}</h3>
          <div className="flex" style={{ flex: "none", gap: 6 }}>
            <button
              type="button"
              className={"pill" + (autoScrollLog ? " on" : "")}
              onClick={() => setAutoScrollLog((v) => !v)}
            >
              {t("autoScrollBtn")}
            </button>
            <button type="button" className="pill" onClick={onClose}>
              {t("close")}
            </button>
          </div>
        </div>

        <div className="proc-meta">
          <span>
            {t("statusLabel")}{" "}
            <b>
              {status.running
                ? t("statusRunningStage", {
                    stage: status.stage || "process",
                  })
                : status.code === 0
                  ? t("statusCompleted")
                  : t("statusFailedCode", { code: status.code ?? 1 })}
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
          {status.log || t("waitingLogOutput")}
        </pre>
      </div>
    </div>
  );
}
