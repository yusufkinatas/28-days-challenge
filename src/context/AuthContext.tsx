import React, { createContext, useContext, useEffect, useState } from 'react'
import type { User as SupabaseUser } from '@supabase/supabase-js'
import { supabase } from '../supabase/config'
import { SetNewPassword } from '../components/auth/SetNewPassword'

/** The signed-in user, in the shape the app has always used. */
export interface AppUser {
  uid: string
  email: string | null
}

/** Sign-up worked, but the address has to be confirmed before signing in. */
export class EmailConfirmationRequired extends Error {}

interface AuthContextType {
  currentUser: AppUser | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string) => Promise<void>
  loginWithGoogle: () => Promise<void>
  resetPassword: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | null>(null)

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

const toAppUser = (user: SupabaseUser | null | undefined): AppUser | null =>
  user ? { uid: user.id, email: user.email ?? null } : null

// Where to land after Google sign-in: a stored invite, or the dashboard.
const afterSignInUrl = () => {
  const inviteLink = localStorage.getItem('challengeInviteLink')
  const challengeId = inviteLink?.split('/join/')[1]
  return challengeId
    ? `${window.location.origin}/protected-join/${challengeId}`
    : window.location.origin
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children
}) => {
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null)
  const [loading, setLoading] = useState(true)
  // True after the user followed a "reset password" link from their email
  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      const next = toAppUser(session?.user)
      // Keep the same object while the user is the same, so effects that
      // depend on it don't re-run on every token refresh.
      setCurrentUser((prev) =>
        prev && next && prev.uid === next.uid && prev.email === next.email
          ? prev
          : next
      )
      setLoading(false)
    })

    return () => data.subscription.unsubscribe()
  }, [])

  const register = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signUp({ email, password })
    if (error) throw error
    if (!data.session) {
      throw new EmailConfirmationRequired(
        'Check your email to confirm your account, then log in.'
      )
    }
    setCurrentUser(toAppUser(data.user))
  }

  const login = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    })
    if (error) throw error
    setCurrentUser(toAppUser(data.user))
  }

  const loginWithGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: afterSignInUrl() }
    })
    if (error) throw error
    // The browser is leaving for Google: never resolve, so callers don't
    // navigate in the meantime.
    await new Promise<void>(() => {})
  }

  const resetPassword = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin
    })
    if (error) throw error
  }

  const updatePassword = async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw error
    setRecovering(false)
  }

  const logout = async () => {
    const { error } = await supabase.auth.signOut()
    if (error) throw error
    setCurrentUser(null)
  }

  const value = {
    currentUser,
    loading,
    login,
    register,
    loginWithGoogle,
    resetPassword,
    updatePassword,
    logout
  }

  return (
    <AuthContext.Provider value={value}>
      {!loading && (recovering ? <SetNewPassword /> : children)}
    </AuthContext.Provider>
  )
}
