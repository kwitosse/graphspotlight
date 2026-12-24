const NAMES = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black ' +
    'blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse ' +
    'chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan ' +
    'darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta ' +
    'darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
    'darkslateblue darkslategray darkslategrey darkturquoise darkviolet ' +
    'deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite ' +
    'forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green ' +
    'greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender ' +
    'lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
    'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink ' +
    'lightsalmon lightseagreen lightskyblue lightslategray lightslategrey ' +
    'lightsteelblue lightyellow lime limegreen linen magenta maroon ' +
    'mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen ' +
    'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred ' +
    'midnightblue mintcream mistyrose moccasin navajowhite navy oldlace ' +
    'olive olivedrab orange orangered orchid palegoldenrod palegreen ' +
    'paleturquoise palevioletred papayawhip peachpuff peru pink plum ' +
    'powderblue purple rebeccapurple red rosybrown royalblue saddlebrown ' +
    'salmon sandybrown seagreen seashell sienna silver skyblue slateblue ' +
    'slategray slategrey snow springgreen steelblue tan teal thistle tomato ' +
    'transparent turquoise violet wheat white whitesmoke yellow yellowgreen'
  ).split(' ')
)

/** A color that Canvas and SVG understand, or undefined. */
export function cssColor(text: string): string | undefined {
  const color = text.trim().toLowerCase()
  return NAMES.has(color) ||
    /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.test(color) ||
    /^(?:rgb|hsl)a?\([\d\s.,%/+-]+(?:deg)?[\d\s.,%/+-]*\)$/.test(color)
    ? color
    : undefined
}

// Graphviz uses the X11 values of these names. CSS has others.
const X11: Readonly<Record<string, string>> = {
  gray: '#c0c0c0',
  grey: '#c0c0c0',
  green: '#00ff00',
  maroon: '#b03060',
  purple: '#a020f0',
  lightgoldenrod: '#eedd82',
  lightslateblue: '#8470ff',
  mediumforestgreen: '#6b8e23',
  navyblue: '#000080',
  violetred: '#d02090'
}

/** Reads a Graphviz color: a name, `#rrggbb` or hue, saturation and value. */
export function dotColor(
  text: string
): { color: string; isExact: boolean } | undefined {
  const name = text.trim().toLowerCase()
  const exact = (color: string) => ({ color, isExact: true })
  if (Object.hasOwn(X11, name)) return exact(X11[name]!)
  const shade = /^gr[ae]y(\d{1,3})$/.exec(name)
  if (shade && Number(shade[1]) <= 100) {
    const part = hex(Number(shade[1]) / 100)
    return exact(`#${part}${part}${part}`)
  }
  const hsv = /^([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)$/.exec(name)
  if (hsv) {
    const [h, s, v] = hsv.slice(1).map((part) => Math.min(1, Number(part)))
    if ([h, s, v].some((part) => !Number.isFinite(part))) return undefined
    const channel = (offset: number) => {
      const k = (offset + h! * 6) % 6
      return hex(v! - v! * s! * Math.max(0, Math.min(k, 4 - k, 1)))
    }
    return exact(`#${channel(5)}${channel(3)}${channel(1)}`)
  }
  const color = cssColor(name)
  if (color) return exact(color)
  // `steelblue3` is a darker steelblue in X11.
  const base = /^([a-z]+)[1-4]$/.exec(name)?.[1]
  const near = base && dotColor(base)
  return near ? { color: near.color, isExact: false } : undefined
}

const hex = (part: number) =>
  Math.round(part * 255)
    .toString(16)
    .padStart(2, '0')
