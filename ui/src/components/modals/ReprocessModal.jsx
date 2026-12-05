export default function ReprocessModal({
  t,
  reprocessWarningStem,
  onConfirm,
  onClose,
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="card modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{t("reprocessModalTitle")}</h3>
          <button className="pill" onClick={onClose}>
            {t("close")}
          </button>
        </div>
        <p className="hint">
          {t("reprocessModalDescBefore")} <b>{reprocessWarningStem}</b>{" "}
          {t("reprocessModalDescAfter")}
        </p>
        <div className="row">
          <button
            className="pill main"
            onClick={() => onConfirm(reprocessWarningStem)}
          >
            {t("yesContinueBtn")}
          </button>
          <button className="pill" onClick={onClose}>
            {t("cancelBtn")}
          </button>
        </div>
      </div>
    </div>
  );
}
