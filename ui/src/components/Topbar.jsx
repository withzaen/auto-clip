export default function Topbar({
  t,
  activeVideoLabel,
  status,
  message,
  onOpenLog,
}) {
  return (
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
                ? t("statusDonePct", {
                    progress: Number(status.progress || 100).toFixed(0),
                  })
                : t("statusFailed")}
          </span>
          <div className="progress-bar proc-bar">
            <div
              className="progress-fill"
              style={{
                width: `${Math.min(100, Math.max(0, Number(status.progress || 0)))}%`,
              }}
            />
          </div>
          <button type="button" className="pill" onClick={onOpenLog}>
            {t("logBtn")}
          </button>
        </div>
      )}

      <span className="msg">{status.running ? "" : message}</span>
    </header>
  );
}
