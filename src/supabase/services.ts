import {
  ChallengeItem,
  CompletionRecord,
  FirebaseChallenge,
  UserProfile
} from '../types'
import { getCurrentUserId, requireUserId, supabase } from './config'

// Rows as they are stored (snake_case) and the shapes the app works with.
type ChallengeRow = {
  id: string
  title: string
  created_by: string
  created_at: number
  start_date: number
  end_date: number
  participants: string[]
  challenges: ChallengeItem[]
}

type CompletionRow = {
  id: string
  challenge_id: string
  user_id: string
  day: string
  item_id: string
  completed: boolean
  completed_at: number
}

type ProfileRow = {
  id: string
  display_name: string
  email: string
  color: string
}

const toChallenge = (row: ChallengeRow): FirebaseChallenge => ({
  id: row.id,
  title: row.title,
  createdBy: row.created_by,
  createdAt: Number(row.created_at),
  startDate: Number(row.start_date),
  endDate: Number(row.end_date),
  participants: row.participants ?? [],
  challenges: row.challenges ?? []
})

const toCompletion = (row: CompletionRow): CompletionRecord => ({
  id: row.id,
  challengeId: row.challenge_id,
  userId: row.user_id,
  day: row.day,
  itemId: row.item_id,
  completed: row.completed,
  completedAt: Number(row.completed_at)
})

const toProfile = (row: ProfileRow): UserProfile => ({
  uid: row.id,
  displayName: row.display_name,
  email: row.email,
  color: row.color
})

// Get all challenges for the current user
export const getUserChallenges = async () => {
  const uid = await getCurrentUserId()
  if (!uid) return []

  const { data, error } = await supabase
    .from('challenges')
    .select('*')
    .contains('participants', [uid])
  if (error) throw error
  return (data as ChallengeRow[]).map(toChallenge)
}

// Get challenges created by the current user
export const getCreatedChallenges = async () => {
  const uid = await getCurrentUserId()
  if (!uid) return []

  const { data, error } = await supabase
    .from('challenges')
    .select('*')
    .eq('created_by', uid)
  if (error) throw error
  return (data as ChallengeRow[]).map(toChallenge)
}

// Get a specific challenge by ID (anyone signed in who has the link)
export const getChallenge = async (challengeId: string) => {
  const { data, error } = await supabase.rpc('get_challenge', {
    p_id: challengeId
  })
  if (error) throw error
  const row = (data as ChallengeRow[] | null)?.[0]
  return row ? toChallenge(row) : null
}

// Create a new challenge
export const createChallenge = async (
  challengeData: Omit<FirebaseChallenge, 'id' | 'createdAt'>
) => {
  const uid = await requireUserId()

  const { data, error } = await supabase
    .from('challenges')
    .insert({
      title: challengeData.title,
      created_by: uid,
      created_at: Date.now(),
      start_date: challengeData.startDate,
      end_date: challengeData.endDate,
      participants: [...new Set([uid, ...challengeData.participants])],
      challenges: challengeData.challenges
    })
    .select()
    .single()
  if (error) throw error
  return toChallenge(data as ChallengeRow)
}

// Update a challenge
export const updateChallenge = async (
  challengeId: string,
  data: Partial<FirebaseChallenge>
) => {
  await requireUserId()

  const patch: Partial<ChallengeRow> = {}
  if (data.title !== undefined) patch.title = data.title
  if (data.startDate !== undefined) patch.start_date = data.startDate
  if (data.endDate !== undefined) patch.end_date = data.endDate
  if (data.participants !== undefined) patch.participants = data.participants
  if (data.challenges !== undefined) patch.challenges = data.challenges

  const { error } = await supabase
    .from('challenges')
    .update(patch)
    .eq('id', challengeId)
  if (error) throw error

  return getChallenge(challengeId)
}

// Add a participant to a challenge
export const addParticipantToChallenge = async (
  challengeId: string,
  participantId: string
) => {
  const uid = await requireUserId()
  const challenge = await getChallenge(challengeId)

  if (!challenge) throw new Error('Challenge not found')

  // Allow users to add themselves to a challenge
  // Or allow the challenge creator to add participants
  if (participantId !== uid && challenge.createdBy !== uid) {
    throw new Error('Not authorized')
  }

  // Check if participant is already in the challenge
  if (challenge.participants.includes(participantId)) {
    throw new Error('User is already a participant in this challenge')
  }

  if (participantId === uid) {
    const { error } = await supabase.rpc('join_challenge', {
      p_id: challengeId
    })
    if (error) throw error
  } else {
    const { error } = await supabase
      .from('challenges')
      .update({ participants: [...challenge.participants, participantId] })
      .eq('id', challengeId)
    if (error) throw error
  }

  return getChallenge(challengeId)
}

