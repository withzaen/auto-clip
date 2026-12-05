export default function ClipsSidebar({
  t,
  rawPreview,
  clips,
  activeClips,
  number,
  plan,
  onSelectClip,
  onDeleteClip,
}) {
  return (
    <section className="card clips">
      {rawPreview ? (
        <>
          <h4>{t("manageClipsTitle")}</h4>
          {clips.length === 0 && <p className="hint">{t("noClips")}</p>}
          {clips.map((c, idx) => {
            const clipNum = idx + 1;
            const isDeleted = Boolean(c?.deleted);
            return (
              <div
                key={clipNum}
                className={"clip-row" + (isDeleted ? " is-deleted" : "")}
              >
                <div className="clip-row-title">
                  <span>
                    #{clipNum} — {c.title || "-"}
                  </span>
                  {isDeleted && <small>{t("deletedBadge")}</small>}
                </div>
                {!isDeleted && (
                  <div className="row wrap">
                    <button
                      className="pill"
                      onClick={() => onSelectClip(clipNum)}
                    >
                      {t("editClipBtn")} #{clipNum}
                    </button>
                    <button
                      className="pill danger"
                      onClick={() => onDeleteClip(clipNum)}
                    >
                      {t("deleteClipBtn")} #{clipNum}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </>
      ) : (
        <>
          <h4>{t("clips")}</h4>
          {activeClips.length === 0 && <p className="hint">{t("noClips")}</p>}
          {activeClips.map(({ clip: c, num }) => (
            <div
              key={num}
              className={"clip" + (num === number ? " on" : "")}
              onClick={() => onSelectClip(num)}
            >
              <div>
                #{num} — {c.title}
              </div>
              <div className="clip-info">
                <small>
                  {t("score")} {c.score}
                </small>
                <small>
                  {num === number && plan
                    ? "    - " + plan.total.toFixed(1) + " " + t("seconds")
                    : ""}
                </small>
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
