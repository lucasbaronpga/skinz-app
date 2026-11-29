import { useCallback, useEffect, useMemo, useState } from "react"
import { ChevronDown, ChevronRight, Minus, Plus } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { SEGMENTS, getAvailableSegments, getSegmentLabel } from "../../lib/roundSegment.js"
import AppBackground from "../components/AppBackground"
import useCurrentLiveMatch from "../hooks/useCurrentLiveMatch"
import useGolfCourses from "../hooks/useGolfCourses"
import { Button, Card, Pill, ScreenHeader } from "../ui/index.js"
import cn from "../ui/cn.js"
import { apiRequest, getErrorMessage } from "../utils/api.js"
import { describeClub, getCourseOptionLabel, groupCoursesByClub } from "../utils/courses.js"
import { formatCents } from "../utils/format.js"
import { GAME_MODE_OPTIONS, getGameModeLabel } from "../utils/gameModes.js"
import {
  DEFAULT_OOZLE_CENTS,
  DEFAULT_STAKE_CENTS,
  canStepStake,
  stepStake,
} from "../utils/stake.js"

const UUID_PATTERN = /^[0-9a-f-]{36}$/i

const SEGMENT_LABELS = {
  [SEGMENTS.FULL]: "Alle 18 Löcher",
  [SEGMENTS.FRONT]: "Front Nine · Loch 1–9",
  [SEGMENTS.BACK]: "Back Nine · Loch 10–18",
}

function SectionTitle({ children, action }) {
  return (
    <div className="mb-3 mt-9 flex items-end justify-between gap-3">
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-mute">
        {children}
      </h2>
      {action}
    </div>
  )
}

/** Auswahlfeld im App-Stil (nativ, damit es auf dem iPhone das gewohnte Menü öffnet). */
function SelectField({ label, value, onChange, options }) {
  return (
    <label className="block">
      <span className="text-[13px] font-semibold text-ink-mute">{label}</span>
      <span className="relative mt-1.5 block">
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-12 w-full appearance-none rounded-2xl border border-line/15 bg-card pl-4 pr-11 text-[15px] font-semibold text-ink outline-none focus:border-fairway focus:ring-4 focus:ring-emerald-100"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink-mute"
        />
      </span>
    </label>
  )
}

function OptionRow({ selected, onClick, title, subtitle, trailing }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "flex w-full items-center justify-between gap-4 border-b border-line/10 px-4 py-4 text-left transition-colors last:border-b-0",
        selected && "bg-fill"
      )}
    >
      <span className="min-w-0">
        <span className="block text-[1.05rem] font-bold leading-tight tracking-[-0.02em] text-ink">
          {title}
        </span>
        {subtitle && (
          <span className="mt-1 block text-sm font-medium leading-snug text-ink-mute">{subtitle}</span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-3">
        {trailing}
        <span
          aria-hidden="true"
          className={cn(
            "flex h-5 w-5 items-center justify-center rounded-full border-2",
            selected ? "border-ink bg-ink" : "border-line/25"
          )}
        >
          {selected && <span className="h-2 w-2 rounded-full bg-page" />}
        </span>
      </span>
    </button>
  )
}

function Stepper({ label, valueCents, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-4">
      <div>
        <div className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-mute">{label}</div>
        <div className="mt-1 text-[2rem] font-bold leading-none tracking-[-0.04em] tabular-nums text-ink">
          {formatCents(valueCents)}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(stepStake(valueCents, -1))}
          disabled={!canStepStake(valueCents, -1)}
          aria-label={`${label} verringern`}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-fill text-ink transition active:scale-95 disabled:opacity-30"
        >
          <Minus size={20} strokeWidth={2.4} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onChange(stepStake(valueCents, 1))}
          disabled={!canStepStake(valueCents, 1)}
          aria-label={`${label} erhöhen`}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-ink text-page transition active:scale-95 disabled:opacity-30"
        >
          <Plus size={20} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-8 w-14 shrink-0 rounded-full transition-colors",
        checked ? "bg-fairway" : "bg-fill"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-1 top-1 h-6 w-6 rounded-full bg-white shadow transition-transform",
          checked && "translate-x-6"
        )}
      />
    </button>
  )
}