// Remove a participant from a challenge
export const removeParticipantFromChallenge = async (
  challengeId: string,
  participantId: string
) => {
  const uid = await requireUserId()
  const challenge = await getChallenge(challengeId)

  if (!challenge) throw new Error('Challenge not found')
  if (challenge.createdBy !== uid) throw new Error('Not authorized')

  const { error } = await supabase
    .from('challenges')
    .update({
      participants: challenge.participants.filter((id) => id !== participantId)
    })
    .eq('id', challengeId)
  if (error) throw error

  return getChallenge(challengeId)
}

// Delete a challenge
export const deleteChallenge = async (challengeId: string) => {
  const uid = await requireUserId()
  const challenge = await getChallenge(challengeId)

  if (!challenge) throw new Error('Challenge not found')
  if (challenge.createdBy !== uid) throw new Error('Not authorized')

  const { error } = await supabase
    .from('challenges')
    .delete()
    .eq('id', challengeId)
  if (error) throw error

  return true
}

// Get completions for a specific challenge and user
export const getChallengeCompletions = async (
  challengeId: string,
  userId: string
) => {
  const { data, error } = await supabase
    .from('completions')
    .select('*')
    .eq('challenge_id', challengeId)
    .eq('user_id', userId)
  if (error) throw error
  return (data as CompletionRow[]).map(toCompletion)
}

// Toggle completion status (one atomic call in the database)
export const toggleCompletion = async (
  data: Omit<CompletionRecord, 'id' | 'completedAt'>
) => {
  await requireUserId()

  const { data: rows, error } = await supabase.rpc('toggle_completion', {
    p_challenge: data.challengeId,
    p_day: data.day,
    p_item: data.itemId
  })
  if (error) throw error
  const row = (rows as CompletionRow[] | null)?.[0]
  if (!row) throw new Error('Failed to update completion')
  return toCompletion(row)
}

// Get user profile
export const getUserProfile = async (userId: string) => {
  const { data, error } = await supabase.rpc('get_profiles', {
    p_ids: [userId]
  })
  if (error) throw error
  const row = (data as ProfileRow[] | null)?.[0]
  if (row) return toProfile(row)

  // A profile is created with the account; this only covers a missing row.
  const { data: sessionData } = await supabase.auth.getSession()
  const user = sessionData.session?.user
  if (user && userId === user.id) {
    const defaultProfile: UserProfile = {
      uid: userId,
      displayName: user.email?.split('@')[0] || 'User',
      email: user.email || '',
      color: getRandomColor()
    }

    const { error: insertError } = await supabase.from('profiles').insert({
      id: userId,
      display_name: defaultProfile.displayName,
      email: defaultProfile.email,
      color: defaultProfile.color
    })
    if (insertError) throw insertError

    return defaultProfile
  }

  return null
}

// Get multiple user profiles
export const getUserProfiles = async (userIds: string[]) => {
  const uniqueUserIds = [...new Set(userIds)]
  if (uniqueUserIds.length === 0) return []

  const { data, error } = await supabase.rpc('get_profiles', {
    p_ids: uniqueUserIds
  })
  if (error) throw error

  // Keep the order of the ids that were asked for
  const byId = new Map((data as ProfileRow[]).map((row) => [row.id, row]))
  return uniqueUserIds
    .map((id) => byId.get(id))
    .filter((row): row is ProfileRow => !!row)
    .map(toProfile)
}

// Update user profile
export const updateUserProfile = async (profile: Partial<UserProfile>) => {
  const uid = await requireUserId()

  const patch: Partial<ProfileRow> = {}
  if (profile.displayName !== undefined)
    patch.display_name = profile.displayName
  if (profile.color !== undefined) patch.color = profile.color

  const { error } = await supabase.from('profiles').update(patch).eq('id', uid)
  if (error) throw error

  return getUserProfile(uid)
}

// Helper function to generate a random color
function getRandomColor() {
  const colors = [
    '#4f46e5', // indigo
    '#ef4444', // red
    '#16a34a', // green
    '#f59e0b', // amber
    '#06b6d4', // cyan
    '#8b5cf6', // violet
    '#ec4899', // pink
    '#6366f1', // blue
    '#f97316', // orange
    '#14b8a6' // teal
  ]

  return colors[Math.floor(Math.random() * colors.length)]
}
