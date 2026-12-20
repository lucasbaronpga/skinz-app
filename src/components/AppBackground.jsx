import { createContext, useContext } from "react"

const SharedBackgroundContext = createContext(false)

function BackgroundLayer() {
  return <div aria-hidden="true" className="skinz-bg" />
}

/**
 * Zeichnet den Hintergrund einmal für die ganze App. Einzelne Seiten rendern
 * dann keinen eigenen mehr. Dadurch wird er beim Seitenwechsel nicht neu
 * aufgebaut und liegt nie in einem animierten Element: Ein Element mit
 * transform ist Bezugsrahmen für alle position:fixed-Kinder, der Hintergrund
 * hätte sich während der Animation an die Seitengröße angepasst.
 */
export function SharedBackgroundProvider({ children }) {
  return (
    <SharedBackgroundContext.Provider value={true}>
      <BackgroundLayer />
      <div className="relative">{children}</div>
    </SharedBackgroundContext.Provider>
  )
}

/**
 * Ruhiger Hintergrund: einfarbig, oben nur ein Hauch Fairway-Grün.
 * Die Farben kommen aus den Design-Tokens (src/index.css) und folgen
 * automatisch dem Hell- oder Dunkelmodus.
 */
export default function AppBackground() {
  const isShared = useContext(SharedBackgroundContext)

  return isShared ? null : <BackgroundLayer />
}
