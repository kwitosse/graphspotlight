import type { CaseData, Entity, Kind, Link, Payment } from './case'

/**
 * An invented case. No person, company, bank or payment in it is real.
 * The same data comes out every time, so texts and tests can rely on it.
 */
const HOUR = 3_600_000
const DAY = 24 * HOUR
export const CASE_START = Date.UTC(2026, 10, 2)
export const CASE_END = CASE_START + 14 * DAY

/** A moment in the case, such as at(3, 14.5) for day 3 at 14:30. */
const at = (day: number, hour: number) =>
  Math.round((CASE_START + day * DAY + hour * HOUR) / 60_000) * 60_000

/** Repeatable random numbers from 0 to 1. */
function createRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296
  }
}

export function createSampleCase(): CaseData {
  const random = createRandom(7)
  const between = (low: number, high: number) => low + random() * (high - low)
  const entities: Entity[] = []
  const payments = new Map<string, { link: Link; list: Payment[] }>()
  const links: Link[] = []

  function add(kind: Kind, id: string, label: string, opened?: number) {
    entities.push({ id, kind, label, ...(opened ? { opened } : {}) })
    return id
  }
  const account = (number: number, opened: number) =>
    add('account', `account-${number}`, `Account ${number}`, opened)
  const business = (id: string, label: string) => add('business', id, label)
  /** The account signed in from this device, or gave this phone or address. */
  function uses(account: string, target: string, since = CASE_START) {
    links.push({
      id: `${account} uses ${target}`,
      type: 'uses',
      source: account,
      target,
      since
    })
  }
  function pay(source: string, target: string, time: number, amount: number) {
    const id = `${source} pays ${target}`
    let entry = payments.get(id)
    if (!entry) {
      const list: Payment[] = []
      const link: Link = { id, type: 'payment', source, target, payments: list }
      links.push(link)
      payments.set(id, (entry = { link, list }))
    }
    entry.list.push({ time, amount: Math.round(amount) })
  }

  // Everyday customers. Their payments are the background of the case.
  const employers = [
    business('employer-a', 'Employer A'),
    business('employer-b', 'Employer B'),
    business('employer-c', 'Employer C')
  ]
  const grocery = business('grocery', 'Grocery store')
  const landlord = business('landlord', 'Landlord')
  const energy = business('energy', 'Energy supplier')
  const exchange = add('payout', 'exchange', 'Crypto exchange')
  const cash = add('payout', 'cash', 'Cash machine')

  const customers: string[] = []
  for (let index = 0; index < 44; index += 1) {
    const years = between(1, 12)
    const id = account(1103 + index * 37, CASE_START - years * 365 * DAY)
    customers.push(id)
    // Every fourth customer shares a device and an address with a partner.
    if (index % 4 === 1) {
      const partner = customers[index - 1]!
      const home = add('address', `address-${index}`, `Address ${10 + index}`)
      uses(partner, home)
      uses(id, home)
      uses(id, `device-${index - 1}`)
    } else {
      uses(id, add('device', `device-${index}`, `Device ${10 + index}`))
    }
    const employer = employers[index % 3]!
    pay(employer, id, at(index % 3, 9), between(1900, 3400))
    if (index % 2 === 0)
      pay(id, landlord, at(3, 8 + (index % 5)), between(620, 1150))
    if (index % 3 === 0) pay(id, energy, at(5, 10), between(60, 140))
    for (let trip = 0; trip < 2 + (index % 3); trip += 1)
      pay(id, grocery, at(1 + trip * 3 + (index % 4), 17), between(18, 130))
  }
  for (let index = 0; index < 8; index += 1)
    pay(
      customers[index * 5]!,
      customers[(index * 5 + 7) % 44]!,
      at(2 + index, 19),
      between(20, 90)
    )
  // Buying crypto is not a warning sign by itself.
  pay(customers[6]!, exchange, at(4, 20), 150)
  pay(customers[27]!, exchange, at(8, 21), 200)

  // Alert 1: customers pay for goods that never arrive. The money is split,
  // passed on through new accounts and leaves the bank within two days.
  const deviceA = add('device', 'device-a', 'Device A')
  const deviceB = add('device', 'device-b', 'Device B')
  const phoneA = add('phone', 'phone-a', 'Phone A')
  const phoneB = add('phone', 'phone-b', 'Phone B')
  const addressA = add('address', 'address-a', 'Address A')
  const collector = account(4471, at(1, 10))
  const second = account(4498, at(1, 11))
  const mules = [4502, 4506, 4513, 4517, 4520].map((number, index) =>
    account(number, at(1 + (index % 3), 13 + index))
  )
  const gather = [account(4533, at(3, 15)), account(4541, at(3, 16))]
  const opened = new Map(entities.map(({ id, opened }) => [id, opened]))
  const signIn = (target: string, accounts: readonly string[]) => {
    for (const id of accounts) uses(id, target, opened.get(id))
  }
  signIn(deviceA, [collector, second, mules[0]!, mules[1]!, gather[0]!])
  signIn(deviceB, [mules[2]!, mules[3]!, mules[4]!, gather[1]!])
  signIn(phoneA, [mules[0]!, mules[1]!, mules[2]!])
  signIn(phoneB, [collector, gather[1]!])
  signIn(addressA, [mules[3]!, mules[4]!, second])

  function sting(
    into: string,
    buyers: readonly number[],
    firstDay: number,
    through: readonly string[]
  ) {
    buyers.forEach((buyer, index) => {
      const time = at(firstDay, 9 + index * 3.5)
      const price = between(12, 39) * 100
      pay(customers[buyer]!, into, time, price)
      // Split into parts below 1,000, each to another account.
      let rest = Math.round(price * 0.97)
      for (let part = 0; rest > 0; part += 1) {
        const amount = Math.min(rest, Math.round(between(890, 990)))
        const mule = through[(index + part) % through.length]!
        const passed = time + (1 + part * 0.7) * HOUR
        pay(into, mule, passed, amount)
        const target = gather[through.indexOf(mule) % 2]!
        pay(mule, target, passed + between(2, 6) * HOUR, amount * 0.94)
        rest -= amount
      }
    })
  }
  sting(collector, [2, 9, 13, 18, 22, 30, 35, 41], 7, mules)
  sting(second, [5, 16, 38], 9, mules.slice(0, 3))
  for (const id of gather) {
    const incoming = [...payments.values()]
      .filter(({ link }) => link.target === id)
      .flatMap(({ list }) => list)
    for (const day of [7, 8, 9, 10]) {
      const amount = incoming
        .filter(({ time }) => time >= at(day, 6) && time < at(day + 1, 6))
        .reduce((sum, payment) => sum + payment.amount, 0)
      if (amount === 0) continue
      if (id === gather[1]) pay(id, cash, at(day + 1, 7), 500)
      const left = id === gather[1] ? amount * 0.98 - 500 : amount * 0.98
      pay(id, exchange, at(day + 1, 7.5), left)
    }
  }

  // Alert 2: four firms invoice each other, and the money ends where it began.
  const office = add('address', 'office', 'Office address')
  const laptop = add('device', 'device-office', 'Office device')
  const firms = [7305, 7312, 7328, 7340].map((number, index) =>
    account(number, CASE_START - (90 + index * 4) * DAY)
  )
  for (const id of firms) {
    uses(id, office)
    uses(id, laptop)
  }
  for (const round of [0, 1, 2]) {
    let amount = 16_000 + round * 900
    firms.forEach((id, index) => {
      const next = firms[(index + 1) % firms.length]!
      pay(id, next, at(2 + round * 4, 10 + index * 8), amount)
      amount *= 0.99
    })
  }
  pay(firms[1]!, energy, at(5, 10), 180)

  // Alert 3: a sports club collects its yearly fee. Nothing is wrong here.
  const club = account(2210, CASE_START - 9 * 365 * DAY)
  uses(club, add('device', 'device-club', 'Device 90'))
  const hall = business('hall', 'Sports hall')
  for (let member = 0; member < 22; member += 1)
    pay(customers[member * 2]!, club, at(3 + (member % 4), 8 + member / 2), 45)
  pay(club, hall, at(11, 9), 380)

  for (const { list } of payments.values()) list.sort((a, b) => a.time - b.time)
  return {
    entities,
    links,
    alerts: [
      {
        account: collector,
        title: 'Money passes straight through',
        text: 'A new account received eight payments in two days and kept almost nothing.'
      },
      {
        account: firms[0]!,
        title: 'Money comes back',
        text: 'The same sums leave this account and return a day later.'
      },
      {
        account: club,
        title: 'Many equal payments',
        text: '22 customers paid the same amount within a few days.'
      }
    ]
  }
}
