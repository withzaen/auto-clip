import Icon from "../Icon.jsx";

export default function WorkTab({
  t,
  stems,
  stem,
  rawPreview,
  openMenuStem,
  setOpenMenuStem,
  confirmDeleteStem,
  setConfirmDeleteStem,
  onSelectProject,
  onOpenReprocess,
  onConfirmDeleteProject,
}) {
  return (
    <div className="sec">
      <h4>{t("workProjectsTitle")}</h4>
      {stems.length === 0 && <p className="hint">{t("noWorkProjects")}</p>}
      {stems.map((itemStem) => {
        const isMenuOpen = openMenuStem === itemStem;
        const isConfirming = confirmDeleteStem === itemStem;
        return (
          <div
            key={itemStem}
            className={
              "media-item selectable" +
              (!rawPreview && stem === itemStem ? " on" : "")
            }
            onClick={() => onSelectProject(itemStem)}
          >
            <div className="media-item-head">
              <strong title={itemStem}>{itemStem}</strong>
              <div className="menu-wrap" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="pill icon-btn"
                  aria-label={t("moreActions")}
                  onClick={() => {
                    setConfirmDeleteStem(null);
                    setOpenMenuStem(isMenuOpen ? null : itemStem);
                  }}
                >
                  <Icon name="more_vert" />
                </button>

                {isMenuOpen && (
                  <div className="action-menu">
                    <button
                      type="button"
                      className="action-menu-item"
                      onClick={() => onOpenReprocess(itemStem)}
                    >
                      {t("reprocessBtn")}
                    </button>
                    <button
                      type="button"
                      className="action-menu-item danger"
                      onClick={() => {
                        setOpenMenuStem(null);
                        setConfirmDeleteStem(itemStem);
                      }}
                    >
                      {t("deleteProjectBtn")}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {isConfirming && (
              <div className="confirm-box" onClick={(e) => e.stopPropagation()}>
                <small>
                  {t("deleteProjectBtn")} <b>{itemStem}</b>?
                </small>
                <div className="row">
                  <button
                    type="button"
                    className="pill danger"
                    onClick={() => onConfirmDeleteProject(itemStem)}
                  >
                    {t("deleteProjectBtn")}
                  </button>
                  <button
                    type="button"
                    className="pill"
                    onClick={() => setConfirmDeleteStem(null)}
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