function FlightRow({ flight, onOpen }) {
  const accepted = flight.players.filter((player) => player.status === "accepted").length
  const scorer = flight.players.find((player) => player.isScorer)
  let statusPill = <Pill tone="positive">Zugesagt</Pill>

  if (flight.isExpired) statusPill = <Pill tone="negative">Abgelaufen</Pill>
  else if (flight.isScorer) statusPill = <Pill tone="dark">Scorer</Pill>
  else if (flight.myStatus === "invited") statusPill = <Pill tone="warning">Einladung</Pill>

  return (
    <button
      type="button"
      onClick={() => onOpen(flight.id)}
      className="flex w-full items-center justify-between gap-4 border-b border-line/10 px-4 py-4 text-left last:border-b-0"
    >
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold uppercase tracking-[0.04em] text-ink-mute">
          {[
            getGameModeLabel(flight.config.gameMode),
            getSegmentLabel(flight.course.segment),
            `${formatCents(flight.config.stakeCents)} pro Skin`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <span className="mt-1 block truncate text-[1.1rem] font-bold tracking-[-0.025em] text-ink">
          {flight.course.clubName || flight.course.name}
        </span>
        <span className="mt-1 block text-sm font-medium text-ink-mute">
          {flight.isScorer ? "Dein Flight" : `von ${scorer?.name ?? "Scorer"}`} · {accepted} Zusagen
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {statusPill}
        <ChevronRight size={18} className="text-ink-mute" aria-hidden="true" />
      </span>
    </button>
  )
}

export default function RoundSetupScreen() {
  const navigate = useNavigate()
  const { courses, loading: coursesLoading, error: coursesError } = useGolfCourses()
  const { match: liveMatch } = useCurrentLiveMatch()
  const hasActiveMatch = Boolean(liveMatch)
  const [flights, setFlights] = useState([])
  const [flightsLoading, setFlightsLoading] = useState(true)
  const [flightsError, setFlightsError] = useState("")
  const [clubKey, setClubKey] = useState("")
  const [courseId, setCourseId] = useState("")
  const [gameMode, setGameMode] = useState("classic")
  const [segment, setSegment] = useState(SEGMENTS.FULL)
  const [stakeCents, setStakeCents] = useState(DEFAULT_STAKE_CENTS)
  const [oozleEnabled, setOozleEnabled] = useState(false)
  const [oozleCents, setOozleCents] = useState(DEFAULT_OOZLE_CENTS)
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState("")

  const playableCourses = useMemo(
    () => (Array.isArray(courses) ? courses.filter((course) => UUID_PATTERN.test(String(course?.id))) : []),
    [courses]
  )
  const isWolffn = gameMode === "wolffn"
  // Wolffn wird nur über 18 Löcher gespielt, Plätze mit 9 Löchern sind dort nicht wählbar.
  const availableCourses = useMemo(
    () => (isWolffn ? playableCourses.filter((course) => Number(course.holeCount) === 18) : playableCourses),
    [isWolffn, playableCourses]
  )
  const clubs = useMemo(() => groupCoursesByClub(availableCourses), [availableCourses])
  const selectedClub = clubs.find((club) => club.key === clubKey) ?? clubs[0] ?? null
  const selectedCourse =
    selectedClub?.courses.find((course) => course.id === courseId) ?? selectedClub?.courses[0] ?? null
  const selectedCourseId = selectedCourse?.id ?? ""
  const availableSegments = selectedCourse
    ? getAvailableSegments({ gameMode, courseHoleCount: Number(selectedCourse.holeCount) })
    : []
  const effectiveSegment = availableSegments.includes(segment) ? segment : SEGMENTS.FULL
  const ownOpenFlight = flights.find((flight) => flight.isScorer && !flight.isExpired)
  const otherFlights = flights.filter((flight) => flight !== ownOpenFlight)

  const loadFlights = useCallback(() => {
    return apiRequest("/api/flights/list")
      .then((data) => {
        setFlights(Array.isArray(data.flights) ? data.flights : [])
        setFlightsError("")
      })
      .catch((error) => setFlightsError(getErrorMessage(error, "Flights konnten nicht geladen werden.")))
      .finally(() => setFlightsLoading(false))
  }, [])

  useEffect(() => {
    loadFlights()

    function handleFocus() {
      if (document.visibilityState === "visible") loadFlights()
    }

    document.addEventListener("visibilitychange", handleFocus)

    return () => document.removeEventListener("visibilitychange", handleFocus)
  }, [loadFlights])

  async function handleCreate() {
    setCreateError("")
    setIsCreating(true)

    try {
      const data = await apiRequest("/api/flights/create", {
        method: "POST",
        body: {
          golfCourseId: selectedCourseId,
          gameMode,
          segment: effectiveSegment,
          stakeCents,
          oozle: { enabled: !isWolffn && oozleEnabled, valueCents: oozleCents },
        },
      })

      navigate(`/flights/${data.flight.id}`)
    } catch (error) {
      setCreateError(getErrorMessage(error, "Der Flight konnte nicht angelegt werden."))
      setIsCreating(false)

      if (error?.code === "OPEN_FLIGHT_EXISTS") loadFlights()
    }
  }

  return (
    <div className="relative min-h-[100dvh] overflow-x-hidden pb-[calc(8.5rem+env(safe-area-inset-bottom))] text-ink">
      <AppBackground />
      <div className="relative mx-auto max-w-md px-5 pt-[calc(1.5rem+env(safe-area-inset-top))]">
        <ScreenHeader
          eyebrow="Neue Runde"
          title="Flight anlegen"
          subtitle="Platz, Spielmodus und Einsatz wählen. Danach lädst du deine Mitspieler ein."
        />

        {hasActiveMatch && (
          <Card className="mt-6 flex items-center justify-between gap-4 p-4">
            <div>
              <div className="text-[13px] font-semibold uppercase tracking-[0.04em] text-ink-mute">
                Laufendes Match
              </div>
              <div className="mt-1 font-bold text-ink">Du bist noch auf der Runde.</div>
            </div>
            <Button variant="primary" onClick={() => navigate(`/live/${liveMatch.id}`)}>
              Weiterspielen
            </Button>
          </Card>
        )}

        {(flightsLoading || otherFlights.length > 0 || flightsError) && (
          <>
            <SectionTitle>Einladungen & Flights</SectionTitle>
            <Card className="overflow-hidden">
              {flightsLoading && (
                <div className="px-4 py-5 text-sm font-medium text-ink-mute">Wird geladen …</div>
              )}
              {!flightsLoading && flightsError && (
                <div className="px-4 py-5 text-sm font-semibold text-red-600">{flightsError}</div>
              )}
              {!flightsLoading &&
                otherFlights.map((flight) => (
                  <FlightRow key={flight.id} flight={flight} onOpen={(id) => navigate(`/flights/${id}`)} />
                ))}
            </Card>
          </>
        )}

        {ownOpenFlight ? (
          <>
            <SectionTitle>Dein offener Flight</SectionTitle>
            <Card className="overflow-hidden">
              <FlightRow flight={ownOpenFlight} onOpen={(id) => navigate(`/flights/${id}`)} />
            </Card>
            <p className="mt-3 text-sm font-medium leading-relaxed text-ink-mute">
              Du kannst nur einen offenen Flight gleichzeitig haben. Starte oder verwirf ihn, um einen
              neuen anzulegen.
            </p>
          </>
        ) : (
          <>
            <SectionTitle>Platz</SectionTitle>
            <Card className="overflow-hidden" role="radiogroup" aria-label="Platz">
              {coursesLoading && (
                <div className="px-4 py-5 text-sm font-medium text-ink-mute">Plätze werden geladen …</div>
              )}
              {!coursesLoading && coursesError && (
                <div className="px-4 py-5 text-sm font-semibold text-red-600">{coursesError}</div>
              )}
              {!coursesLoading && !coursesError && availableCourses.length === 0 && (
                <div className="px-4 py-5 text-sm font-medium text-ink-mute">
                  {isWolffn ? "Für Wolffn braucht es einen Platz mit 18 Löchern." : "Keine spielbaren Plätze."}
                </div>
              )}
              {!coursesLoading &&
                clubs.map((club) => {
                  const isSelected = club.key === selectedClub?.key
                  const showCourseSelect = isSelected && club.courses.length > 1
                  const showSegmentSelect = isSelected && availableSegments.length > 1

                  return (
                    <div key={club.key} className="border-b border-line/10 last:border-b-0">
                      <OptionRow
                        selected={isSelected}
                        onClick={() => {
                          setClubKey(club.key)
                          setCourseId("")
                        }}
                        title={club.name}
                        subtitle={describeClub(club)}
                        trailing={
                          club.courses.length === 1 ? (
                            <span className="text-right">
                              <span className="block text-lg font-bold tabular-nums text-ink">
                                {club.courses[0].par}
                              </span>
                              <span className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-mute">
                                Par
                              </span>
                            </span>
                          ) : null
                        }
                      />
                      {(showCourseSelect || showSegmentSelect) && (
                        <div className="space-y-3 bg-fill/60 px-4 pb-4 pt-3">
                          {showCourseSelect && (
                            <SelectField
                              label="Platz"
                              value={selectedCourseId}
                              onChange={setCourseId}
                              options={club.courses.map((course) => ({
                                value: course.id,
                                label: getCourseOptionLabel(course),
                              }))}
                            />
                          )}
                          {showSegmentSelect && (
                            <SelectField
                              label="Runde"
                              value={effectiveSegment}
                              onChange={setSegment}
                              options={availableSegments.map((option) => ({
                                value: option,
                                label: SEGMENT_LABELS[option],
                              }))}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
            </Card>

            <SectionTitle>Spielmodus</SectionTitle>
            <Card className="overflow-hidden" role="radiogroup" aria-label="Spielmodus">
              {GAME_MODE_OPTIONS.map((option) => (
                <OptionRow
                  key={option.value}
                  selected={gameMode === option.value}
                  onClick={() => setGameMode(option.value)}
                  title={option.value === "wolffn" ? `🐺 ${option.label}` : option.label}
                  subtitle={option.description}
                />
              ))}
            </Card>

            {isWolffn && (
              <p className="mt-3 text-sm font-medium leading-relaxed text-ink-mute">
                Wolffn wird immer über alle 18 Löcher gespielt. Plätze mit 9 Löchern sind deshalb ausgeblendet.
              </p>
            )}

            <SectionTitle>Einsatz</SectionTitle>
            <Card className="overflow-hidden">
              <Stepper label="Pro Skin" valueCents={stakeCents} onChange={setStakeCents} />
            </Card>

            {!isWolffn && (
              <>
                <SectionTitle>Nebenwette</SectionTitle>
                <Card className="overflow-hidden">
                  <div className="flex items-start justify-between gap-4 px-4 py-4">
                    <div>
                      <div className="text-[1.05rem] font-bold tracking-[-0.02em] text-ink">Oozle</div>
                      <p className="mt-1 text-sm font-medium leading-snug text-ink-mute">
                        Auf Par 3: Grün getroffen und höchstens 2 Putts gewinnt, 3 Putts zahlt (Foozle).
                        Trifft niemand, wandert der Einsatz doppelt weiter.
                      </p>
                    </div>
                    <Switch checked={oozleEnabled} onChange={setOozleEnabled} label="Oozle spielen" />
                  </div>
                  {oozleEnabled && (
                    <div className="border-t border-line/10">
                      <Stepper label="Pro Oozle" valueCents={oozleCents} onChange={setOozleCents} />
                    </div>
                  )}
                </Card>
              </>
            )}

            {createError && (
              <div role="alert" className="mt-6 rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                {createError}
              </div>
            )}

            <Button
              variant="primary"
              size="lg"
              className="mt-8 w-full"
              onClick={handleCreate}
              disabled={!selectedCourseId || isCreating || coursesLoading}
            >
              {isCreating ? "Wird angelegt …" : "Flight anlegen"}
            </Button>
            <p className="mt-3 text-center text-xs font-medium text-ink-mute">
              Mitspieler lädst du im nächsten Schritt aus der Liste, per Link oder QR-Code ein.
            </p>
          </>
        )}
      </div>
    </div>
  )
}
