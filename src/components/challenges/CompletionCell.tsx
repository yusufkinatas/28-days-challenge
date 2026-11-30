import { Check } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { ChallengeItem, UserProfile } from '../../types'
import { getContrastColor } from '../../utils/challengeDays'
import {
  getRandomMotivationalMessage,
  playSuccessSound
} from '../../utils/notifications'
import { useChallengeContext } from './ChallengeContext'

// Width of one participant's slot in a cell, in pixels. Your own slot is a
// little wider than the others.
const OWN_SLOT = 24
const OTHER_SLOT = 20
const SLOT_GAP = 2
const CELL_PADDING = 10

/** Narrowest a habit column can be while still fitting every participant. */
export const getCellMinWidth = (participantCount: number) =>
  OWN_SLOT +
  Math.max(participantCount - 1, 0) * (OTHER_SLOT + SLOT_GAP) +
  CELL_PADDING

export const completionKey = (day: string, itemId: string, userId: string) =>
  `${day}|${itemId}|${userId}`

type CompletionCellProps = {
  dateStr: string
  /** Human readable day, for screen readers */
  dayLabel: string
  item: ChallengeItem
  /** `open` days (today and yesterday) can be checked off */
  state: 'open' | 'past' | 'future'
  /** Participants in display order, the current user first */
  participants: UserProfile[]
  completedKeys: Set<string>
}

export function CompletionCell({
  dateStr,
  dayLabel,
  item,
  state,
  participants,
  completedKeys
}: CompletionCellProps) {
  const { toggleCompletionHandler } = useChallengeContext()
  const { currentUser } = useAuth()
  const { addToast } = useToast()
  const [pending, setPending] = useState(false)
  const [justCompleted, setJustCompleted] = useState(false)

  // Nothing to show yet for days that haven't happened
  if (state === 'future') return null

  const isCompleted = (userId: string) =>
    completedKeys.has(completionKey(dateStr, item.id, userId))

  const isParticipant =
    !!currentUser && participants.some((p) => p.uid === currentUser.uid)
  const canToggle = state === 'open' && isParticipant
  const ownCompleted = !!currentUser && isCompleted(currentUser.uid)

  const handleToggleCompletion = async () => {
    if (!canToggle || pending) return

    // Get current completion status
    const currentlyCompleted = ownCompleted

    // Toggle completion
    setPending(true)
    try {
      await toggleCompletionHandler(dateStr, item.id)
    } finally {
      setPending(false)
    }
    setJustCompleted(!currentlyCompleted)

    // Only show message and play sound when marking as completed (not when uncompleting)
    if (!currentlyCompleted) {
      // Play success sound
      playSuccessSound()

      // Show motivational message
      const message = getRandomMotivationalMessage()
      addToast(message, 'success', 3000)
    }
  }

  const stamps = participants.map((participant) => {
    const isOwn = participant.uid === currentUser?.uid
    const completed = isCompleted(participant.uid)
    const slotWidth = isOwn ? OWN_SLOT : OTHER_SLOT

    let stamp: React.ReactNode
    if (state === 'past') {
      // History: a solid stamp for a done habit, a faint dot for a missed one
      stamp = completed ? (
        <span
          className="size-3.5 rounded-[4px]"
          style={{ backgroundColor: participant.color }}
        />
      ) : (
        <span className="size-1 rounded-full bg-gray-300 dark:bg-gray-700" />
      )
    } else if (isOwn) {
      stamp = (
        <span
          className={`flex size-6 items-center justify-center rounded-[7px] border-2 transition-colors ${
            pending ? 'opacity-50' : ''
          } ${
            completed && justCompleted
              ? 'animate-stamp-pop motion-reduce:animate-none'
              : ''
          }`}
          style={{
            borderColor: participant.color,
            backgroundColor: completed ? participant.color : 'transparent'
          }}
        >
          {completed && (
            <Check
              className="size-4"
              strokeWidth={3}
              style={{ color: getContrastColor(participant.color) }}
            />
          )}
        </span>
      )
    } else {
      stamp = completed ? (
        <span
          className="flex size-[18px] items-center justify-center rounded-[5px]"
          style={{ backgroundColor: participant.color }}
        >
          <Check
            className="size-3"
            strokeWidth={3.5}
            style={{ color: getContrastColor(participant.color) }}
          />
        </span>
      ) : (
        <span
          className="size-[18px] rounded-[5px] border-[1.5px] opacity-50"
          style={{ borderColor: participant.color }}
        />
      )
    }

    return (
      <span
        key={participant.uid}
        className="flex h-6 shrink-0 items-center justify-center"
        style={{ width: slotWidth }}
        title={
          isOwn
            ? undefined
            : `${participant.displayName}: ${completed ? 'done' : 'not done'}`
        }
      >
        {stamp}
      </span>
    )
  })

  const rowClass = 'flex size-full items-center justify-center'
  const rowStyle = { gap: SLOT_GAP, padding: `0 ${CELL_PADDING / 2}px` }

  // The whole cell is the tap target for your own checkbox
  if (canToggle) {
    return (
      <button
        type="button"
        onClick={handleToggleCompletion}
        aria-pressed={ownCompleted}
        aria-label={`${item.label}, ${dayLabel}`}
        aria-busy={pending}
        className={`${rowClass} focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-indigo-500 active:bg-gray-950/5 dark:active:bg-white/5`}
        style={rowStyle}
      >
        {stamps}
      </button>
    )
  }

  return (
    <div className={rowClass} style={rowStyle}>
      {stamps}
    </div>
  )
}
