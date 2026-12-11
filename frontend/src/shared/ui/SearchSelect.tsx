import clsx from 'clsx'
import { Check, ChevronDown, Search } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'

/**
 * Lista com busca para o tablet: toque no campo, digite um pedaço do nome e toque na opção.
 * O que não está na lista também vale (ex.: um modelo raro): aparece "Usar ...".
 */
export function SearchSelect({
  label,
  value,
  onChange,
  options,
  search,
  placeholder,
  className,
  openOnFocus = true,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: string[]
  search: (options: string[], query: string) => string[]
  placeholder?: string
  className?: string
  /** false: a lista só aparece depois que a pessoa começa a digitar (listas muito grandes). */
  openOnFocus?: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const results = useMemo(() => search(options, query), [options, query, search])
  const typed = query.trim()
  const exact = results.some((r) => r.toLowerCase() === typed.toLowerCase())
  const showList = open && (openOnFocus || typed.length > 0)

  const pick = (v: string) => {
    onChange(v)
    setQuery('')
    setOpen(false)
    input.current?.blur()
  }

  return (
    <div className={clsx('relative flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-semibold text-slate-700">
        {label}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          ref={input}
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          autoComplete="off"
          value={open ? query : value}
          placeholder={open && value ? value : placeholder}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => (setQuery(e.target.value), setOpen(true))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (results[0]) pick(results[0])
              else if (typed) pick(typed)
            }
            if (e.key === 'Escape') setOpen(false)
          }}
          className="h-12 w-full rounded-xl bg-white pr-11 pl-12 text-base ring-1 ring-line transition placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500"
        />
        {openOnFocus && <ChevronDown className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-slate-400" />}
      </div>
      {showList && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute top-full right-0 left-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-xl bg-white p-1 shadow-float ring-1 ring-line"
        >
          {results.map((r) => (
            <li key={r} role="option" aria-selected={r === value}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(r)}
                className={clsx(
                  'flex min-h-12 w-full items-center justify-between gap-2 rounded-lg px-4 text-left text-base hover:bg-slate-50',
                  r === value && 'bg-brand-50 font-semibold text-brand-800',
                )}
              >
                {r}
                {r === value && <Check className="size-5" />}
              </button>
            </li>
          ))}
          {!results.length && !typed && <li className="px-4 py-3 text-muted">Nada encontrado.</li>}
          {!results.length && typed && <li className="px-4 pt-3 pb-1 text-sm text-muted">Não está na lista. Pode usar o que digitou:</li>}
          {typed && !exact && (
            <li>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(typed)}
                className="flex min-h-12 w-full items-center rounded-lg px-4 text-left font-semibold text-brand-700 hover:bg-brand-50"
              >
                Usar “{typed}”
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
