import 'react'

// Allows CSS custom properties in style={{ '--fill': '50%' }}.
declare module 'react' {
  interface CSSProperties {
    [property: `--${string}`]: string | number | undefined
  }
}
