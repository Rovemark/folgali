'use client'

// Which of HER rovers receives an @rover request. Only she sees this: the post itself carries just "@rover". One rover is said, more
// than one is a choice (the default: the last one she used, or the first of her list).
import Portrait from '@/components/Portrait'
import type { MyRovers } from '@/lib/person/client'
import type { RoverAskTexts } from '@/i18n/rover-ask'

export default function RoverChoice({ t, mine, value, onChange, id }: { t: RoverAskTexts; mine: MyRovers; value: string; onChange: (uid: string) => void; id: string }) {
  if (mine.rovers.length === 0) return null
  const label = (r: MyRovers['rovers'][number]) => (r.handle ? `${r.nome} (@${r.handle})` : r.nome)
  const chosen = mine.rovers.find((r) => r.uid === (value || mine.padrao)) ?? mine.rovers[0]
  const face = chosen.rosto ? <Portrait ficha={chosen.rosto} nome={chosen.nome} tamanho={44} decorative /> : null
  return (
    <div className="field rover-choice">
      {mine.rovers.length === 1 ? (
        <p className="rover-choice-one" id={id}>
          {face}
          <span>
            <strong>{t.goesTo}:</strong> <bdi>{label(mine.rovers[0])}</bdi>
          </span>
        </p>
      ) : (
        <>
          <label htmlFor={id}>{t.goesTo}</label>
          <div className="rover-choice-row">
            {face}
            <select id={id} value={value || mine.padrao || mine.rovers[0].uid} onChange={(e) => onChange(e.target.value)} aria-describedby={`${id}-h`}>
              {mine.rovers.map((r) => (
                <option key={r.uid} value={r.uid}>
                  {label(r)}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
      <span id={`${id}-h`} className="help">
        {t.goesToHelp}
      </span>
    </div>
  )
}
