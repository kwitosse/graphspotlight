const paths = {
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  arrange: 'M20 11a8 8 0 1 0-2.3 6M20 5v6h-6',
  image: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  expand: 'M6 15l6-6 6 6',
  collapse: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
  file: 'M14 3H6v18h12V7zM14 3v4h4'
}

export function Icon({
  name,
  size = 18
}: {
  name: keyof typeof paths
  size?: number
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}
