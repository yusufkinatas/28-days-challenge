import { PlusCircle, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createChallenge } from '../../firebase/services'
import { ChallengeItem, FirebaseChallenge } from '../../types'

// Default emoji for new challenge items
const DEFAULT_EMOJI = '📖'

// Helper function to format date to YYYY-MM-DD for input[type="date"]
const formatDateForInput = (date: Date): string => {
  // Get UTC year, month, and day to avoid timezone issues
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0') // months are 0-based
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function CreateChallengeForm() {
  const navigate = useNavigate()

  const [title, setTitle] = useState('')
  const [startDate, setStartDate] = useState(formatDateForInput(new Date()))
  const [challengeLength, setChallengeLength] = useState(28)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  // Challenge items state
  const [challengeItems, setChallengeItems] = useState<ChallengeItem[]>([
    { id: '1', label: '', icon: DEFAULT_EMOJI }
  ])

  // Add new challenge item
  const addChallengeItem = () => {
    setChallengeItems([
      ...challengeItems,
      {
        id: Date.now().toString(),
        label: '',
        icon: DEFAULT_EMOJI
      }
    ])
  }

  // Remove challenge item
  const removeChallengeItem = (itemId: string) => {
    if (challengeItems.length <= 1) {
      setError('You need at least one challenge item')
      return
    }

    setChallengeItems(challengeItems.filter((item) => item.id !== itemId))
  }

  // Update challenge item field
  const updateChallengeItem = (
    itemId: string,
    field: keyof ChallengeItem,
    value: string
  ) => {
    setChallengeItems(
      challengeItems.map((item) =>
        item.id === itemId ? { ...item, [field]: value } : item
      )
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Validate form
    if (!title) {
      setError('Title is required')
      return
    }

    if (!startDate) {
      setError('Start date is required')
      return
    }

    if (challengeLength < 1) {
      setError('Challenge length must be at least 1 day')
      return
    }

    // Parse the start date and use UTC to avoid timezone issues
    const parsedStartDate = new Date(startDate + 'T00:00:00Z')
    // Store the timestamp in UTC
    const startTimestamp = parsedStartDate.getTime()

    // Calculate end date by adding challengeLength days to start date
    const endDate = new Date(startTimestamp)
    endDate.setUTCDate(endDate.getUTCDate() + challengeLength - 1) // -1 because the start day is included
    const endTimestamp = endDate.getTime()

    if (challengeItems.some((item) => !item.label)) {
      setError('All challenge items must have a label')
      return
    }

    try {
      setIsLoading(true)
      setError(null)

      const challengeData: Omit<FirebaseChallenge, 'id' | 'createdAt'> = {
        title,
        startDate: startTimestamp,
        endDate: endTimestamp,
        createdBy: '', // Will be set by the service
        participants: [], // Will be set by the service
        challenges: challengeItems
      }

      const newChallenge = await createChallenge(challengeData)
      navigate(`/challenges/${newChallenge.id}`)
    } catch (err) {
      console.error('Error creating challenge:', err)
      setError('Failed to create challenge')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h2 className="mb-6 text-2xl font-bold">Create New Challenge</h2>

      {error && (
        <div className="mb-4 rounded border border-red-400 bg-red-100 px-4 py-3 text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div>
          <label htmlFor="title" className="mb-1 block text-sm font-medium">
            Challenge Title
          </label>
          <input
            id="title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-md border px-3 py-2"
            placeholder="28 Days Challenge"
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="start-date"
              className="mb-1 block text-sm font-medium"
            >
              Start Date
            </label>
            <input
              id="start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-md border px-3 py-2"
              required
            />
          </div>

          <div>
            <label
              htmlFor="challenge-length"
              className="mb-1 block text-sm font-medium"
            >
              Challenge Length (days)
            </label>
            <input
              id="challenge-length"
              type="number"
              min="1"
              max="365"
              value={challengeLength}
              onChange={(e) => setChallengeLength(Number(e.target.value))}
              className="w-full rounded-md border px-3 py-2"
              required
            />
          </div>
        </div>

        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-lg font-semibold">Challenge Items</h3>
            <button
              type="button"
              onClick={addChallengeItem}
              className="flex items-center gap-1 text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300"
            >
              <PlusCircle size={18} />
              <span>Add Item</span>
            </button>
          </div>

          <div className="space-y-4">
            {challengeItems.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-4 rounded-md border p-4"
              >
                <div className="grow">
                  <div className="mb-3">
                    <label
                      htmlFor={`item-label-${item.id}`}
                      className="mb-1 block text-sm font-medium"
                    >
                      Item Label
                    </label>
                    <input
                      id={`item-label-${item.id}`}
                      type="text"
                      value={item.label}
                      onChange={(e) =>
                        updateChallengeItem(item.id, 'label', e.target.value)
                      }
                      className="w-full rounded-md border px-3 py-2"
                      placeholder="e.g., Drink Water"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`item-icon-${item.id}`}
                      className="mb-1 block text-sm font-medium"
                    >
                      Emoji
                    </label>
                    <input
                      id={`item-icon-${item.id}`}
                      type="text"
                      value={item.icon}
                      onChange={(e) =>
                        updateChallengeItem(item.id, 'icon', e.target.value)
                      }
                      className="w-full rounded-md border px-3 py-2"
                      placeholder="Add an emoji"
                    />
                  </div>

                  <div className="mt-3">
                    <label
                      htmlFor={`item-note-${item.id}`}
                      className="mb-1 block text-sm font-medium"
                    >
                      Note (Optional)
                    </label>
                    <input
                      id={`item-note-${item.id}`}
                      type="text"
                      value={item.note || ''}
                      onChange={(e) =>
                        updateChallengeItem(item.id, 'note', e.target.value)
                      }
                      className="w-full rounded-md border px-3 py-2"
                      placeholder="e.g., 2 liters per day"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => removeChallengeItem(item.id)}
                  className="p-1 text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                  aria-label="Remove item"
                >
                  <Trash2 size={20} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-4">
          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-md bg-indigo-600 px-4 py-3 text-white hover:bg-indigo-700 disabled:bg-indigo-300 dark:disabled:bg-indigo-900"
          >
            {isLoading ? 'Creating Challenge...' : 'Create Challenge'}
          </button>
        </div>
      </form>
    </div>
  )
}
