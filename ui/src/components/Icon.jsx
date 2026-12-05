const ICONS = {
  plus: "M12 5v14M5 12h14",
  folder:
    "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z",
  archive: "M21 8v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8M1 3h22v5H1zM10 12h4",
  layout: "M4 5h16v14H4zM12 5v14",
  text: "M5 6h14M12 6v13M9 19h6",
  export: "M12 4v10M8 10l4 4 4-4M5 19h14",
  eye: "M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7zm11-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  play: "M6 4l14 8-14 8V4z",
  film: "M4 6h16v12H4zM8 6v12M16 6v12M4 12h16",
  trash: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6",
  edit: "M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z",
  check: "M20 6L9 17l-5-5",
  close: "M18 6L6 18M6 6l12 12",
  align_left: "M4 6h16M4 10h10M4 14h16M4 18h10",
  align_center: "M4 6h16M7 10h10M4 14h16M7 18h10",
  align_right: "M4 6h16M10 10h10M4 14h16M10 18h10",
  v_top: "M5 4h14M12 20V8M8 12l4-4 4 4",
  v_middle: "M5 12h14M12 4v5M9 6l3 3 3-3M12 20v-5M9 18l3-3 3 3",
  v_bottom: "M5 20h14M12 4v12M8 12l4 4 4-4",
  more_vert:
    "M12 5a1.5 1.5 0 1 0 0 .001A1.5 1.5 0 0 0 12 5zm0 5.5a1.5 1.5 0 1 0 0 .001A1.5 1.5 0 0 0 12 10.5zm0 5.5a1.5 1.5 0 1 0 0 .001A1.5 1.5 0 0 0 12 16z",
};

export default function Icon({ name, size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}
