import { useEffect } from 'react'
import { QUICK_DATES, inDays, dueInfo, stageColor } from './db.js'

// com texto, o WhatsApp abre a conversa com ele já na caixa, sem enviar
export const waLink = (phone, text) =>
  `https://web.whatsapp.com/send?phone=${phone}` + (text ? `&text=${encodeURIComponent(text)}` : '')

export const Dot = ({ color }) => <i className="dot" style={{ '--c': color }} />

export function Due({ date }) {
  const due = dueInfo(date)
  return due && <span className={'due ' + due.tone}>{due.label}</span>
}

export function StageChips({ stages, value, onChange }) {
  return (
    <div className="chips" role="radiogroup" aria-label="Etapa">
      {stages.map((s) => (
        <button type="button" key={s.id} role="radio" aria-checked={s.id === Number(value)} className="chip"
          style={{ '--c': stageColor(s, stages) }} onClick={() => onChange(s.id)}>
          <i className="dot" />{s.name}
        </button>
      ))}
    </div>
  )
}

export function DateChips({ value, onChange }) {
  return (
    <div className="chips">
      {QUICK_DATES.map(([label, days]) => (
        <button type="button" key={days} className="chip" aria-pressed={value === inDays(days)}
          onClick={() => onChange(inDays(days))}>{label}</button>
      ))}
    </div>
  )
}

export function Toast({ toast, onDone }) {
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(onDone, 5000)
    return () => clearTimeout(t)
  }, [toast, onDone])
  return (
    <div aria-live="polite">
      {toast && (
        <div className="toast">
          <span>{toast.message}</span>
          {toast.undo && <button onClick={() => { onDone(); toast.undo() }}>Desfazer</button>}
        </div>
      )}
    </div>
  )
}
