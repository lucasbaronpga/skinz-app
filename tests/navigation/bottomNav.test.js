import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n")

// Die gleitende Markierung per Framer-Motion (layoutId) musste beim Seitenwechsel
// gleichzeitig messen und rechnen und ruckelte. Jetzt wechselt nur eine CSS-Klasse.
describe("Untere Navigation", () => {
  const nav = read("src/components/BottomNav.jsx")
  const css = read("src/components/BottomNav.css")

  it("nutzt keine Framer-Motion-Animation mehr", () => {
    assert.ok(!nav.includes("framer-motion"))
    assert.ok(!nav.includes("layoutId"))
    assert.ok(!nav.includes("motion."))
  })

  it("markiert den aktiven Tab über eine Klasse", () => {
    assert.match(nav, /className=\{\(\{ isActive \}\) =>/)
    assert.match(nav, /isActive && "bg-fill"/)
  })

  it("legt die Leiste auf eine eigene Ebene gegen Flackern der Unschärfe", () => {
    assert.match(nav, /className="bottom-nav /)
    assert.match(css, /\.bottom-nav \{\s*transform: translateZ\(0\);/)
  })

  it("lässt die Navigationsleiste selbst das einzige fixierte Element sein", () => {
    assert.match(nav, /fixed inset-x-0 bottom-0/)
    assert.equal((nav.match(/\bfixed\b/g) ?? []).length, 1)
  })

  it("führt dieselben fünf Ziele wie bisher", () => {
    ;["/", "/matches", "/round", "/leaderboard", "/profile"].forEach((path) =>
      assert.ok(nav.includes(`to: "${path}"`), path)
    )
    assert.match(nav, /end: true/)
    assert.match(nav, /primary: true/)
  })

  it("bleibt beschriftet für Screenreader und respektiert reduzierte Bewegung", () => {
    assert.match(nav, /aria-label="Hauptnavigation"/)
    assert.match(nav, /aria-label=\{label\}/)
    assert.match(css, /prefers-reduced-motion: reduce/)
  })

  it("bindet die eigene Stilregel ein", () => {
    assert.match(nav, /import "\.\/BottomNav\.css"/)
  })
})
