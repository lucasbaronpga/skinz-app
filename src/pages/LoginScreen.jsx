import { useState } from "react"
import { Check, CheckCircle2, Circle, LoaderCircle } from "lucide-react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import AuthCard from "../components/AuthCard"
import AuthField from "../components/AuthField"
import PasswordField from "../components/PasswordField"
import {
  AUTH_ERROR_CLASS_NAME,
  AUTH_LINK_CLASS_NAME,
  AUTH_NOTICE_CLASS_NAME,
} from "../components/authStyles"
import { useAuth } from "../context/AuthContext"
import { Button, Card, Segmented } from "../ui/index.js"
import {
  MINIMUM_PASSWORD_LENGTH,
  getMissingRequirements,
  getRegistrationRequirements,
} from "../utils/registration"
import { suggestShortName } from "../utils/shortName"

const MODE_OPTIONS = [
  { value: "login", label: "Anmelden" },
  { value: "register", label: "Registrieren" },
]

function getRedirectPath(location) {
  const pathname = location?.state?.from?.pathname

  return typeof pathname === "string" && pathname.length > 0 ? pathname : "/"
}

function getErrorMessage(error, fallback) {
  return error instanceof Error && error.message.trim() ? error.message : fallback
}

export default function LoginScreen() {
  const [mode, setMode] = useState("login")
  const [displayName, setDisplayName] = useState("")
  const [shortName, setShortName] = useState("")
  const [isShortNameEdited, setIsShortNameEdited] = useState(false)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [passwordConfirmation, setPasswordConfirmation] = useState("")
  const [handicapIndex, setHandicapIndex] = useState("")
  const [rememberMe, setRememberMe] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [isRegistered, setIsRegistered] = useState(false)
  const [needsVerification, setNeedsVerification] = useState(false)
  const [resendMessage, setResendMessage] = useState("")
  const { login, register, resendVerification } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectPath = getRedirectPath(location)
  const isRegistration = mode === "register"
  const formValues = { displayName, shortName, email, password, passwordConfirmation }
  const requirements = getRegistrationRequirements(formValues)

  function changeMode(nextMode) {
    setMode(nextMode)
    setErrorMessage("")
    setIsRegistered(false)
    setNeedsVerification(false)
    setResendMessage("")
    setPassword("")
    setPasswordConfirmation("")
  }

  function handleDisplayNameChange(value) {
    setDisplayName(value)

    if (!isShortNameEdited) setShortName(suggestShortName(value))
  }

  function handleShortNameChange(value) {
    setIsShortNameEdited(true)
    setShortName(value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))
  }

  async function handleResendVerification() {
    setResendMessage("")
    setIsSubmitting(true)

    try {
      const result = await resendVerification(email)

      setResendMessage(result.message || "Wir haben dir eine neue E-Mail gesendet.")
    } catch (error) {
      setResendMessage(getErrorMessage(error, "Die E-Mail konnte nicht gesendet werden."))
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setErrorMessage("")
    setNeedsVerification(false)
    setResendMessage("")

    if (isRegistration) {
      const missing = getMissingRequirements(formValues)

      if (missing.length > 0) {
        setErrorMessage(`Bitte noch ergänzen: ${missing.map((entry) => entry.label).join(", ")}.`)
        return
      }
    } else if (!email.trim() || !password) {
      setErrorMessage("Bitte E-Mail-Adresse und Passwort eingeben.")
      return
    }

    setIsSubmitting(true)

    try {
      if (isRegistration) {
        await register({
          displayName,
          shortName,
          email,
          password,
          handicapIndex: handicapIndex === "" ? null : Number(handicapIndex),
          homeClubId: null,
        })

        setIsRegistered(true)
        setPassword("")
        setPasswordConfirmation("")
        return
      }

      await login({ email, password, rememberMe })
      navigate(redirectPath, { replace: true })
    } catch (error) {
      const notVerified = error?.code === "EMAIL_NOT_VERIFIED"

      setNeedsVerification(notVerified)
      setErrorMessage(
        notVerified
          ? "Dein Konto ist noch nicht freigeschaltet. Bitte warte auf die Freigabe oder bestätige deine E-Mail, falls du eine bekommen hast."
          : getErrorMessage(
              error,
              isRegistration
                ? "Die Registrierung ist derzeit nicht möglich."
                : "Die Anmeldung ist derzeit nicht möglich."
            )
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const footer = (
    <Link to="/privacy" className="text-xs font-semibold text-ink-mute underline underline-offset-4">
      Datenschutz
    </Link>
  )

  if (isRegistered) {
    return (
      <AuthCard title="Konto angelegt" subtitle="Fast geschafft." footer={footer}>
        <Card className="p-5">
          <CheckCircle2 className="text-fairway" size={28} aria-hidden="true" />
          <p className="mt-3 text-[15px] font-semibold leading-relaxed text-ink">
            Du kannst dich anmelden, sobald dein Konto freigeschaltet ist. Das passiert über den Link in der
            Bestätigungs-E-Mail oder durch den Admin.
          </p>
          <p className="mt-2 text-sm font-medium leading-relaxed text-ink-mute">
            Wenn du keine E-Mail bekommst, melde dich kurz beim Admin.
          </p>
        </Card>
        <Button variant="primary" size="lg" className="mt-4 w-full" onClick={() => changeMode("login")}>
          Zur Anmeldung
        </Button>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title={isRegistration ? "Konto erstellen" : "Willkommen zurück"}
      subtitle={
        isRegistration
          ? "Registrieren, Runden spielen und im Leaderboard dabei sein."
          : "Melde dich an, um deine Runden und Einladungen zu sehen."
      }
      footer={footer}
    >
      <Segmented label="Anmelden oder registrieren" options={MODE_OPTIONS} value={mode} onChange={changeMode} />

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        {isRegistration && (
          <>
            <AuthField
              label="Name"
              type="text"
              value={displayName}
              onChange={(event) => handleDisplayNameChange(event.target.value)}
              placeholder="Lucas Baron"
              autoComplete="name"
              disabled={isSubmitting}
            />
            <AuthField
              label="Kürzel"
              hint="2–4 Zeichen, z. B. LB"
              type="text"
              value={shortName}
              onChange={(event) => handleShortNameChange(event.target.value)}
              placeholder="LB"
              maxLength={4}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              disabled={isSubmitting}
            />
          </>
        )}

        <AuthField
          label="E-Mail-Adresse"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="name@beispiel.de"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          autoCorrect="off"
          disabled={isSubmitting}
        />

        <PasswordField
          label="Passwort"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={isRegistration ? `Mindestens ${MINIMUM_PASSWORD_LENGTH} Zeichen` : "Passwort"}
          autoComplete={isRegistration ? "new-password" : "current-password"}
          disabled={isSubmitting}
        />

        {isRegistration && (
          <p
            className={`-mt-2 text-sm font-semibold ${
              password.length >= MINIMUM_PASSWORD_LENGTH ? "text-fairway" : "text-ink-mute"
            }`}
          >
            Mindestens {MINIMUM_PASSWORD_LENGTH} Zeichen ({password.length}/{MINIMUM_PASSWORD_LENGTH})
          </p>
        )}

        {isRegistration ? (
          <>
            <PasswordField
              label="Passwort wiederholen"
              value={passwordConfirmation}
              onChange={(event) => setPasswordConfirmation(event.target.value)}
              placeholder="Passwort wiederholen"
              autoComplete="new-password"
              disabled={isSubmitting}
            />
            <AuthField
              label="Handicap"
              hint="optional"
              type="number"
              value={handicapIndex}
              onChange={(event) => setHandicapIndex(event.target.value)}
              placeholder="z. B. 12,4"
              min="-10"
              max="54"
              step="0.1"
              inputMode="decimal"
              disabled={isSubmitting}
            />

            <ul aria-label="Das braucht dein Konto noch" className="space-y-1.5 rounded-2xl bg-fill px-4 py-3">
              {requirements.map((requirement) => (
                <li
                  key={requirement.key}
                  className={`flex items-center gap-2 text-sm font-semibold ${
                    requirement.met ? "text-fairway" : "text-ink-mute"
                  }`}
                >
                  {requirement.met ? (
                    <Check size={16} aria-hidden="true" />
                  ) : (
                    <Circle size={16} aria-hidden="true" />
                  )}
                  {requirement.label}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(event) => setRememberMe(event.target.checked)}
                disabled={isSubmitting}
                className="h-5 w-5 rounded-md"
              />
              Angemeldet bleiben
            </label>
            <Link to="/forgot-password" className={AUTH_LINK_CLASS_NAME}>
              Passwort vergessen?
            </Link>
          </div>
        )}

        {errorMessage && (
          <div role="alert" className={AUTH_ERROR_CLASS_NAME}>
            {errorMessage}
          </div>
        )}

        {needsVerification && (
          <div className="space-y-3">
            <Button variant="glass" className="w-full" disabled={isSubmitting} onClick={handleResendVerification}>
              Bestätigungs-E-Mail erneut senden
            </Button>
            {resendMessage && (
              <div role="status" className={AUTH_NOTICE_CLASS_NAME}>
                {resendMessage}
              </div>
            )}
          </div>
        )}

        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <LoaderCircle className="animate-spin" size={20} aria-hidden="true" />
              Bitte warten
            </>
          ) : isRegistration ? (
            "Konto erstellen"
          ) : (
            "Anmelden"
          )}
        </Button>
      </form>
    </AuthCard>
  )
}
