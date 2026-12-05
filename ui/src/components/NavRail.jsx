import { TABS } from "../constants.js";
import Icon from "./Icon.jsx";

export default function NavRail({
  t,
  tab,
  setTab,
  lang,
  onToggleLang,
  onOpenAddModal,
}) {
  return (
    <nav className="rail">
      <button
        className="circle accent btn-plus"
        title={t("addVideo")}
        onClick={onOpenAddModal}
      >
        <Icon name="plus" />
      </button>
      {TABS.map(([id, icon]) => (
        <button
          key={id}
          className={"circle" + (tab === id ? " on" : "")}
          title={t(id)}
          onClick={() => setTab(id)}
        >
          <Icon name={icon} />
        </button>
      ))}
      <div className="grow" />
      <button className="lang" title={t("language")} onClick={onToggleLang}>
        {lang === "en" ? "EN" : "ID"}
      </button>
    </nav>
  );
}
