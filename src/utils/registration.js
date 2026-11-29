import { SHORT_NAME_PATTERN } from "./shortName.js"

export const MINIMUM_PASSWORD_LENGTH = 12
export const MAXIMUM_PASSWORD_BYTES = 72

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Alle Bedingungen der Registrierung mit Erfüllungsstatus. Die Regeln
 * entsprechen der Prüfung auf dem Server (lib/validation.js). Die Seite zeigt
 * sie live an, damit nie unklar ist, warum ein Konto noch nicht angelegt wird.
 */
export function getRegistrationRequirements({
  displayName,
  shortName,
  email,
  password,
  passwordConfirmation,
}) {
  const requirements = [
    { key: "name", label: "Name mit mindestens 2 Zeichen", met: displayName.trim().length >= 2 },
    { key: "shortName", label: "Kürzel mit 2–4 Buchstaben oder Ziffern", met: SHORT_NAME_PATTERN.test(shortName) },
    { key: "email", label: "Gültige E-Mail-Adresse", met: EMAIL_PATTERN.test(email.trim()) },
    {
      key: "password",
      label: `Passwort mit mindestens ${MINIMUM_PASSWORD_LENGTH} Zeichen (${password.length}/${MINIMUM_PASSWORD_LENGTH})`,
      met: password.length >= MINIMUM_PASSWORD_LENGTH,
    },
  ]

  if (new TextEncoder().encode(password).length > MAXIMUM_PASSWORD_BYTES) {
    requirements.push({ key: "passwordLength", label: "Passwort nicht länger als 72 Bytes", met: false })
  }

  requirements.push({
    key: "passwordConfirmation",
    label: "Beide Passwörter stimmen überein",
    met: password.length > 0 && password === passwordConfirmation,
  })

  return requirements
}

export function getMissingRequirements(values) {
  return getRegistrationRequirements(values).filter((requirement) => !requirement.met)
}
