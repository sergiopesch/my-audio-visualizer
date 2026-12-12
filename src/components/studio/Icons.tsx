import type { SVGProps } from "react";

export type IconName =
  | "arrow-left"
  | "tracks"
  | "link"
  | "prism"
  | "arrow-right"
  | "camera"
  | "compare"
  | "sequence"
  | "undo"
  | "redo"
  | "add"
  | "trash"
  | "book"
  | "settings"
  | "folder"
  | "info"
  | "volume"
  | "mute"
  | "loop"
  | "chevron"
  | "video"
  | "check"
  | "close"
  | "download"
  | "expand"
  | "mic"
  | "pause"
  | "play"
  | "screen"
  | "stop"
  | "upload";

type IconProps = SVGProps<SVGSVGElement> & { name: IconName; size?: number };

export function Icon({ name, size = 20, ...props }: IconProps) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (name === "tracks")
    return <svg {...common} {...props}><rect x="3" y="6" width="15" height="15" rx="2" /><path d="M7 6V5q0-2 2-2h10q2 0 2 2v10q0 2-2 2h-1" /></svg>;
  if (name === "link")
    return <svg {...common} {...props}><path d="m10 7 3-3a5 5 0 1 1 7 7l-3 3M14 17l-3 3a5 5 0 1 1-7-7l3-3m1.5 5.5 7-7" /></svg>;
  if (name === "prism")
    return <svg {...common} {...props}><path d="M12 2 1.8 21h20.4L12 2ZM4 17h16" /></svg>;
  if (name === "arrow-right")
    return <svg {...common} {...props}><path d="M3 12h18m-7-7 7 7-7 7" /></svg>;
  if (name === "sequence")
    return (
      <svg {...common} {...props}>
        <rect x="2" y="3" width="10" height="3" rx=".6" />
        <rect x="7" y="10.5" width="10" height="3" rx=".6" />
        <rect x="12" y="18" width="10" height="3" rx=".6" />
      </svg>
    );
  if (name === "undo" || name === "redo")
    return (
      <svg {...common} {...props}>
        <path transform={name === "redo" ? "translate(24) scale(-1 1)" : undefined}
          d="M7 4 2.5 8.5 7 13m-4.5-4.5H16a5.5 5.5 0 1 1 0 11H8" />
      </svg>
    );
  if (name === "add")
    return <svg {...common} {...props}><path d="M4 12h16M12 4v16" /></svg>;
  if (name === "trash")
    return <svg {...common} {...props}><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></svg>;
  if (name === "book")
    return <svg {...common} {...props}><path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v14" /></svg>;
  if (name === "compare")
    return (
      <svg {...common} {...props}>
        <rect x="2" y="4" width="20" height="16" rx="1" />
        <path d="M12 4v16" />
      </svg>
    );
  if (name === "settings")
    return (
      <svg {...common} {...props}>
        <path d="M3 5h10m4 0h4M3 12h4m4 0h10M3 19h11m4 0h3" />
        <circle cx="15" cy="5" r="2" />
        <circle cx="9" cy="12" r="2" />
        <circle cx="16" cy="19" r="2" />
      </svg>
    );
  if (name === "folder")
    return (
      <svg {...common} {...props}>
        <path d="M3 19.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h6l2 2.5h9a1 1 0 0 1 1 1V10M2 19l2-9h18l-2 9.5H3" />
      </svg>
    );
  if (name === "info")
    return (
      <svg {...common} {...props}>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 11v5m0-9v.5" strokeWidth="2.4" />
      </svg>
    );
  if (name === "volume" || name === "mute")
    return (
      <svg {...common} {...props}>
        <path d="M3 9h4l5-4v14l-5-4H3z" />
        {name === "volume" ? (
          <path d="M15.5 8a6 6 0 0 1 0 8M18 5a9 9 0 0 1 0 14" />
        ) : (
          <path d="m16 10 5 5m0-5-5 5" />
        )}
      </svg>
    );
  if (name === "loop")
    return (
      <svg {...common} {...props}>
        <path d="M3 12V9a4 4 0 0 1 4-4h12l-3-3m3 3-3 3M21 12v3a4 4 0 0 1-4 4H5l3 3m-3-3 3-3" />
      </svg>
    );
  if (name === "chevron")
    return (
      <svg {...common} {...props}>
        <path d="m5 9 7 7 7-7" strokeWidth="2.3" />
      </svg>
    );
  if (name === "video")
    return (
      <svg {...common} {...props}>
        <rect x="2" y="5" width="14" height="14" rx="2" />
        <path d="m16 10 6-4v12l-6-4" />
      </svg>
    );
  if (name === "play") {
    return (
      <svg {...common} {...props}>
        <path
          d="M7 4.5Q7 3.4 8.1 4L20 11.3Q21 12 20 12.7L8.1 20Q7 20.6 7 19.5Z"
          fill="currentColor"
          stroke="none"
        />
      </svg>
    );
  }
  if (name === "pause") {
    return (
      <svg {...common} {...props}>
        <path d="M8 5.5v13M16 5.5v13" strokeWidth="2.4" />
      </svg>
    );
  }
  if (name === "stop") {
    return (
      <svg {...common} {...props}>
        <rect x="7" y="7" width="10" height="10" rx="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (name === "upload") {
    return (
      <svg {...common} {...props}>
        <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" />
        <path d="M5 14v4.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V14" />
      </svg>
    );
  }
  if (name === "screen") {
    return (
      <svg {...common} {...props}>
        <rect x="3" y="4.5" width="18" height="12" rx="2" />
        <path d="M8.5 20h7M12 16.5V20" />
      </svg>
    );
  }
  if (name === "mic") {
    return (
      <svg {...common} {...props}>
        <rect x="8.5" y="3" width="7" height="12" rx="3.5" />
        <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" />
      </svg>
    );
  }
  if (name === "download") {
    return (
      <svg {...common} {...props}>
        <path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19.5h14" />
      </svg>
    );
  }
  if (name === "camera") {
    return (
      <svg {...common} {...props}>
        <path d="M4 8.5h3l1.3-2h7.4l1.3 2h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z" />
        <circle cx="12" cy="13.5" r="3.5" />
      </svg>
    );
  }
  if (name === "expand") {
    return (
      <svg {...common} {...props}>
        <path d="M8.5 4H4v4.5M15.5 4H20v4.5M8.5 20H4v-4.5M15.5 20H20v-4.5" />
      </svg>
    );
  }
  if (name === "arrow-left") {
    return (
      <svg {...common} {...props}>
        <path d="M19 12H5m0 0 5-5m-5 5 5 5" />
      </svg>
    );
  }
  if (name === "close") {
    return (
      <svg {...common} {...props}>
        <path d="m6 6 12 12M18 6 6 18" />
      </svg>
    );
  }
  if (name === "check") {
    return (
      <svg {...common} {...props}>
        <path d="m5 12 4.2 4.2L19 6.5" />
      </svg>
    );
  }
  return null;
}

export function SignalMark() {
  return (
    <svg
      width="56"
      height="32"
      viewBox="0 0 56 32"
      fill="none"
      aria-hidden="true"
      data-brand-mark="av01-signal"
    >
      <path
        d="M2 24 9 12M11 25 22 6M18 30 34 2M30 23 37 11M35 28 50 2M46 22 54 8"
        stroke="currentColor"
        strokeWidth="3.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
