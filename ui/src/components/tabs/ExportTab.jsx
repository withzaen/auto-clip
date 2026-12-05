export default function ExportTab({
  t,
  config,
  exportingClip,
  batchStatus,
  activeClips,
  activeClipObj,
  onChooseFolder,
  onSaveSettings,
  onExportClip,
  onExportAllClips,
}) {
  return (
    <div className="sec">
      <h4>{t("outputFolder")}</h4>
      <code className="path">{config.output_dir}</code>
      <button className="pill" onClick={onChooseFolder}>
        {t("chooseFolder")}
      </button>
      <button className="pill" onClick={onSaveSettings}>
        {t("save")}
      </button>
      <button
        className="pill"
        disabled={exportingClip || batchStatus.running}
        onClick={() => onExportClip(false)}
      >
        {exportingClip ? t("renderingMp4") : t("exportMp4")}
      </button>
      <button
        className="pill"
        disabled={exportingClip || batchStatus.running}
        onClick={() => onExportClip(true)}
      >
        {t("saveAs")}
      </button>

      <h4>{t("batchExportTitle")}</h4>
      <button
        className="pill main"
        disabled={
          exportingClip || batchStatus.running || activeClips.length === 0
        }
        onClick={onExportAllClips}
      >
        {batchStatus.running
          ? t("batchRenderingProgress", {
              current: batchStatus.current,
              total: batchStatus.total,
              progress: Math.round(batchStatus.progress),
            })
          : t("exportAllClipsBtn", { count: activeClips.length })}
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
          <h4>{t("postReadyMetadata")}</h4>
          <small className="hint">{activeClipObj.social_caption}</small>
          {activeClipObj.hashtags?.length > 0 && (
            <code>{activeClipObj.hashtags.join(" ")}</code>
          )}
        </div>
      )}
    </div>
  );
}
