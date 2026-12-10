import React from "react";

/** Minimal 24px stroke icon set for the app shell (original drawings). */
const PATHS: Record<string, React.ReactNode> = {
  minus: <path d="M5 12h14" />,
  bag: (
    <>
      <path d="M5.5 8.5h13l-1 10.6a1.6 1.6 0 0 1-1.6 1.4H8.1a1.6 1.6 0 0 1-1.6-1.4l-1-10.6Z" />
      <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" />
    </>
  ),
  village: (
    <>
      <path d="M3.5 11.2 12 4l8.5 7.2" />
      <path d="M5.8 9.6V19a1 1 0 0 0 1 1h3.7v-5.2h3v5.2h3.7a1 1 0 0 0 1-1V9.6" />
    </>
  ),
  villageFill: (
    <path
      d="M12.65 3.24a1 1 0 0 0-1.3 0L3.1 10.25a1 1 0 0 0 1.3 1.53l.4-.35V19a2 2 0 0 0 2 2h3.7a1 1 0 0 0 1-1v-4.2h1v4.2a1 1 0 0 0 1 1h3.7a2 2 0 0 0 2-2v-7.57l.4.35a1 1 0 1 0 1.3-1.53l-8.25-7.01Z"
      fill="currentColor"
      stroke="none"
    />
  ),
  inbox: (
    <path d="M20 11.5c0 4.14-3.58 7.5-8 7.5-1.1 0-2.14-.2-3.1-.58L4.5 19.8l1.1-3.5A7.2 7.2 0 0 1 4 11.5C4 7.36 7.58 4 12 4s8 3.36 8 7.5Z" />
  ),
  inboxFill: (
    <path
      d="M12 3c-4.9 0-9 3.76-9 8.5 0 1.75.56 3.37 1.52 4.72l-.97 3.08a1 1 0 0 0 1.27 1.25l4.05-1.32c.98.35 2.04.54 3.13.54 4.9 0 9-3.76 9-8.5S16.9 3 12 3Z"
      fill="currentColor"
      stroke="none"
    />
  ),
  records: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="3" />
      <path d="M8 3v4M16 3v4M4 10h16" />
      <path d="M8.5 14h3M8.5 17h6" />
    </>
  ),
  recordsFill: (
    <>
      <path
        d="M8 2.5a1 1 0 0 1 1 1V4h6v-.5a1 1 0 1 1 2 0V4h0a4 4 0 0 1 4 4v1H3V8a4 4 0 0 1 4-4V3.5a1 1 0 0 1 1-1ZM3 11h18v6a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-6Z"
        fill="currentColor"
        stroke="none"
      />
      <path d="M8.5 14.2h3M8.5 17.2h6" stroke="var(--surface)" />
    </>
  ),
  me: (
    <>
      <circle cx="12" cy="8.5" r="3.8" />
      <path d="M4.8 20c.9-3.6 3.8-5.6 7.2-5.6s6.3 2 7.2 5.6" />
    </>
  ),
  meFill: (
    <>
      <circle cx="12" cy="8.5" r="4.5" fill="currentColor" stroke="none" />
      <path d="M3.8 20.2C4.8 16 8.1 13.6 12 13.6s7.2 2.4 8.2 6.6a1 1 0 0 1-1 1.3H4.8a1 1 0 0 1-1-1.3Z" fill="currentColor" stroke="none" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 1.5h-15L6 16.5Z" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="M15 5l-7 7 7 7" />,
  chevron: <path d="M9 5l7 7-7 7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  send: <path d="M12 19V6M6.5 11.5 12 6l5.5 5.5" />,
  camera: (
    <>
      <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.3l1.4-2h5.6l1.4 2h1.3A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-8Z" />
      <circle cx="12" cy="12.5" r="3.4" />
    </>
  ),
  water: <path d="M12 3.8s6 6.4 6 10.6a6 6 0 0 1-12 0C6 10.2 12 3.8 12 3.8Z" />,
  sparkle: (
    <path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5ZM18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" />
  ),
  moon: <path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1Z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4" />
    </>
  ),
  cloud: <path d="M7.5 18.5h9.8a3.7 3.7 0 0 0 .4-7.4A5.6 5.6 0 0 0 6.9 10a4.3 4.3 0 0 0 .6 8.5Z" />,
  more: (
    <>
      <circle cx="6" cy="12" r="1.3" fill="currentColor" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" />
      <circle cx="18" cy="12" r="1.3" fill="currentColor" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  desktop: (
    <>
      <rect x="3" y="4.5" width="18" height="12" rx="2.2" />
      <path d="M9 20h6M12 16.5V20" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" />
      <path d="M5 19.5h14" />
    </>
  ),
  share: (
    <>
      <path d="M12 3.8v11M8 7.5l4-3.7 4 3.7" />
      <path d="M7 11H6a1.5 1.5 0 0 0-1.5 1.5v6A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-6A1.5 1.5 0 0 0 18 11h-1" />
    </>
  ),
  addSquare: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </>
  ),
  chat: <path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.2 3.4V16H7.5A2.5 2.5 0 0 1 5 13.5v-7Z" />,
  door: (
    <>
      <path d="M6 20V5.5A1.5 1.5 0 0 1 7.5 4h9A1.5 1.5 0 0 1 18 5.5V20" />
      <path d="M4 20h16M14.5 12.5v.5" />
    </>
  ),
  pencil: <path d="M4.5 19.5l1-4.2L15.8 5a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.7 18.5l-4.2 1Z" />,
  star: <path d="M12 4l2.5 5.1 5.6.8-4 3.9 1 5.6L12 16.8l-5.1 2.6 1-5.6-4-3.9 5.6-.8L12 4Z" />,
  leaf: <path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Zm0 0 7-7" />,
  heart: <path d="M12 19.5s-7.5-4.4-7.5-9.7A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5c0 5.3-7.5 9.7-7.5 9.7Z" />,
  trophy: (
    <>
      <path d="M7.5 4.5h9v4.2a4.5 4.5 0 0 1-9 0V4.5Z" />
      <path d="M7.5 6.5H5a2.5 2.5 0 0 0 2.6 3.2M16.5 6.5H19a2.5 2.5 0 0 1-2.6 3.2M12 13.2v3.3M8.5 19.5h7" />
    </>
  ),
  shirt: <path d="M8.5 4 4 6.5l1.8 3.8 2-1V20h8.4V9.3l2 1L20 6.5 15.5 4c-.6 1.4-1.9 2.3-3.5 2.3S9.1 5.4 8.5 4Z" />,
  list: (
    <>
      <path d="M9 7h11M9 12h11M9 17h11" />
      <circle cx="5" cy="7" r="1" fill="currentColor" />
      <circle cx="5" cy="12" r="1" fill="currentColor" />
      <circle cx="5" cy="17" r="1" fill="currentColor" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8.5" r="3.3" />
      <path d="M3.5 19c.7-3 2.9-4.7 5.5-4.7s4.8 1.7 5.5 4.7M15.5 5.6a3.2 3.2 0 0 1 0 6M17.5 14.6c1.5.6 2.6 2 3 4.4" />
    </>
  ),
  partlyCloudy: (
    <>
      <path d="M8.5 6.5V4.8M4.6 8.1 3.4 6.9M3.5 12H1.8M12.4 6.9l1.2-1.2" />
      <path d="M5.6 12.2a3.4 3.4 0 0 1 6.3-2" />
      <path d="M9 19.5h8.6a3.4 3.4 0 0 0 .4-6.8 5 5 0 0 0-9.6-.6A3.7 3.7 0 0 0 9 19.5Z" />
    </>
  ),
  partlyCloudyNight: (
    <>
      <path d="M10.6 5.2a4.4 4.4 0 0 0 4.8 5.6 4.4 4.4 0 1 1-4.8-5.6Z" transform="translate(-4 -1)" />
      <path d="M9 19.5h8.6a3.4 3.4 0 0 0 .4-6.8 5 5 0 0 0-9.6-.6A3.7 3.7 0 0 0 9 19.5Z" />
    </>
  ),
  fog: (
    <>
      <path d="M6.5 11.5a5.5 5.5 0 0 1 10.6-1.6A3.2 3.2 0 0 1 18 16" />
      <path d="M4 15h11M6 18.5h12M4 21h8" />
    </>
  ),
  drizzle: (
    <>
      <path d="M7.5 14.5h9.8a3.7 3.7 0 0 0 .4-7.4A5.6 5.6 0 0 0 6.9 6a4.3 4.3 0 0 0 .6 8.5Z" />
      <path d="M9 18v1M13 18v1M17 18v1" />
    </>
  ),
  rain: (
    <>
      <path d="M7.5 14.5h9.8a3.7 3.7 0 0 0 .4-7.4A5.6 5.6 0 0 0 6.9 6a4.3 4.3 0 0 0 .6 8.5Z" />
      <path d="M9 17.5 8 20.5M13 17.5l-1 3M17 17.5l-1 3" />
    </>
  ),
  snow: (
    <>
      <path d="M7.5 14.5h9.8a3.7 3.7 0 0 0 .4-7.4A5.6 5.6 0 0 0 6.9 6a4.3 4.3 0 0 0 .6 8.5Z" />
      <circle cx="8.5" cy="19" r="0.6" fill="currentColor" />
      <circle cx="12.5" cy="20.5" r="0.6" fill="currentColor" />
      <circle cx="16.5" cy="19" r="0.6" fill="currentColor" />
    </>
  ),
  thunder: (
    <>
      <path d="M7.5 14.5h1.5M15 14.5h2.3a3.7 3.7 0 0 0 .4-7.4A5.6 5.6 0 0 0 6.9 6a4.3 4.3 0 0 0 .6 8.5" />
      <path d="M12.5 11.5 10 16h3.5L11 21" />
    </>
  ),
  umbrella: (
    <>
      <path d="M3.5 12a8.5 8.5 0 0 1 17 0Z" />
      <path d="M12 12v6.5a2 2 0 0 1-4 0" />
    </>
  ),
  mapPin: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21Z" />
      <circle cx="12" cy="10" r="2.4" />
    </>
  ),
  locate: (
    <>
      <circle cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    </>
  ),
  sunrise: (
    <>
      <path d="M6.5 16a5.5 5.5 0 0 1 11 0M3 19.5h18M12 3.5v4M9.5 6 12 3.5 14.5 6M4.6 10.6l1.4 1M19.4 10.6l-1.4 1" />
    </>
  ),
  sunset: (
    <>
      <path d="M6.5 16a5.5 5.5 0 0 1 11 0M3 19.5h18M12 3.5v4M9.5 5 12 7.5 14.5 5M4.6 10.6l1.4 1M19.4 10.6l-1.4 1" />
    </>
  ),
  wind: <path d="M3 9h11a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h7" />,
  undo: (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
  redo: (
    <>
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </>
  ),
  rotate: (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4h-4" />
    </>
  ),
  move: (
    <>
      <path d="M12 3.5v17M3.5 12h17" />
      <path d="M9.5 6 12 3.5 14.5 6M9.5 18l2.5 2.5 2.5-2.5M6 9.5 3.5 12 6 14.5M18 9.5l2.5 2.5-2.5 2.5" />
    </>
  ),
  bolt:<path d="M13 3 5.5 13.2H12L11 21l7.5-10.2H12L13 3Z" />,
  logout: (
    <>
      <path d="M14 4.5H7A2.5 2.5 0 0 0 4.5 7v10A2.5 2.5 0 0 0 7 19.5h7" />
      <path d="M11 12h9M17 8.5l3.5 3.5-3.5 3.5" />
    </>
  ),
  gift: (
    <>
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M3.5 10h17v3.2h-17zM12 10v10M12 10c-2.8 0-4.2-1.2-4.2-2.7 0-1.3 1.1-2.3 2.3-2.3 1.5 0 1.9 1.6 1.9 5ZM12 10c2.8 0 4.2-1.2 4.2-2.7 0-1.3-1.1-2.3-2.3-2.3-1.5 0-1.9 1.6-1.9 5Z" />
    </>
  ),
  book: (
    <>
      <path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h12.5v16.5H7A2.5 2.5 0 0 0 4.5 22V5.5Z" />
      <path d="M4.5 19.5A2.5 2.5 0 0 1 7 17h12.5M9 7.5h6M9 11h4" />
    </>
  ),
  shield: (
    <path d="M12 3.5 5 6.4v5.5c0 4.4 3 7.6 7 8.6 4-1 7-4.2 7-8.6V6.4L12 3.5Z" />
  ),
  flame: (
    <path d="M12.2 3.2c.6 2.8-.6 4.4-2 5.9-1.2 1.3-2.7 2.8-2.7 5.2a4.5 4.5 0 0 0 9 0c0-3.2-1.9-5.6-4.3-11.1Zm-.2 14.3a2.2 2.2 0 0 1-2.2-2.2c0-1.2.8-2 1.7-2.9.6 1.1 1.4 1.9 2.2 2.9 0 1.2-.8 2.2-1.7 2.2Z" />
  ),
};

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 24,
  stroke = 1.8,
  className,
  title,
}: {
  name: IconName | string;
  size?: number;
  stroke?: number;
  className?: string;
  title?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
    >
      {title ? <title>{title}</title> : null}
      {PATHS[name] ?? null}
    </svg>
  );
}
