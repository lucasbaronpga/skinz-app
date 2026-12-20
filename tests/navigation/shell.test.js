import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n")

// Sichern die Ursachen des Ruckelns beim Seitenwechsel ab (Entwurf 20.12.2026).
describe("Seitenwechsel", () => {
  const app = read("src/App.jsx")
  const transition = app.slice(app.indexOf("function PageTransition"), app.indexOf("function SplashScreen"))

  it("wartet nicht auf die alte Seite (kein AnimatePresence)", () => {
    assert.ok(!app.includes("AnimatePresence"))
    assert.ok(!app.includes('mode="wait"'))
  })

  it("verschiebt die Seite nicht, denn transform macht position:fixed darin zum Bezug", () => {
    assert.ok(transition.includes("opacity"))
    assert.doesNotMatch(transition, /\by:\s*-?\d/)
    assert.doesNotMatch(transition, /\bx:\s*-?\d/)
    assert.doesNotMatch(transition, /scale/)
  })

  it("erzeugt die Seite bei jedem Wechsel neu (Schlüssel = Pfad)", () => {
    assert.match(transition, /key=\{pathname\}/)
  })

  it("zeichnet den Hintergrund einmal für die ganze App", () => {
    assert.match(app, /<SharedBackgroundProvider>/)
    assert.match(read("src/components/AppBackground.jsx"), /return isShared \? null/)
  })

  it("springt beim Seitenwechsel nach oben, ohne sichtbares Scrollen", () => {
    assert.match(app, /function ScrollToTop/)
    assert.match(app, /scrollBehavior = "auto"/)
    assert.match(app, /window\.scrollTo\(0, 0\)/)
  })

  it("rendert beim Laden den Splash, ohne die Hooks der Shell zu überspringen", () => {
    assert.match(app, /isLoading \? \(\s*<SplashScreen \/>/)
  })
})

describe("Nur Hochformat", () => {
  const css = read("src/components/OrientationGuard.css")

  it("zeigt den Hinweis nur auf Handys im Querformat", () => {
    assert.match(css, /\.orientation-guard \{\s*display: none;/)
    assert.match(css, /@media \(orientation: landscape\)/)
    assert.match(css, /\(max-height: 500px\)/)
    assert.match(css, /\(pointer: coarse\)/)
  })

  it("wird von einer eingeblendeten Tastatur nicht ausgelöst (klar breiter als hoch)", () => {
    assert.match(css, /min-aspect-ratio: 3\/2/)
  })

  it("liegt über der gesamten App", () => {
    assert.match(css, /position: fixed;\s*inset: 0;\s*z-index: 1000;/)
  })

  it("nutzt die Farben des Designs und nicht den Dunkelmodus-Schalter des Systems", () => {
    assert.ok(css.includes("rgb(var(--page))"))
    assert.ok(!css.includes("prefers-color-scheme"))
  })

  it("ist in der App eingebunden", () => {
    assert.match(read("src/App.jsx"), /<OrientationGuard \/>/)
    assert.match(read("src/components/OrientationGuard.jsx"), /import "\.\/OrientationGuard\.css"/)
  })

  it("behält die Vorgabe Hochformat im Manifest für Android", () => {
    const manifest = JSON.parse(read("public/manifest.webmanifest"))

    assert.equal(manifest.orientation, "portrait")
  })
})
