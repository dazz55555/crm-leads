import { useState } from 'react'
import { cleanTags } from './tracking.js'

export const TagList = ({ tags }) => !!tags?.length && (
  <span className="tags">{tags.map((t) => <span key={t} className="pill">{t}</span>)}</span>
)

// marca as que já existem com um clique; para criar, digite e aperte Enter
export function TagInput({ value, options, onChange }) {
  const [text, setText] = useState('')
  const add = () => {
    if (!text.trim()) return
    onChange(cleanTags([...value, ...cleanTags(text)]))
    setText('')
  }
  const toggle = (tag) => onChange(value.includes(tag) ? value.filter((t) => t !== tag) : [...value, tag])
  const chips = cleanTags([...value, ...options])

  return (
    <fieldset>
      <legend>Tags</legend>
      {!!chips.length && (
        <div className="chips">
          {chips.map((t) => (
            <button type="button" key={t} className="chip" aria-pressed={value.includes(t)} onClick={() => toggle(t)}>{t}</button>
          ))}
        </div>
      )}
      {/* sair do campo também grava: clicar em Salvar não perde o que foi digitado */}
      <input aria-label="Nova tag" placeholder="Nova tag (Enter para adicionar)" value={text}
        onChange={(e) => setText(e.target.value)} onBlur={add}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
    </fieldset>
  )
}
