export const subjects = [
  'Science',
  'Math',
  'Sports',
  'Languages',
  'Arts',
  'Society'
] as const
export interface Course {
  readonly subject: (typeof subjects)[number]
}

// The first course of each subject is in the middle of the others.
const offers: Record<Course['subject'], string> = {
  Science: 'Physics, Biology, Chemistry, Astronomy, Robotics',
  Math: 'Algebra, Geometry, Statistics, Logic, Coding',
  Sports: 'Fitness, Climbing, Rowing, Dance, Judo',
  Languages: 'English, Spanish, Latin, French, Debate',
  Arts: 'Drawing, Theater, Music, Film, Pottery',
  Society: 'History, Politics, Economics, Ethics, Geography'
}
const across =
  'Algebra-Physics, Robotics-Coding, Biology-Fitness, Theater-English, Dance-Music, Latin-History, Geometry-Drawing, Statistics-Economics'

/** Phones are tall, so the subjects stand in two columns there. */
const columns = innerWidth < 600 ? 2 : 3

export const courses = {
  nodes: subjects.flatMap((subject, group) =>
    offers[subject].split(', ').map((id, index) => {
      const angle = ((index + (group % 2) / 2) / 4) * 2 * Math.PI + 0.4
      const distance = index === 0 ? 0 : 88
      return {
        id,
        label: id,
        data: { subject },
        position: {
          x: (group % columns) * 270 + distance * Math.cos(angle),
          y: Math.floor(group / columns) * 260 + distance * Math.sin(angle)
        }
      }
    })
  ),
  edges: [
    ...subjects.flatMap((subject) => {
      const [first, ...others] = offers[subject].split(', ')
      return others.map((other) => [first, other])
    }),
    ...across.split(', ').map((pair) => pair.split('-'))
  ].map(([source, target]) => ({
    id: source + ' to ' + target,
    source,
    target,
    directed: true
  }))
}
