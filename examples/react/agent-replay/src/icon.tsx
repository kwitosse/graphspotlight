import type { Kind } from './run'

/** Drawn with a line on a 24 by 24 grid, in the page and on the canvas. */
export const iconPaths = {
  prompt:
    'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c1-3.5 4-5 7.5-5s6.500 1.500 7.500 5',
  message: 'M4 5h16v11H11l-5 4v-4H4z',
  read: 'M6 3h8l4 4v14H6zM9.500 12h5M9.500 16h5',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.500 15.500L20 20',
  edit: 'M4 20l1-4L16.500 4.500l3 3L8 19zM14 7l3 3',
  run: 'M5 7l5 5-5 5M13 17h6',
  agent:
    'M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z',
  other: 'M12 5v14M5 12h14',
  file: 'M14 3H6v18h12V7zM14 3v4h4',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  image: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  follow: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  play: 'M8 5l11 7-11 7z',
  pause: 'M8 5v14M16 5v14',
  again: 'M5 12a7 7 0 1 0 2.300-5.200M7 3v4h4'
} satisfies Record<string, string> & Record<Kind, string>

export function Icon({ name }: { name: keyof typeof iconPaths }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={iconPaths[name]} />
    </svg>
  )
}
