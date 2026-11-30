import { FirebaseChallenge } from '../types'

export type ChallengeDay = {
  date: Date
  /** Day key used by completion records (YYYY-MM-DD, UTC) */
  dateStr: string
  isToday: boolean
  /** Today and yesterday can still be checked off */
  isInteractive: boolean
}

const toDayKey = (date: Date) => date.toISOString().split('T')[0]

export const getTodayKey = () => toDayKey(new Date())

const getYesterdayKey = () => {
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  return toDayKey(yesterday)
}

/** Every day of the challenge, from its start date to its end date. */
export const getChallengeDays = (
  challenge: Pick<FirebaseChallenge, 'startDate' | 'endDate'>
): ChallengeDay[] => {
  const todayKey = getTodayKey()
  const yesterdayKey = getYesterdayKey()

  const start = new Date(challenge.startDate)
  const end = new Date(challenge.endDate)

  // Set both dates to start of day in UTC
  start.setUTCHours(0, 0, 0, 0)
  end.setUTCHours(0, 0, 0, 0)

  const days: ChallengeDay[] = []
  const current = new Date(start)
  while (current <= end) {
    const dateStr = toDayKey(current)
    days.push({
      date: new Date(current),
      dateStr,
      isToday: dateStr === todayKey,
      isInteractive: dateStr === todayKey || dateStr === yesterdayKey
    })
    current.setDate(current.getDate() + 1)
  }

  return days
}

/** Format a date as "13.4" (day.month) */
export const formatDayMonth = (date: Date) =>
  `${date.getDate()}.${date.getMonth() + 1}`

export type ChallengeStatus =
  | { phase: 'upcoming'; totalDays: number; startsOn: Date }
  | { phase: 'active'; totalDays: number; dayNumber: number }
  | { phase: 'finished'; totalDays: number }

/** Where today falls relative to the challenge. */
export const getChallengeStatus = (
  challenge: Pick<FirebaseChallenge, 'startDate' | 'endDate'>
): ChallengeStatus => {
  const days = getChallengeDays(challenge)
  const totalDays = days.length
  const todayIndex = days.findIndex((day) => day.isToday)

  if (todayIndex >= 0) {
    return { phase: 'active', totalDays, dayNumber: todayIndex + 1 }
  }
  if (days.length > 0 && getTodayKey() < days[0].dateStr) {
    return { phase: 'upcoming', totalDays, startsOn: days[0].date }
  }
  return { phase: 'finished', totalDays }
}

/** Black or white, whichever reads better on top of the given hex colour. */
export const getContrastColor = (hex: string) => {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return '#ffffff'
  const value =
    match[1].length === 3
      ? match[1]
          .split('')
          .map((c) => c + c)
          .join('')
      : match[1]
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16))
  // Perceived brightness (YIQ)
  return (r * 299 + g * 587 + b * 114) / 1000 > 160 ? '#13141f' : '#ffffff'
}
