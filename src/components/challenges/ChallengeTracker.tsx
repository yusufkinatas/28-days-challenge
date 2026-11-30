import { ChallengeProvider, useChallengeContext } from './ChallengeContext'
import { ChallengeHeader } from './ChallengeHeader'
import { ChallengeTable } from './ChallengeTable'

function ChallengeContent() {
  const { loading, error, challenge } = useChallengeContext()

  if (loading) {
    return (
      <div className="px-4 py-12 text-center text-gray-500 dark:text-gray-400">
        Loading challenge...
      </div>
    )
  }

  if (error || !challenge) {
    return (
      <div className="m-4 rounded-lg border border-red-400 bg-red-100 px-4 py-3 text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
        {error || 'Failed to load challenge'}
      </div>
    )
  }

  return (
    <div className="tall:flex tall:min-h-0 tall:flex-1 tall:flex-col">
      <ChallengeHeader />
      <ChallengeTable />
    </div>
  )
}

export function ChallengeTracker() {
  return (
    <ChallengeProvider>
      <ChallengeContent />
    </ChallengeProvider>
  )
}
