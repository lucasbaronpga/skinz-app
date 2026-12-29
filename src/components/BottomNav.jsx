import { ClipboardList, Home, Plus, Trophy, User } from "lucide-react"
import { NavLink } from "react-router-dom"
import cn from "../ui/cn.js"
import "./BottomNav.css"

const NAV_ITEMS = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/matches", label: "Runden", icon: ClipboardList },
  { to: "/round", label: "Neue Runde", compactLabel: "Neu", icon: Plus, primary: true },
  { to: "/leaderboard", label: "Leaderboard", compactLabel: "Rang", icon: Trophy },
  { to: "/profile", label: "Profil", icon: User },
]

/**
 * Schwebende Glas-Leiste im Stil der PGA-Tour-App: Outline-Icons, kleine
 * Beschriftung, der aktive Tab liegt auf einer grauen Fläche. Die Mitte ist
 * der Einstieg in eine neue Runde. Der aktive Tab wechselt ohne Animation.
 */
export default function BottomNav() {
  return (
    <nav
      aria-label="Hauptnavigation"
      className="bottom-nav pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex justify-center px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
    >
      <div className="nav-glass pointer-events-auto grid w-full max-w-[26rem] grid-cols-5 items-stretch rounded-full p-1.5">
        {NAV_ITEMS.map(({ to, label, compactLabel, icon: Icon, end, primary }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-label={label}
            className={({ isActive }) =>
              cn(
                "bottom-nav__item flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 rounded-full px-0.5 py-2 outline-none focus-visible:ring-4 focus-visible:ring-[rgb(var(--fw))]",
                isActive && "bg-fill"
              )
            }
          >
            {({ isActive }) => (
              <>
                {primary ? (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-page">
                    <Icon size={16} strokeWidth={2.6} aria-hidden="true" />
                  </span>
                ) : (
                  <Icon
                    size={24}
                    strokeWidth={1.7}
                    aria-hidden="true"
                    className={isActive ? "text-ink" : "text-ink-soft"}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={cn(
                    "max-w-full truncate text-[11px] font-semibold leading-none tracking-[-0.01em]",
                    compactLabel && "bottom-nav__label--full",
                    isActive ? "text-ink" : "text-ink-soft"
                  )}
                >
                  {label}
                </span>
                {compactLabel && (
                  <span
                    aria-hidden="true"
                    className="bottom-nav__label--compact max-w-full truncate text-[11px] font-semibold leading-none tracking-[-0.01em]"
                  >
                    {compactLabel}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
