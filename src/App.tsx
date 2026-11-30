import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  Link,
  useLocation,
  useParams,
  useNavigate
} from 'react-router-dom'
import { ChallengeList } from './components/challenges/ChallengeList'
import { CreateChallengeForm } from './components/challenges/CreateChallengeForm'
import { ChallengeTracker } from './components/challenges/ChallengeTracker'
import { EditChallengeForm } from './components/challenges/EditChallengeForm'
import { JoinChallenge } from './components/challenges/JoinChallenge'
import { UserProfileEditor } from './components/profile/UserProfileEditor'
import { AuthTabs } from './components/auth/AuthTabs'
import { AuthProvider, useAuth } from './context/AuthContext'
import { User, LogOut, Clock } from 'lucide-react'
import { useEffect } from 'react'
import { ThemeProvider } from './context/ThemeContext'
import { ThemeToggle } from './components/ui/ThemeToggle'
import { AppActivityTracker } from './components/AppActivityTracker'
import { removeDeviceToken } from './firebase/reminders'
import { iconButtonClass } from './components/ui/iconButton'

// Layout with navigation
// `fullHeight` pins the layout to the viewport so the page itself never
// scrolls; the page content is expected to provide its own scroll area.
function Layout({
  children,
  fullHeight = false
}: {
  children: React.ReactNode
  fullHeight?: boolean
}) {
  const { currentUser, logout } = useAuth()
  const location = useLocation()

  const handleLogout = async () => {
    try {
      await removeDeviceToken().catch((err) =>
        console.error('Failed to remove push token', err)
      )
      await logout()
    } catch (error) {
      console.error('Failed to log out', error)
    }
  }

  // Function to get the page title based on the current route
  const getPageTitle = () => {
    const path = location.pathname

    if (path === '/') return 'Dashboard'
    if (path === '/profile') return 'My Profile'
    if (path === '/challenges/new') return 'Create Challenge'
    if (path.startsWith('/challenges/')) return 'Challenge Details'
    if (path.startsWith('/join/')) return 'Join Challenge'

    return ''
  }

  const path = location.pathname
  const isChallengeDetailsPage = path.startsWith('/challenges/')
  const pageTitle = getPageTitle()

  return (
    <div
      className={`min-h-screen bg-gray-50 text-gray-900 dark:bg-gray-900 dark:text-gray-100 ${
        fullHeight ? 'tall:flex tall:h-dvh tall:min-h-0 tall:flex-col' : ''
      }`}
    >
      <header className="shrink-0 border-b bg-white dark:border-gray-800 dark:bg-gray-900">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 pl-4 pr-2 sm:pr-4">
          <Link
            to="/"
            className="flex items-center gap-2 rounded-lg font-display text-lg font-bold tracking-tight focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-500"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-5 text-indigo-600 dark:text-indigo-400"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="12"
                r="9.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
              />
            </svg>
            <span>28 Days</span>
          </Link>

          <div className="flex items-center gap-1">
            <ThemeToggle />
            {currentUser && (
              <>
                <Link
                  to="/profile"
                  className={`${iconButtonClass} sm:w-auto sm:gap-2 sm:px-3`}
                  title="My Profile"
                  aria-label="My Profile"
                >
                  <User size={18} />
                  <span className="hidden text-sm font-medium sm:inline">
                    My Profile
                  </span>
                </Link>
                <button
                  onClick={handleLogout}
                  className={iconButtonClass}
                  title="Log out"
                  aria-label="Log out"
                >
                  <LogOut size={18} />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main
        className={
          fullHeight
            ? 'mx-auto w-full max-w-5xl tall:flex tall:min-h-0 tall:flex-1 tall:flex-col'
            : 'mx-auto w-full max-w-5xl p-4'
        }
      >
        {!isChallengeDetailsPage &&
          path !== '/' &&
          currentUser &&
          pageTitle && (
            <div className="mb-6 flex items-center">
              <Link
                to="/"
                className="text-sm text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300"
              >
                Home
              </Link>
              <span className="mx-2 text-gray-400 dark:text-gray-500">/</span>
              <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
                {pageTitle}
              </span>
            </div>
          )}
        {children}
      </main>
    </div>
  )
}

// Protected route component
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { currentUser, loading } = useAuth()
  const location = useLocation()

  // Save join challenge link to localStorage
  useEffect(() => {
    const path = location.pathname
    if (path.startsWith('/join/') && !currentUser) {
      const challengeId = path.split('/join/')[1]
      if (challengeId) {
        const fullUrl = `${window.location.origin}/join/${challengeId}`
        localStorage.setItem('challengeInviteLink', fullUrl)
      }
    }
  }, [location.pathname, currentUser])

  if (loading) {
    return <div className="py-12 text-center">Loading...</div>
  }

  if (!currentUser) {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

// Add this component before the App component
function PublicJoinChallenge() {
  const { challengeId } = useParams<{ challengeId: string }>()
  const { currentUser } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    // If there's a challengeId, save it to localStorage
    if (challengeId) {
      const fullUrl = `${window.location.origin}/join/${challengeId}`
      localStorage.setItem('challengeInviteLink', fullUrl)
    }

    // If user is logged in, redirect to the protected join page
    if (currentUser) {
      navigate(`/protected-join/${challengeId}`)
    } else {
      // Otherwise redirect to login
      navigate('/login')
    }
  }, [challengeId, currentUser, navigate])

  return (
    <div className="py-8 text-center">
      <Clock className="mx-auto mb-4 size-12 animate-pulse text-indigo-600 dark:text-indigo-400" />
      <p>Processing your invitation...</p>
    </div>
  )
}

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppActivityTracker />
        <Router>
          <Routes>
            <Route
              path="/login"
              element={
                <Layout>
                  <AuthTabs />
                </Layout>
              }
            />

            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Layout>
                    <ChallengeList />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <Layout>
                    <UserProfileEditor />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/challenges/new"
              element={
                <ProtectedRoute>
                  <Layout>
                    <CreateChallengeForm />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/challenges/:challengeId"
              element={
                <ProtectedRoute>
                  <Layout fullHeight>
                    <ChallengeTracker />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/challenges/:challengeId/edit"
              element={
                <ProtectedRoute>
                  <Layout>
                    <EditChallengeForm />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/join/:challengeId"
              element={<PublicJoinChallenge />}
            />

            <Route
              path="/protected-join/:challengeId"
              element={
                <ProtectedRoute>
                  <Layout>
                    <JoinChallenge />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Router>
      </AuthProvider>
    </ThemeProvider>
  )
}

export default App
