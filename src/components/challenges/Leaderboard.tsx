import { useMemo } from 'react'
import { useAuth } from '../../context/AuthContext'
import { getChallengeDays, getTodayKey } from '../../utils/challengeDays'
import { useChallengeContext } from './ChallengeContext'

export function Leaderboard() {
  const { challenge, completions, participants } = useChallengeContext()
  const { currentUser } = useAuth()

  const leaderboardData = useMemo(() => {
    // Calculate completion stats for each participant
    const stats = participants.map((participant) => {
      const userCompletions = completions.filter(
        (completion) =>
          completion.userId === participant.uid && completion.completed
      )

      return {
        user: participant,
        completedCount: userCompletions.length,
        lastCompletedAt:
          userCompletions.length > 0
            ? Math.max(...userCompletions.map((c) => c.completedAt))
            : 0
      }
    })

    // Sort by completion count (desc) and then by last completion time (desc) for tie-breakers
    return stats.sort((a, b) => {
      if (b.completedCount !== a.completedCount) {
        return b.completedCount - a.completedCount
      }
      return b.lastCompletedAt - a.lastCompletedAt
    })
  }, [completions, participants])

  // How many check-offs were possible up to and including today
  const possibleSoFar = useMemo(() => {
    if (!challenge) return 0
    const todayKey = getTodayKey()
    const elapsedDays = getChallengeDays(challenge).filter(
      (day) => day.dateStr <= todayKey
    ).length
    return elapsedDays * challenge.challenges.length
  }, [challenge])

  // Bars are measured against what was possible so far; fall back to the
  // leader's count if that isn't known (or was exceeded).
  const barScale = Math.max(
    possibleSoFar,
    ...leaderboardData.map((item) => item.completedCount),
    1
  )

  return (
    <div>
      <p className="mb-5 text-sm text-gray-600 dark:text-gray-300">
        See how you and other participants are progressing in this challenge!
      </p>
      <ol className="flex flex-col gap-4">
        {leaderboardData.map((item, index) => (
          <li key={item.user.uid} className="flex items-center gap-3">
            <span className="w-5 shrink-0 text-center font-display text-lg font-bold tabular-nums text-gray-400 dark:text-gray-500">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate font-medium">
                  {item.user.displayName}
                  {item.user.uid === currentUser?.uid && (
                    <span className="font-normal text-gray-500 dark:text-gray-400">
                      {' '}
                      (you)
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-sm tabular-nums">
                  <span className="font-semibold">{item.completedCount}</span>
                  {possibleSoFar > 0 && (
                    <span className="text-gray-500 dark:text-gray-400">
                      {' '}
                      / {possibleSoFar}
                    </span>
                  )}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${(item.completedCount / barScale) * 100}%`,
                    backgroundColor: item.user.color
                  }}
                />
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
