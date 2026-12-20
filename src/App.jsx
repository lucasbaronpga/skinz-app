import { Suspense, lazy, useEffect } from "react"
import { motion, useReducedMotion } from "framer-motion"
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom"
import AdminUsersScreen from "./admin/AdminUsersScreen"
import AdminRoute from "./components/AdminRoute"
import AppBackground, { SharedBackgroundProvider } from "./components/AppBackground"
import BottomNav from "./components/BottomNav"
import OrientationGuard from "./components/OrientationGuard"
import { useAuth } from "./context/AuthContext"
import DeleteAccountScreen from "./pages/DeleteAccountScreen"
import FlightScreen from "./pages/FlightScreen"
import ForgotPasswordScreen from "./pages/ForgotPasswordScreen"
import HomeScreen from "./pages/HomeScreen"
import JoinScreen from "./pages/JoinScreen"
import LeaderboardScreen from "./pages/LeaderboardScreen"
import LiveScoringScreen from "./pages/LiveScoringScreen"
import LoginScreen from "./pages/LoginScreen"
import MatchArchiveScreen from "./pages/MatchArchiveScreen"
import MatchDetailsScreen from "./pages/MatchDetailsScreen"
import PlayerScreen from "./pages/PlayerScreen"
import PrivacyScreen from "./pages/PrivacyScreen"
import ProfileEditScreen from "./pages/ProfileEditScreen"
import ProfileScreen from "./pages/ProfileScreen"
import ResetPasswordScreen from "./pages/ResetPasswordScreen"
import RoundSetupScreen from "./pages/RoundSetupScreen"
import VerifyEmailScreen from "./pages/VerifyEmailScreen"
import { takePendingInvite } from "./utils/invite"

// Die Design-Galerie gibt es nur in der Entwicklung (npm run dev / vercel dev).
const DesignGallery = import.meta.env.DEV
  ? lazy(() => import("./pages/DesignGallery"))
  : null

const AUTH_PATHS = ["/login", "/forgot-password", "/reset-password", "/verify-email"]

const PUBLIC_ROUTES = [
  { path: "/forgot-password", element: <ForgotPasswordScreen /> },
  { path: "/reset-password", element: <ResetPasswordScreen /> },
  { path: "/verify-email", element: <VerifyEmailScreen /> },
  { path: "/join", element: <JoinScreen /> },
  { path: "/privacy", element: <PrivacyScreen /> },
]

const PROTECTED_ROUTES = [
  { path: "/", element: <HomeScreen /> },
  { path: "/round", element: <RoundSetupScreen /> },
  { path: "/flights/:id", element: <FlightScreen /> },
  { path: "/live", element: <LiveScoringScreen /> },
  { path: "/live/:id", element: <LiveScoringScreen /> },
  { path: "/matches", element: <MatchArchiveScreen /> },
  { path: "/matches/:id", element: <MatchDetailsScreen /> },
  { path: "/leaderboard", element: <LeaderboardScreen /> },
  { path: "/players/:id", element: <PlayerScreen /> },
  { path: "/profile", element: <ProfileScreen /> },
  { path: "/profile/edit", element: <ProfileEditScreen /> },
  { path: "/profile/delete", element: <DeleteAccountScreen /> },
]

// In der App gibt es nur die Benutzerverwaltung. Golfplätze und Matches pflegt die Admin-App am PC.
const ADMIN_ROUTES = [
  { path: "/admin", element: <Navigate to="/admin/users" replace /> },
  { path: "/admin/users", element: <AdminUsersScreen /> },
]

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  )
}

/** Öffnet eine gemerkte Einladung, sobald der Nutzer angemeldet ist. */
function usePendingInviteRedirect(isAuthenticated) {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (!isAuthenticated || location.pathname === "/join") return

    const token = takePendingInvite()

    if (token) navigate(`/join#token=${token}`, { replace: true })
  }, [isAuthenticated, location.pathname, navigate])
}

