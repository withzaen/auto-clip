export default function ConflictModal({
  t,
  conflictCopy,
  setConflictCopy,
  onResolveCopy,
  onClose,
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="card modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t("conflictModalTitle")}</h3>
          <button className="pill" onClick={onClose}>
            {t("close")}
          </button>
        </div>
        <p className="hint">
          {t("conflictModalDescBefore")} <b>{conflictCopy.existingName}</b>{" "}
          {t("conflictModalDescMiddle")} <code>input/</code>
          {t("conflictModalDescAfter")}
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
              onResolveCopy(
                conflictCopy.sourcePath,
                "rename",
                conflictCopy.renameInput,
              )
            }
          >
            {t("saveNewNameBtn")}
          </button>
        </div>
        <div className="row">
          <button
            className="pill danger"
            onClick={() => onResolveCopy(conflictCopy.sourcePath, "overwrite")}
          >
            {t("overwriteFileBtn")}
          </button>
          <button className="pill" onClick={onClose}>
            {t("cancelBtn")}
          </button>
        </div>
      </div>
    </div>
  );
}
