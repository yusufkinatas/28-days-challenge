import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { ChallengeItem } from '../../types'
import {
  formatDayMonth,
  getChallengeDays,
  getTodayKey
} from '../../utils/challengeDays'
import { Dialog } from '../ui/Dialog'
import { useChallengeContext } from './ChallengeContext'
import {
  CompletionCell,
  completionKey,
  getCellMinWidth
} from './CompletionCell'

// Width of the pinned date column, in pixels
const DATE_COLUMN_WIDTH = 52

const headCellClass =
  'sticky top-0 border-b bg-gray-50 dark:border-gray-800 dark:bg-gray-850'

export function ChallengeTable() {
  const { challenge, participants, completions } = useChallengeContext()
  const { currentUser } = useAuth()
  const todayRowRef = useRef<HTMLTableRowElement>(null)
  const [detailItem, setDetailItem] = useState<ChallengeItem | null>(null)

  useEffect(() => {
    // Scroll today's row into view after content has loaded
    if (todayRowRef.current) {
      todayRowRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      })
    }
  }, [])

  const days = useMemo(
    () => (challenge ? getChallengeDays(challenge) : []),
    [challenge]
  )

  const completedKeys = useMemo(
    () =>
      new Set(
        completions
          .filter((c) => c.completed)
          .map((c) => completionKey(c.day, c.itemId, c.userId))
      ),
    [completions]
  )

  // The current user always gets the first slot in a cell
  const orderedParticipants = useMemo(
    () =>
      [...participants].sort(
        (a, b) =>
          Number(b.uid === currentUser?.uid) -
          Number(a.uid === currentUser?.uid)
      ),
    [participants, currentUser]
  )

  if (!challenge) return null

  const todayKey = getTodayKey()
  const columnMinWidth = getCellMinWidth(orderedParticipants.length)

  // The table gets its own scroll area so a challenge with many columns
  // scrolls inside it instead of widening the whole page. On tall enough
  // viewports the area also scrolls vertically, which keeps the sticky table
  // header working. The date column stays pinned while scrolling sideways.
  return (
    <div className="overflow-auto overscroll-x-contain border-y bg-white dark:border-gray-800 dark:bg-gray-900 sm:mx-4 sm:mb-4 sm:rounded-xl sm:border tall:min-h-0 tall:flex-1">
      <table
        className="w-full table-fixed border-separate border-spacing-0"
        style={{
          minWidth:
            DATE_COLUMN_WIDTH + challenge.challenges.length * columnMinWidth
        }}
      >
        <thead>
          <tr>
            <th
              scope="col"
              style={{ width: DATE_COLUMN_WIDTH }}
              className={`${headCellClass} left-0 z-30 border-r px-1.5 pb-2 text-left align-bottom text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400`}
            >
              Day
            </th>
            {challenge.challenges.map((item) => (
              <th
                key={item.id}
                scope="col"
                className={`${headCellClass} z-20 border-l border-l-gray-100 p-0 align-top font-normal first:border-l-0 dark:border-l-gray-800 [&:nth-child(2)]:border-l-0`}
              >
                <button
                  type="button"
                  onClick={() => setDetailItem(item)}
                  className="flex w-full flex-col items-center gap-1 px-1 pb-2 pt-2.5 hover:bg-gray-100 focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-indigo-500 dark:hover:bg-gray-800"
                  title={item.label}
                >
                  <span className="text-xl leading-6" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="line-clamp-2 break-words text-[11px] font-medium leading-[13px] text-gray-500 dark:text-gray-400">
                    {item.label}
                  </span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((day, index) => {
            const { date, dateStr, isToday, isInteractive } = day
            const state = isInteractive
              ? 'open'
              : dateStr < todayKey
                ? 'past'
                : 'future'
            const weekday = date.toLocaleDateString('en-US', {
              weekday: 'short'
            })
            const dayLabel = isToday
              ? 'today'
              : `${weekday} ${formatDayMonth(date)}`
            const cellBorder = isToday
              ? 'border-indigo-200 dark:border-indigo-500/30'
              : 'dark:border-gray-800'

            return (
              <Fragment key={dateStr}>
                {index % 7 === 0 && (
                  <tr>
                    <th
                      scope="rowgroup"
                      colSpan={challenge.challenges.length + 1}
                      className="border-b bg-gray-50 p-0 text-left dark:border-gray-800 dark:bg-gray-850"
                    >
                      <span className="sticky left-0 inline-block px-1.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                        Week {index / 7 + 1}
                      </span>
                    </th>
                  </tr>
                )}
                <tr
                  ref={isToday ? todayRowRef : undefined}
                  className={
                    isToday ? 'bg-indigo-50 dark:bg-indigo-500/10' : ''
                  }
                >
                  <th
                    scope="row"
                    className={`sticky left-0 z-10 border-b border-r px-1.5 text-left font-normal ${cellBorder} ${
                      isToday
                        ? 'bg-indigo-600 text-white'
                        : `bg-white dark:bg-gray-900 ${
                            state === 'open'
                              ? ''
                              : 'text-gray-500 dark:text-gray-400'
                          }`
                    }`}
                  >
                    <span
                      className={`block text-[10px] font-semibold uppercase leading-3 tracking-wider ${
                        isToday ? 'text-indigo-100' : ''
                      }`}
                    >
                      {isToday ? 'Today' : weekday}
                    </span>
                    <span className="block text-sm font-semibold tabular-nums leading-5">
                      {formatDayMonth(date)}
                    </span>
                  </th>
                  {challenge.challenges.map((item) => (
                    <td
                      key={item.id}
                      className={`border-b border-l p-0 [&:nth-child(2)]:border-l-0 ${cellBorder} ${
                        isToday
                          ? ''
                          : 'border-l-gray-100 dark:border-l-gray-800/70'
                      } ${state === 'open' ? 'h-14' : 'h-11'}`}
                    >
                      <CompletionCell
                        dateStr={dateStr}
                        dayLabel={dayLabel}
                        item={item}
                        state={state}
                        participants={orderedParticipants}
                        completedKeys={completedKeys}
                      />
                    </td>
                  ))}
                </tr>
              </Fragment>
            )
          })}
        </tbody>
      </table>

      <Dialog
        isOpen={detailItem !== null}
        onClose={() => setDetailItem(null)}
        title={detailItem ? `${detailItem.icon} ${detailItem.label}` : ''}
      >
        <p className="text-gray-600 dark:text-gray-300">
          {detailItem?.note || 'No extra notes for this one.'}
        </p>
      </Dialog>
    </div>
  )
}
