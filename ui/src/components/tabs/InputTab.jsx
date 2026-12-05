import { formatBytes, stripExt } from "../../constants.js";
import Icon from "../Icon.jsx";

export default function InputTab({
  t,
  inputFiles,
  stems,
  rawPreview,
  renameDrafts,
  setRenameDrafts,
  editingInputName,
  setEditingInputName,
  confirmDeleteInputName,
  setConfirmDeleteInputName,
  onPreviewRaw,
  onRenameInput,
  onTriggerProcess,
  onEditClipFromInput,
  onDeleteInput,
}) {
  return (
    <div className="sec">
      <h4>{t("inputFilesTitle")}</h4>
      {inputFiles.length === 0 && <p className="hint">{t("noInputFiles")}</p>}
      {inputFiles.map((item) => {
        const isEditingThis = editingInputName === item.name;
        const isConfirmingDelete = confirmDeleteInputName === item.name;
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
              if (!isEditingThis) onPreviewRaw(item);
            }}
          >
            {isEditingThis ? (
              <div className="row" onClick={(e) => e.stopPropagation()}>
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
                    if (e.key === "Enter") onRenameInput(item);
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
                  onClick={() => onRenameInput(item)}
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
                onClick={() => onTriggerProcess(item.path)}
              >
                <Icon name="play" size={14} />
                <span>{t("processBtn")}</span>
              </button>

              <button
                type="button"
                className="pill icon-btn"
                title={t("previewInCanvas")}
                onClick={() => onPreviewRaw(item)}
              >
                <Icon name="eye" />
              </button>

              {hasProject && (
                <button
                  type="button"
                  className="pill icon-btn"
                  title={t("editClipBtn")}
                  onClick={() => onEditClipFromInput(item)}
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
              <div className="confirm-box" onClick={(e) => e.stopPropagation()}>
                <small>
                  {t("deleteFileBtn")} <b>{item.name}</b>?
                </small>
                <div className="row">
                  <button
                    type="button"
                    className="pill danger"
                    onClick={() => onDeleteInput(item)}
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
  );
}
