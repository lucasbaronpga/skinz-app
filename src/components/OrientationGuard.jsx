import { Smartphone } from "lucide-react"
import "./OrientationGuard.css"

/** Hinweis im Querformat auf Handys. Sonst unsichtbar (siehe OrientationGuard.css). */
export default function OrientationGuard() {
  return (
    <div className="orientation-guard">
      <div className="orientation-guard__content">
        <Smartphone size={44} strokeWidth={1.6} aria-hidden="true" className="mx-auto" />
        <p className="orientation-guard__title">Bitte hochkant halten</p>
        <p className="orientation-guard__text">
          Skinz ist für das Hochformat gemacht. Dreh dein Handy zurück, dann geht es weiter.
        </p>
      </div>
    </div>
  )
}
