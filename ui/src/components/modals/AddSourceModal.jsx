import { formatBytes, formatDuration } from "../../constants.js";

export default function AddSourceModal({
  t,
  ytUrl,
  setYtUrl,
  ytLoading,
  ytInfo,
  ytHeight,
  setYtHeight,
  ytError,
  ytRenameStem,
  setYtRenameStem,
  ytStatus,
  onClose,
  onAddLocalVideo,
  onFetchYoutube,
  onStartYoutubeDownload,
  onRenameDownloadedVideo,
  onFinishYoutube,
}) {
  return (
    <div
      className="modal-backdrop"
      onClick={() => !ytStatus.downloading && onClose()}
    >
      <div className="card modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t("addSourceTitle")}</h3>
          <button
            className="pill"
            disabled={ytStatus.downloading}
            onClick={onClose}
          >
            {t("close")}
          </button>
        </div>

        <div className="row">
          <button
            className="pill"
            disabled={ytStatus.downloading}
            onClick={onAddLocalVideo}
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
              onKeyDown={(e) => e.key === "Enter" && onFetchYoutube()}
            />
            <button
              className="pill"
              style={{ flex: "none" }}
              disabled={!ytUrl.trim() || ytLoading || ytStatus.downloading}
              onClick={onFetchYoutube}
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
                      {r.label} — {formatBytes(r.filesize) || t("unknownSize")}
                    </option>
                  ))}
                </select>
              </label>

              <button
                className="pill main"
                disabled={ytStatus.downloading}
                onClick={onStartYoutubeDownload}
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
                  onClick={onRenameDownloadedVideo}
                >
                  {t("renameBtn")}
                </button>
              </div>
              <div className="row wrap">
                <button className="pill main" onClick={onFinishYoutube}>
                  {t("doneBtn")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
