import { Award, CheckCircle, ChevronLeft, Copy, Info } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { getChallengeStatus, getTodayKey } from '../../utils/challengeDays'
import { Dialog } from '../ui/Dialog'
import { iconButtonClass } from '../ui/iconButton'
import { useChallengeContext } from './ChallengeContext'
import { ChallengeRules } from './ChallengeRules'
import { DayStrip, getStatusLabel } from './DayStrip'
import { Leaderboard } from './Leaderboard'
import { ReminderToggle } from './ReminderToggle'

/** Participant colour dot with a ring showing how much of `value` is done. */
function ProgressRing({ value, color }: { value: number; color: string }) {
  const radius = 8.5
  const circumference = 2 * Math.PI * radius
  const clamped = Math.min(Math.max(value, 0), 1)

  return (
    <svg
      viewBox="0 0 22 22"
      className="size-[22px] shrink-0"
      aria-hidden="true"
    >
      <circle
        cx="11"
        cy="11"
        r={radius}
        fill="none"
        stroke={color}
        strokeOpacity="0.25"
        strokeWidth="2.5"
      />
      <circle
        cx="11"
        cy="11"
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={`${clamped * circumference} ${circumference}`}
        transform="rotate(-90 11 11)"
        className="transition-[stroke-dasharray] duration-300"
      />
      <circle cx="11" cy="11" r="4.5" fill={color} />
    </svg>
  )
}

export function ChallengeHeader() {
  const {
    challenge,
    participants,
    completions,
    copied,
    copyInviteLinkHandler
  } = useChallengeContext()
  const { currentUser } = useAuth()
  const [rulesOpen, setRulesOpen] = useState(false)
  const [leaderboardOpen, setLeaderboardOpen] = useState(false)

  const status = useMemo(
    () => (challenge ? getChallengeStatus(challenge) : null),
    [challenge]
  )

  // While the challenge is running the chips show today's progress; before
  // and after it they show progress over the whole challenge.
  const progress = useMemo(() => {
    if (!challenge || !status) return []
    const itemIds = new Set(challenge.challenges.map((item) => item.id))
    const todayKey = getTodayKey()
    const todayOnly = status.phase === 'active'
    const total = todayOnly ? itemIds.size : itemIds.size * status.totalDays

    return participants
      .map((participant) => ({
        participant,
        isYou: participant.uid === currentUser?.uid,
        total,
        done: completions.filter(
          (c) =>
            c.completed &&
            c.userId === participant.uid &&
            itemIds.has(c.itemId) &&
            (!todayOnly || c.day === todayKey)
        ).length
      }))
      .sort((a, b) => Number(b.isYou) - Number(a.isYou))
  }, [challenge, status, participants, completions, currentUser])

  if (!challenge || !status) return null

  // Reminders are only offered to participants of a challenge that hasn't ended
  const ONE_DAY = 24 * 60 * 60 * 1000
  const canUseReminders =
    !!challenge.id &&
    !!currentUser &&
    challenge.participants.includes(currentUser.uid) &&
    Date.now() < challenge.endDate + ONE_DAY

  return (
    <div className="shrink-0 px-4 pb-3 pt-2">
      <div className="flex items-center">
        <Link
          to="/"
          className={`${iconButtonClass} -ml-2`}
          title="Your challenges"
          aria-label="Back to your challenges"
        >
          <ChevronLeft size={22} />
        </Link>
        <h1 className="line-clamp-2 min-w-0 flex-1 break-words font-display text-2xl font-bold leading-7 tracking-tight">
          {challenge.title}
        </h1>
        <div className="-mr-2 flex shrink-0 items-center">
          {challenge.createdBy === currentUser?.uid && (
            <button
              onClick={copyInviteLinkHandler}
              className={iconButtonClass}
              title="Copy invite link"
              aria-label="Copy invite link"
            >
              {copied ? <CheckCircle size={20} /> : <Copy size={20} />}
            </button>
          )}
          <button
            onClick={() => setRulesOpen(true)}
            className={iconButtonClass}
            title="View challenge rules"
            aria-label="View challenge rules"
          >
            <Info size={20} />
          </button>
          <button
            onClick={() => setLeaderboardOpen(true)}
            className={iconButtonClass}
            title="View leaderboard"
            aria-label="View leaderboard"
          >
            <Award size={20} />
          </button>
          {canUseReminders && challenge.id && (
            <ReminderToggle challengeId={challenge.id} />
          )}
        </div>
      </div>

      <div className="mt-1 flex items-center gap-3">
        <span className="shrink-0 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
          {getStatusLabel(status)}
        </span>
        <DayStrip status={status} />
      </div>

      <ul className="-mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4">
        {status.phase === 'active' && (
          <li className="shrink-0 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Today
          </li>
        )}
        {progress.map(({ participant, isYou, done, total }) => (
          <li
            key={participant.uid}
            className="flex shrink-0 items-center gap-2 rounded-full border bg-white py-1 pl-1.5 pr-3 text-sm dark:border-gray-800 dark:bg-gray-850"
            title={
              status.phase === 'active'
                ? `${done} of ${total} done today`
                : `${done} of ${total} done`
            }
          >
            <ProgressRing
              value={total > 0 ? done / total : 0}
              color={participant.color}
            />
            <span className="max-w-36 truncate font-medium">
              {isYou ? 'You' : participant.displayName}
            </span>
            {status.phase !== 'upcoming' && (
              <span className="tabular-nums text-gray-500 dark:text-gray-400">
                {status.phase === 'active'
                  ? `${done}/${total}`
                  : `${total > 0 ? Math.round((done / total) * 100) : 0}%`}
              </span>
            )}
          </li>
        ))}
      </ul>

      <Dialog
        isOpen={rulesOpen}
        onClose={() => setRulesOpen(false)}
        title="Challenge Rules"
      >
        <ChallengeRules />
      </Dialog>

      <Dialog
        isOpen={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        title="Leaderboard"
      >
        <Leaderboard />
      </Dialog>
    </div>
  )
}
