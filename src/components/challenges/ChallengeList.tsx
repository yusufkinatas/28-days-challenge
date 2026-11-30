import { useEffect, useState } from 'react'
import { getUserChallenges, deleteChallenge } from '../../firebase/services'
import { FirebaseChallenge } from '../../types'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { getChallengeStatus } from '../../utils/challengeDays'
import { iconButtonClass } from '../ui/iconButton'
import { DayStrip, getStatusLabel } from './DayStrip'

// When the app is launched on the dashboard (or the login page, which lands
// on the dashboard after signing in), jump straight into the active
// challenge. This only happens once per app launch so the dashboard stays
// reachable afterwards via the logo / back button.
const launchPath = window.location.pathname
let shouldAutoOpenActiveChallenge =
  launchPath === '/' || launchPath === '/login'

const primaryButtonClass =
  'inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500'

export function ChallengeList() {
  const [challenges, setChallenges] = useState<FirebaseChallenge[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deleteLoading, setDeleteLoading] = useState<string | null>(null)
  const { currentUser } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    const fetchChallenges = async () => {
      try {
        setLoading(true)
        const userChallenges = await getUserChallenges()

        if (shouldAutoOpenActiveChallenge) {
          shouldAutoOpenActiveChallenge = false
          // If several are active, open the most recently started one
          const activeChallenge = userChallenges
            .filter(
              (challenge) =>
                challenge.id && getChallengeStatus(challenge).phase === 'active'
            )
            .sort((a, b) => b.startDate - a.startDate)[0]

          if (activeChallenge) {
            navigate(`/challenges/${activeChallenge.id}`)
            return
          }
        }

        // Newest first
        setChallenges(
          [...userChallenges].sort((a, b) => b.startDate - a.startDate)
        )
      } catch (err) {
        console.error('Error fetching challenges:', err)
        setError('Failed to load challenges')
      } finally {
        setLoading(false)
      }
    }

    fetchChallenges()
  }, [navigate])

  const handleDeleteChallenge = async (
    e: React.MouseEvent,
    challengeId: string
  ) => {
    e.preventDefault()
    e.stopPropagation()

    if (confirm('Are you sure you want to delete this challenge?')) {
      try {
        setDeleteLoading(challengeId)
        await deleteChallenge(challengeId)
        setChallenges((prev) => prev.filter((c) => c.id !== challengeId))
      } catch (error) {
        console.error('Failed to delete challenge:', error)
      } finally {
        setDeleteLoading(null)
      }
    }
  }

  const handleEditClick = (e: React.MouseEvent, challengeId: string) => {
    e.preventDefault()
    e.stopPropagation()
    navigate(`/challenges/${challengeId}/edit`)
  }

  if (loading) {
    return <div className="py-8 text-center">Loading challenges...</div>
  }

  if (error) {
    return (
      <div className="rounded border border-red-400 bg-red-100 px-4 py-3 text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
        {error}
      </div>
    )
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold tracking-tight">
          Your challenges
        </h2>
        <Link to="/challenges/new" className={primaryButtonClass}>
          <Plus size={18} />
          <span>New challenge</span>
        </Link>
      </div>

      {challenges.length === 0 ? (
        <div className="rounded-2xl border border-dashed px-4 py-12 text-center dark:border-gray-700">
          <p className="mb-4 text-gray-600 dark:text-gray-300">
            You do not have any challenges yet.
          </p>
          <Link to="/challenges/new" className={primaryButtonClass}>
            <Plus size={18} />
            <span>Create your first challenge</span>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {challenges.map((challenge) => {
            const status = getChallengeStatus(challenge)
            const isOwner =
              challenge.createdBy === currentUser?.uid && !!challenge.id

            return (
              <Link
                key={challenge.id}
                to={`/challenges/${challenge.id}`}
                className="group block rounded-2xl border bg-white p-5 transition hover:border-gray-300 hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:border-gray-800 dark:bg-gray-850 dark:hover:border-gray-700"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span
                      className={`text-xs font-semibold uppercase tracking-wider ${
                        status.phase === 'active'
                          ? 'text-indigo-600 dark:text-indigo-400'
                          : 'text-gray-500 dark:text-gray-400'
                      }`}
                    >
                      {getStatusLabel(status)}
                    </span>
                    <h3 className="mt-0.5 truncate font-display text-xl font-bold tracking-tight">
                      {challenge.title}
                    </h3>
                  </div>

                  {isOwner && (
                    <div className="-mr-2 -mt-1.5 flex shrink-0 items-center">
                      <button
                        onClick={(e) =>
                          handleEditClick(e, challenge.id as string)
                        }
                        className={iconButtonClass}
                        title="Edit challenge"
                        aria-label="Edit challenge"
                      >
                        <Pencil size={18} />
                      </button>
                      <button
                        onClick={(e) =>
                          handleDeleteChallenge(e, challenge.id as string)
                        }
                        className={`${iconButtonClass} hover:!text-red-600 dark:hover:!text-red-400`}
                        title="Delete challenge"
                        aria-label="Delete challenge"
                        disabled={deleteLoading === challenge.id}
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  )}
                </div>

                <div
                  className="mt-3 flex gap-1.5 overflow-hidden text-xl leading-7"
                  aria-hidden="true"
                >
                  {challenge.challenges.map((item) => (
                    <span key={item.id} className="shrink-0">
                      {item.icon}
                    </span>
                  ))}
                </div>

                <div className="mt-4 flex">
                  <DayStrip status={status} />
                </div>

                <div className="mt-3 flex justify-between gap-3 text-sm text-gray-500 dark:text-gray-400">
                  <span>
                    {new Date(challenge.startDate).toLocaleDateString()} -{' '}
                    {new Date(challenge.endDate).toLocaleDateString()}
                  </span>
                  <span>
                    {challenge.participants.length}{' '}
                    {challenge.participants.length === 1
                      ? 'participant'
                      : 'participants'}
                  </span>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
