import { ChallengeStatus } from '../../utils/challengeDays'

/**
 * One tick per day of the challenge, grouped in weeks: elapsed days, today,
 * and the days still to come.
 */
export function DayStrip({ status }: { status: ChallengeStatus }) {
  const { totalDays } = status
  const elapsed =
    status.phase === 'active'
      ? status.dayNumber - 1
      : status.phase === 'finished'
        ? totalDays
        : 0

  return (
    <div
      className="flex min-w-0 flex-1 items-center gap-0.5"
      role="progressbar"
      aria-label="Challenge progress in days"
      aria-valuemin={0}
      aria-valuemax={totalDays}
      aria-valuenow={status.phase === 'active' ? status.dayNumber : elapsed}
    >
      {Array.from({ length: totalDays }, (_, index) => {
        const isToday =
          status.phase === 'active' && index === status.dayNumber - 1
        return (
          <span
            key={index}
            className={`h-1.5 min-w-0 flex-1 rounded-full ${
              index > 0 && index % 7 === 0 ? 'ml-1' : ''
            } ${
              isToday
                ? 'bg-indigo-600 dark:bg-indigo-400'
                : index < elapsed
                  ? 'bg-gray-400 dark:bg-gray-500'
                  : 'bg-gray-200 dark:bg-gray-800'
            }`}
          />
        )
      })}
    </div>
  )
}

export function getStatusLabel(status: ChallengeStatus) {
  if (status.phase === 'active') {
    return `Day ${status.dayNumber} of ${status.totalDays}`
  }
  if (status.phase === 'upcoming') {
    const day = status.startsOn.getDate()
    const month = status.startsOn.getMonth() + 1
    return `Starts ${day}.${month}`
  }
  return 'Finished'
}
