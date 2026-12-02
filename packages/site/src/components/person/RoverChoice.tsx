'use client'

// Which of HER rovers receives an @rover request. Only she sees this: the post itself carries just "@rover". One rover is said, more
// than one is a choice (the default: the last one she used, or the first of her list).
import type { MyRovers } from '@/lib/person/client'
import type { RoverAskTexts } from '@/i18n/rover-ask'

export default function RoverChoice({ t, mine, value, onChange, id }: { t: RoverAskTexts; mine: MyRovers; value: string; onChange: (uid: string) => void; id: string }) {
  if (mine.rovers.length === 0) return null
  const label = (r: MyRovers['rovers'][number]) => (r.handle ? `${r.nome} (@${r.handle})` : r.nome)
  return (
    <div className="field rover-choice">
      {mine.rovers.length === 1 ? (
        <p className="rover-choice-one" id={id}>
          <strong>{t.goesTo}:</strong> <bdi>{label(mine.rovers[0])}</bdi>
        </p>
      ) : (
        <>
          <label htmlFor={id}>{t.goesTo}</label>
          <select id={id} value={value || mine.padrao || mine.rovers[0].uid} onChange={(e) => onChange(e.target.value)} aria-describedby={`${id}-h`}>
            {mine.rovers.map((r) => (
              <option key={r.uid} value={r.uid}>
                {label(r)}
              </option>
            ))}
          </select>
        </>
      )}
      <span id={`${id}-h`} className="help">
        {t.goesToHelp}
      </span>
    </div>
  )
}
