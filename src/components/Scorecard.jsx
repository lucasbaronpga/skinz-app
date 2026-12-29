import { getResultLabel } from "../../lib/engine/index.js"
import { toDisplayHole } from "../../lib/roundSegment.js"
import cn from "../ui/cn.js"
import { getScoreTone } from "../ui/scoreStyles.js"

const CELL = "min-w-[2.25rem] px-0.5 py-2 text-center"
const COMPACT_CELL = "px-0 py-2 text-center"
const COMPACT_HOLE_CONTROL =
  "h-5 w-5 min-[360px]:h-6 min-[360px]:w-6 min-[390px]:h-7 min-[390px]:w-7 rounded-full font-bold"
const COMPACT_SCORE_TILE =
  "h-4 w-4 text-[10px] min-[360px]:h-5 min-[360px]:w-5 min-[360px]:text-xs min-[390px]:h-6 min-[390px]:w-6 min-[390px]:text-sm min-[412px]:h-[26px] min-[412px]:w-[26px] min-[480px]:h-7 min-[480px]:w-7"

/**
 * Scorecard als Tabelle mit Scorekarten-Notation (Kreis, Quadrat).
 * rows: [{ key, label, scores: [Score je Loch oder null] }]
 * Mit onSelectHole werden die Lochnummern bis selectableUntil antippbar.
 * firstHole ist die echte Nummer des ersten gespielten Lochs (Back Nine: 10).
 */
export default function Scorecard({
  pars,
  rows,
  activeHole = null,
  onSelectHole = null,
  selectableUntil = 0,
  firstHole = 1,
}) {
  const holes = pars.map((_, index) => index + 1)
  const coursePar = pars.reduce((total, par) => total + par, 0)
  const fitsNineHoles = holes.length <= 9
  const cellClass = fitsNineHoles ? COMPACT_CELL : CELL
  const firstColumnClass = fitsNineHoles
    ? "sticky left-0 z-10 w-[46px] bg-card px-1 py-2 text-left"
    : "sticky left-0 z-10 bg-card px-3 py-2 text-left"
  const totalColumnClass = fitsNineHoles
    ? "w-10 px-1 py-2 text-right"
    : "px-3 py-2 text-right"

  return (
    <div className="surface -mx-1 overflow-x-auto rounded-[18px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <table className={cn(fitsNineHoles ? "w-full table-fixed" : "w-max", "border-collapse text-sm")}>
        {fitsNineHoles && (
          <colgroup>
            <col className="w-[46px]" />
            {holes.map((holeNumber) => (
              <col key={holeNumber} />
            ))}
            <col className="w-10" />
          </colgroup>
        )}
        <thead>
          <tr className="border-b border-line/10 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-mute">
            <th className={firstColumnClass}>Loch</th>
            {holes.map((holeNumber) => (
              <th key={holeNumber} className={cellClass}>
                {onSelectHole && holeNumber <= selectableUntil ? (
                  <button
                    type="button"
                    onClick={() => onSelectHole(holeNumber)}
                    className={cn(
                      fitsNineHoles ? COMPACT_HOLE_CONTROL : "h-7 w-7 rounded-full font-bold",
                      holeNumber === activeHole ? "bg-ink text-page" : "text-ink-soft"
                    )}
                  >
                    {toDisplayHole(holeNumber, firstHole)}
                  </button>
                ) : (
                  <span className={cn(holeNumber === activeHole && "font-bold text-ink")}>
                    {toDisplayHole(holeNumber, firstHole)}
                  </span>
                )}
              </th>
            ))}
            <th className={totalColumnClass}>Ges.</th>
          </tr>
          <tr className="border-b border-line/10 text-xs font-medium text-ink-mute">
            <td className={cn(firstColumnClass, "py-1.5")}>Par</td>
            {pars.map((par, index) => (
              <td key={index} className={cellClass}>
                {par}
              </td>
            ))}
            <td className={cn(totalColumnClass, "py-1.5 font-semibold")}>{coursePar}</td>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const total = row.scores.reduce((sum, score) => sum + (score || 0), 0)

            return (
              <tr key={row.key} className="border-b border-line/10 last:border-b-0">
                <th scope="row" className={cn(firstColumnClass, "font-bold text-ink")}>
                  {row.label}
                </th>
                {holes.map((holeNumber) => {
                  const score = row.scores[holeNumber - 1]

                  return (
                    <td key={holeNumber} className={cn(cellClass, !score && "text-ink-mute")}>
                      {score ? (
                        <span
                          className={cn(
                            "mx-auto grid place-items-center font-bold tabular-nums",
                            fitsNineHoles ? COMPACT_SCORE_TILE : "h-7 w-7 text-sm",
                            getScoreTone(getResultLabel(score, pars[holeNumber - 1])).tile
                          )}
                          style={fitsNineHoles ? { outlineOffset: 0 } : undefined}
                        >
                          {score}
                        </span>
                      ) : (
                        "–"
                      )}
                    </td>
                  )
                })}
                <td className={cn(totalColumnClass, "font-bold tabular-nums text-ink")}>{total || "–"}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