/** Springt beim Seitenwechsel nach oben, statt die Scroll-Position der alten Seite zu behalten. */
function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    const root = document.documentElement
    const previous = root.style.scrollBehavior

    // Das globale "scroll-behavior: smooth" würde sonst sichtbar nach oben scrollen.
    root.style.scrollBehavior = "auto"
    window.scrollTo(0, 0)
    root.style.scrollBehavior = previous
  }, [pathname])

  return null
}

function AppShell() {
  const location = useLocation()
  const { isAuthenticated, isLoading } = useAuth()
  const isDesignPreview = Boolean(DesignGallery) && location.pathname === "/design"
  const hideBottomNav =
    AUTH_PATHS.includes(location.pathname) ||
    location.pathname.startsWith("/live") ||
    location.pathname.startsWith("/admin")

  usePendingInviteRedirect(isAuthenticated)

  return (
    <SharedBackgroundProvider>
      <ScrollToTop />
      <OrientationGuard />
      {isLoading ? (
        <SplashScreen />
      ) : (
        <>
          <AppRoutes isAuthenticated={isAuthenticated} />
          {(isAuthenticated || isDesignPreview) && !hideBottomNav && <BottomNav />}
        </>
      )}
    </SharedBackgroundProvider>
  )
}

function AppRoutes({ isAuthenticated }) {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          isAuthenticated ? (
            <Navigate to="/" replace />
          ) : (
            <PageTransition>
              <LoginScreen />
            </PageTransition>
          )
        }
      />

      {PUBLIC_ROUTES.map(({ path, element }) => (
        <Route
          key={path}
          path={path}
          element={<PageTransition>{element}</PageTransition>}
        />
      ))}

      {DesignGallery && (
        <Route
          path="/design"
          element={
            <Suspense fallback={null}>
              <DesignGallery />
            </Suspense>
          }
        />
      )}

      {PROTECTED_ROUTES.map(({ path, element }) => (
        <Route
          key={path}
          path={path}
          element={
            <ProtectedRoute isAuthenticated={isAuthenticated}>
              <PageTransition>{element}</PageTransition>
            </ProtectedRoute>
          }
        />
      ))}

      {ADMIN_ROUTES.map(({ path, element }) => (
        <Route key={path} path={path} element={<AdminRoute>{element}</AdminRoute>} />
      ))}

      <Route
        path="*"
        element={<Navigate to={isAuthenticated ? "/" : "/login"} replace />}
      />
    </Routes>
  )
}

function ProtectedRoute({ children, isAuthenticated }) {
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return children
}

/**
 * Seitenwechsel: nur eine kurze Einblendung, ohne Warten auf die alte Seite und
 * ohne Verschiebung. Eine Verschiebung (transform) würde jedes position:fixed
 * darin (Speichern-Leiste, Dialoge) während der Animation falsch positionieren.
 * Der Schlüssel erzeugt die Seite bei jedem Wechsel neu.
 */
function PageTransition({ children }) {
  const { pathname } = useLocation()
  const reduceMotion = useReducedMotion()

  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.16, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  )
}

function SplashScreen() {
  const loadingDots = [0, 1, 2]

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden text-ink">
      <AppBackground />
      <div className="relative text-center">
        <div className="text-[10px] font-black uppercase tracking-[0.28em] text-emerald-700">
          Loading
        </div>
        <div className="mt-4 flex justify-center gap-2" aria-hidden="true">
          {loadingDots.map((dot) => (
            <motion.span
              key={dot}
              className="h-2.5 w-2.5 rounded-full bg-ink"
              animate={{ opacity: [0.25, 1, 0.25], y: [0, -5, 0] }}
              transition={{
                duration: 0.9,
                repeat: Infinity,
                delay: dot * 0.14,
              }}
            />
          ))}
        </div>
        <div className="mt-5 text-5xl font-black tracking-[-0.07em]">Skinz</div>
      </div>
    </div>
  )
}
