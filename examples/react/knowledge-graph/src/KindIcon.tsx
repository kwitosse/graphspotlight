import { kindStyle } from './kinds'

export function KindIcon({ kind }: { kind: string }) {
  const { color, icon, initials } = kindStyle(kind)
  return (
    <span
      className="kind-icon"
      style={{ background: color }}
      aria-hidden="true"
    >
      {icon ? (
        <svg viewBox="0 0 24 24">
          <path d={icon} />
        </svg>
      ) : (
        initials
      )}
    </span>
  )
}
