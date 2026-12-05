import { clampPct } from "../../constants.js";
import { weightName } from "../../i18n.js";
import Icon from "../Icon.jsx";

export default function CaptionTab({
  t,
  st,
  activeClipObj,
  families,
  catalogOnly,
  weights,
  patchStyle,
  onFamily,
  onImportFont,
}) {
  return (
    <>
      <div className="sec">
        <h4>{t("hookBannerTitle")}</h4>
        <label className="check">
          <input
            type="checkbox"
            className="toggle-switch"
            checked={st.hook_enabled !== false}
            onChange={(e) => patchStyle({ hook_enabled: e.target.checked })}
          />{" "}
          {t("showTopHook")}
        </label>
        {st.hook_enabled !== false && (
          <>
            <label className="field">
              {t("hookTextLabel")}
              <input
                type="text"
                value={st.hook_text ?? activeClipObj?.title ?? ""}
                onChange={(e) => patchStyle({ hook_text: e.target.value })}
              />
            </label>
            <div className="row">
              <label className="field">
                {t("hookDurationLabel")}
                <input
                  type="number"
                  min="0.5"
                  max="15"
                  step="0.5"
                  value={st.hook_duration ?? 3.0}
                  onChange={(e) =>
                    patchStyle({
                      hook_duration: Math.max(
                        0.5,
                        Number(e.target.value) || 3.0,
                      ),
                    })
                  }
                />
              </label>
              <label className="field">
                {t("hookFontSizeLabel")}
                <input
                  type="number"
                  min="24"
                  max="120"
                  value={st.hook_font_size ?? 54}
                  onChange={(e) =>
                    patchStyle({
                      hook_font_size: Number(e.target.value) || 54,
                    })
                  }
                />
              </label>
            </div>
            <div className="row">
              <div className="row" style={{ gap: 6 }}>
                <input
                  type="color"
                  className="swatch"
                  title={t("hookTextColorTitle")}
                  value={st.hook_color || "#111111"}
                  onChange={(e) =>
                    patchStyle({
                      hook_color: e.target.value.toUpperCase(),
                    })
                  }
                />
                <small>{t("hookTextShort")}</small>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <input
                  type="color"
                  className="swatch"
                  title={t("hookBoxColorTitle")}
                  value={st.hook_bg_color || "#FACC15"}
                  onChange={(e) =>
                    patchStyle({
                      hook_bg_color: e.target.value.toUpperCase(),
                    })
                  }
                />
                <small>{t("hookBoxShort")}</small>
              </div>
              <input
                type="number"
                min="0"
                max="100"
                title={t("hookBoxOpacityTitle")}
                value={st.hook_bg_opacity ?? 95}
                onChange={(e) =>
                  patchStyle({
                    hook_bg_opacity: clampPct(+e.target.value),
                  })
                }
              />
            </div>
            <div className="row">
              <label className="field">
                {t("hookXLabel")}
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={Math.round((st.hook_pos_x ?? 0.5) * 100)}
                  onChange={(e) =>
                    patchStyle({
                      hook_pos_x: clampPct(+e.target.value) / 100,
                    })
                  }
                />
              </label>
              <label className="field">
                {t("hookYLabel")}
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={Math.round((st.hook_pos_y ?? 0.14) * 100)}
                  onChange={(e) =>
                    patchStyle({
                      hook_pos_y: clampPct(+e.target.value) / 100,
                    })
                  }
                />
              </label>
            </div>
            <label className="check">
              <input
                type="checkbox"
                className="toggle-switch"
                checked={st.hook_uppercase !== false}
                onChange={(e) =>
                  patchStyle({ hook_uppercase: e.target.checked })
                }
              />{" "}
              {t("hookUppercaseLabel")}
            </label>
          </>
        )}
      </div>

      <div className="sec">
        <h4>{t("typography")}</h4>
        <select
          value={st.font_family}
          onChange={(e) => onFamily(e.target.value)}
        >
          <optgroup label={t("installedFonts")}>
            {families.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </optgroup>
          <optgroup label={t("googleFonts")}>
            {catalogOnly.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </optgroup>
        </select>
        <div className="row">
          <select
            value={st.font_weight}
            onChange={(e) => patchStyle({ font_weight: +e.target.value })}
          >
            {weights.map((w) => (
              <option key={w} value={w}>
                {weightName(w)}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="20"
            max="200"
            value={st.font_size}
            title={t("fontSize")}
            onChange={(e) => patchStyle({ font_size: +e.target.value || 78 })}
          />
          <button
            className={"pill sq" + (st.italic ? " on" : "")}
            onClick={() => patchStyle({ italic: !st.italic })}
          >
            I
          </button>
        </div>
        <label className="field">
          {t("letterSpacing")}
          <input
            type="number"
            step="0.5"
            value={st.letter_spacing}
            onChange={(e) => patchStyle({ letter_spacing: +e.target.value })}
          />
        </label>
        <div className="field">
          {t("alignment")}
          <div className="row">
            <div className="seg">
              {["left", "center", "right"].map((a) => (
                <button
                  key={a}
                  className={st.align === a ? " on" : ""}
                  onClick={() => patchStyle({ align: a, auto_position: false })}
                >
                  <Icon name={"align_" + a} />
                </button>
              ))}
            </div>
            <div className="seg">
              {["top", "middle", "bottom"].map((a) => (
                <button
                  key={a}
                  className={st.v_align === a ? "on" : ""}
                  onClick={() =>
                    patchStyle({ v_align: a, auto_position: false })
                  }
                >
                  <Icon name={"v_" + a} />
                </button>
              ))}
            </div>
          </div>
        </div>
        <button className="pill" onClick={onImportFont}>
          {t("importFont")}
        </button>
      </div>

      <div className="sec">
        <h4>{t("fill")}</h4>
        <div className="row">
          <input
            type="color"
            className="swatch"
            value={st.color}
            onChange={(e) =>
              patchStyle({ color: e.target.value.toUpperCase() })
            }
          />
          <code>{st.color}</code>
          <input
            type="number"
            min="0"
            max="100"
            value={st.opacity}
            title={t("opacity")}
            onChange={(e) => patchStyle({ opacity: clampPct(+e.target.value) })}
          />
        </div>
        <div className="row">
          <input
            type="color"
            className="swatch"
            value={st.highlight}
            onChange={(e) =>
              patchStyle({ highlight: e.target.value.toUpperCase() })
            }
          />
          <span>{t("activeWord")}</span>
        </div>
      </div>

      <div className="sec">
        <h4>{t("stroke")}</h4>
        <div className="row">
          <input
            type="color"
            className="swatch"
            value={st.stroke_color}
            onChange={(e) =>
              patchStyle({
                stroke_color: e.target.value.toUpperCase(),
              })
            }
          />
          <input
            type="number"
            min="0"
            max="30"
            step="0.5"
            value={st.stroke_width}
            onChange={(e) =>
              patchStyle({
                stroke_width: Math.max(0, +e.target.value),
              })
            }
          />
        </div>
      </div>

      <div className="sec">
        <h4>{t("position")}</h4>
        <label className="check">
          <input
            type="checkbox"
            className="toggle-switch"
            checked={st.auto_position}
            onChange={(e) => patchStyle({ auto_position: e.target.checked })}
          />{" "}
          {t("autoPosition")}
        </label>
        <div className="row">
          <label className="field">
            X (%)
            <input
              type="number"
              min="0"
              max="100"
              value={Math.round(st.pos_x * 100)}
              onChange={(e) =>
                patchStyle({
                  pos_x: clampPct(+e.target.value) / 100,
                  auto_position: false,
                })
              }
            />
          </label>
          <label className="field">
            Y (%)
            <input
              type="number"
              min="0"
              max="100"
              value={Math.round(st.pos_y * 100)}
              onChange={(e) =>
                patchStyle({
                  pos_y: clampPct(+e.target.value) / 100,
                  auto_position: false,
                })
              }
            />
          </label>
        </div>
      </div>

      <div className="sec">
        <h4>{t("textOptions")}</h4>
        <label className="check">
          <input
            type="checkbox"
            className="toggle-switch"
            checked={st.uppercase}
            onChange={(e) => patchStyle({ uppercase: e.target.checked })}
          />{" "}
          {t("uppercase")}
        </label>
        <label className="field">
          {t("wordsPerLine")}: {st.words_per_line}
          <input
            type="range"
            min="1"
            max="8"
            value={st.words_per_line}
            onChange={(e) => patchStyle({ words_per_line: +e.target.value })}
          />
        </label>
      </div>
    </>
  );
}
