import { createClient } from '@supabase/supabase-js'

// The project URL and the publishable key are meant to ship in the browser:
// row level security in the database decides what a signed-in user can do.
const supabaseUrl = 'https://slwpdxqfyphjazrgncrp.supabase.co'
const supabasePublishableKey = 'sb_publishable_PLncDY3h9EJNjnT6IsmHgA_yNFmuAa_'

export const supabase = createClient(supabaseUrl, supabasePublishableKey)

/** Id of the signed-in user, or null. */
export const getCurrentUserId = async () => {
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

/** Id of the signed-in user; throws when nobody is signed in. */
export const requireUserId = async () => {
  const uid = await getCurrentUserId()
  if (!uid) throw new Error('User not authenticated')
  return uid
}
