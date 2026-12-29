import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n")

// Die Tabs der unteren Navigation dürfen nichts animieren: Jede Animation lief genau dann,
// wenn auch die Seite wechselte, und wirkte als Wackeln der grauen Fläche (Stand 20.12.2026).
describe("Untere Navigation", () => {
  const nav = read("src/components/BottomNav.jsx")
  const css = read("src/components/BottomNav.css")
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, "")

  it("nutzt keine Framer-Motion-Animation", () => {
    assert.ok(!nav.includes("framer-motion"))
    assert.ok(!nav.includes("layoutId"))
    assert.ok(!nav.includes("motion."))
  })

  it("verschiebt oder skaliert die Tabs nie (kein transform auf den Tabs)", () => {
    assert.doesNotMatch(rules, /\.bottom-nav__item[^{]*\{[^}]*transform/)
    assert.doesNotMatch(nav, /scale-|translate-|active:scale/)
  })

  it("hat keine Übergänge, die den Wechsel des aktiven Tabs verschmieren", () => {
    assert.doesNotMatch(rules, /transition/)
    assert.doesNotMatch(nav, /\btransition|\bduration-|\bease-/)
  })

  it("zeigt die graue Fläche beim Antippen sofort und markiert den aktiven Tab per Klasse", () => {
    assert.match(rules, /\.bottom-nav__item:active \{\s*background-color: rgb\(var\(--fill\)\);/)
    assert.match(nav, /className=\{\(\{ isActive \}\) =>/)
    assert.match(nav, /isActive && "bg-fill"/)
  })

  it("verhindert Textmarkierung und Link-Vorschau bei langem Drücken", () => {
    assert.match(rules, /user-select: none/)
    assert.match(rules, /-webkit-touch-callout: none/)
    assert.match(rules, /touch-action: manipulation/)
  })

  it("legt nur die Leiste selbst auf eine eigene Ebene gegen Flackern der Unschärfe", () => {
    assert.match(nav, /className="bottom-nav /)
    assert.match(rules, /\.bottom-nav \{\s*transform: translateZ\(0\);/)
  })

  it("bleibt das einzige fixierte Element der Navigation", () => {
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

  it("lässt die Größe der Tabs beim Wechsel unverändert (gleiche Strichstärke und Schrift)", () => {
    assert.equal((nav.match(/strokeWidth=\{1\.7\}/g) ?? []).length, 1)
    assert.doesNotMatch(nav, /isActive \? "font-/)
    assert.doesNotMatch(nav, /strokeWidth=\{isActive/)
  })

  it("bleibt beschriftet für Screenreader und bindet die Stilregel ein", () => {
    assert.match(nav, /aria-label="Hauptnavigation"/)
    assert.match(nav, /aria-label=\{label\}/)
    assert.match(nav, /import "\.\/BottomNav\.css"/)
  })

  it("verwendet auf schmalen Displays kurze Labels und hält Touch-Flächen bei 44px", () => {
    assert.match(nav, /compactLabel: "Neu"/)
    assert.match(nav, /compactLabel: "Rang"/)
    assert.match(nav, /min-h-\[44px\] min-w-\[44px\]/)
    assert.match(nav, /focus-visible:ring-\[rgb\(var\(--fw\)\)\]/)
    assert.match(rules, /@media \(max-width: 380px\)/)
    assert.match(rules, /\.bottom-nav__label--full \{\s*display: none;/)
    assert.match(rules, /\.bottom-nav__label--compact \{\s*display: inline;/)
  })

  it("hält die Stil-Leitplanken der App ein", () => {
    assert.ok(!nav.includes("font-black"))
    assert.doesNotMatch(nav, /rounded-\[(2[6-9]|[3-9]\d)px\]/)
    assert.doesNotMatch(nav, /tracking-\[0\.(1[2-9]|[2-9]\d*)em\]/)
  })
})
