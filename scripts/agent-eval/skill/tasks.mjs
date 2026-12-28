// Four small apps that a coding assistant builds with the skill. The prompts say
// what a person sees, never which prop to use. `grade.mjs` checks the result.
const statuses = ['ok', 'ok', 'slow', 'down', 'ok']
const teams = ['Payments', 'Platform', 'Search']

const services = [
  'Web shop',
  'Mobile app',
  'Gateway',
  'Checkout',
  'Catalog',
  'Search index',
  'Orders',
  'Payments',
  'Invoices',
  'Warehouse',
  'Mailer',
  'Database'
].map((name, at) => ({
  key: `svc-${at + 1}`,
  name,
  status: statuses[at % statuses.length],
  team: teams[at % teams.length]
}))
const calls = [
  [1, 3],
  [2, 3],
  [3, 4],
  [3, 5],
  [5, 6],
  [4, 7],
  [4, 8],
  [8, 9],
  [7, 10],
  [7, 11],
  [9, 11],
  [7, 12],
  [5, 12]
].map(([from, to]) => ({ from: `svc-${from}`, to: `svc-${to}` }))

/** 240 computers in 8 rooms. The same numbers on every run. */
const network = (() => {
  let seed = 7
  const next = (limit) => {
    seed = (seed * 48271) % 2147483647
    return seed % limit
  }
  const machines = Array.from({ length: 240 }, (_, at) => ({
    id: at,
    host: `host-${String(at).padStart(3, '0')}`,
    room: `Room ${1 + (at % 8)}`
  }))
  const cables = machines.slice(8).map(({ id }) => ({
    a: id,
    b: next(6) === 0 ? next(id) : (id % 8) + 8 * next(Math.floor(id / 8))
  }))
  return { machines, cables }
})()

const roles = ['Lead', 'Engineer', 'Designer', 'Analyst']
const people = Array.from({ length: 31 }, (_, at) => ({
  id: `p${at}`,
  name: `Person ${String(at).padStart(2, '0')}`,
  role: at === 0 ? 'CEO' : at < 6 ? 'Director' : roles[at % roles.length],
  reportsTo: at === 0 ? null : `p${Math.floor((at - 1) / 5)}`
}))

const common =
  'Use GraphSpotlight for the graph. Keep the data file as it is and read it from the app. `npm run build` must pass.'

export const tasks = {
  'service-map': {
    template: 'react-ts',
    data: { 'services.json': { services, calls } },
    prompt: `Build a service map from src/services.json. An arrow leads from the calling service to the called one. The color of a service shows its status. A click on a service shows its name, team and status in an element with id="details" next to the graph. A checkbox with the label "Only problems" hides every service with the status ok, and the others stay where they are. ${common}`
  },
  'live-data': {
    template: 'react-ts',
    data: { 'services.json': { services, calls } },
    prompt: `Show the services and calls from src/services.json as a graph. Each click on a button "Add service" adds one more service named "New service 1", "New service 2" and so on, called by "Orders". The nodes that are already there must not move, and the view must not jump. A button "Dark mode" switches the page and the graph between light and dark. A click on a service shows its name in an element with id="details". ${common}`
  },
  network: {
    template: 'vanilla-ts',
    data: { 'network.json': network },
    prompt: `Show the 240 machines and their cables from src/network.json in plain TypeScript, without a framework. The color shows the room, with a legend. The whole network fits into the view at the start. While the pointer is on a machine, its direct neighbors stand out and the rest fades. A click on a machine shows its host name and room in an element with id="details". A select element with id="room" shows only the machines of one room, or all. ${common}`
  },
  'org-chart': {
    template: 'react-ts',
    data: { 'people.json': people },
    prompt: `Build an org chart from src/people.json, with the CEO at the top. Every person is a card with name and role, and cards do not overlap. A click on a person who has reports hides everyone below, and a second click shows them again. An element with id="count" shows how many people are visible, as a plain number. ${common}`
  }
}
