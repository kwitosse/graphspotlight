const euros = new Intl.NumberFormat('en-IE', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0
})
const day = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC'
})
const moment = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC'
})

export const formatMoney = (amount: number) => euros.format(amount)
export const formatDay = (time: number) => day.format(time)
export const formatMoment = (time: number) => moment.format(time)
export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`

/** Up to two days in hours, longer times in days. */
export function formatDuration(milliseconds: number) {
  const hours = Math.round(milliseconds / 3_600_000)
  return hours <= 48
    ? plural(hours, 'hour')
    : plural(Math.round(hours / 24), 'day')
}
