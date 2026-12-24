export const palettes = {
  light: {
    background: '#fafbfe',
    folder: '#101932',
    folderText: '#3d4a66',
    text: '#1b2540',
    accent: '#324fe5',
    quiet: '#9aa5ba',
    groups: [
      '#257de0',
      '#f47230',
      '#00b894',
      '#f2a600',
      '#ee7fac',
      '#008a17',
      '#6a4ce2',
      '#ec4647'
    ]
  },
  dark: {
    background: '#0d1426',
    folder: '#b9c8ee',
    folderText: '#b6c1d6',
    text: '#e8edf7',
    accent: '#9bb2ff',
    quiet: '#66738d',
    groups: [
      '#338ced',
      '#e76624',
      '#00a888',
      '#d28e05',
      '#e24d8b',
      '#0aac23',
      '#9887ef',
      '#eb6263'
    ]
  }
}
export type Palette = (typeof palettes)['light']
export const colorOf = (colors: Palette, color: number | null) =>
  color === null ? colors.quiet : colors.groups[color]!
