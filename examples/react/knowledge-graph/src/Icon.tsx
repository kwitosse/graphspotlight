/** Outline icons in a 24 by 24 box. */
const PATHS = {
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0 -14M16 16l4.5 4.5',
  restart: 'M4 5v5h5M4.5 10a8 8 0 1 1 -.4 4',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  image: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M4 20h16',
  pipe: 'M3 7h18M3 17h18M3 12h18',
  importance:
    'M8 8.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0 -11M18 4a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0 -5',
  shown:
    'M2.5 12C5 7.5 8.3 5.5 12 5.500s7 2 9.5 6.500c-2.5 4.5-5.8 6.5-9.5 6.500s-7-2-9.5-6.500zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0 -6',
  hidden:
    'M4 4l16 16M9.5 5.800A9 9 0 0 1 12 5.500c3.7 0 7 2 9.5 6.500a16 16 0 0 1 -2.8 3.700M6 7.500A16 16 0 0 0 2.5 12c2.5 4.5 5.8 6.5 9.5 6.500a9 9 0 0 0 4.2 -1',
  expand: 'M12 5v14M5 12h14',
  path: 'M6 16a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0 -5M18 3a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0 -5M8.5 18.500H15a3.25 3.25 0 0 0 0 -6.500H9a3.25 3.25 0 0 1 0 -6.500h6.5',
  focus: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0 -6M12 3v3M12 18v3M3 12h3M18 12h3',
  rings:
    'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0 -18M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0 -6',
  out: 'M4 12h16M14 6l6 6-6 6',
  in: 'M20 12H4M10 6l-6 6 6 6'
}

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={(1.75 * 24) / size}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

/** The GraphSpotlight mark. It takes the text color, so it works on dark too. */
export function Logo() {
  return (
    <svg
      viewBox="0 0 64 64"
      width="26"
      height="26"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M16 16C28 16 29 4 45 4H62L56 15H47C37 15 36 23 26 23A17 17 0 0 0 16 16ZM28 27H61L55 37H28A17 17 0 0 0 28 27ZM16 48C28 48 29 60 45 60H56L62 49H47C37 49 36 41 26 41A17 17 0 0 1 16 48Z" />
      <circle cx="12" cy="32" r="11" fill="var(--accent)" />
    </svg>
  )
}
