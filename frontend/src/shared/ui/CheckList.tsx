import clsx from 'clsx'
import { Check, ChevronDown } from 'lucide-react'
import { useState } from 'react'

export type CheckItem = { id: string; label: string }

/**
 * Lista de escolha, um item por linha com a caixinha de marcar. O título recolhe e abre a lista.
 * `single`: só um item pode ficar marcado (bolinha em vez de caixinha).
 */
export function CheckList({
  title,
  items,
  selected,
  onToggle,
  single,
  disabled,
  defaultOpen = true,
}: {
  title: string
  items: CheckItem[]
  selected: string[]
  onToggle: (id: string) => void
  single?: boolean
  disabled?: boolean
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const chosen = items.filter((i) => selected.includes(i.id))
  return (
    <div className="overflow-hidden rounded-2xl ring-1 ring-line">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-12 w-full items-center gap-2 bg-slate-50 px-4 text-left">
        <span className="flex-1 text-sm font-semibold text-slate-700">
          {title}
          {!open && chosen.length > 0 && (
            <span className="block truncate text-xs font-normal text-muted">{chosen.map((c) => c.label).join(', ')}</span>
          )}
        </span>
        {chosen.length > 0 && !single && (
          <span className="grid h-6 min-w-6 place-items-center rounded-full bg-brand-600 px-1.5 text-xs font-bold text-white">{chosen.length}</span>
        )}
        <ChevronDown className={clsx('size-5 shrink-0 text-slate-500 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="divide-y divide-line bg-white">
          {items.map((i) => {
            const on = selected.includes(i.id)
            return (
              <li key={i.id}>
                <button
                  type="button"
                  role={single ? 'radio' : 'checkbox'}
                  aria-checked={on}
                  disabled={disabled}
                  onClick={() => onToggle(i.id)}
                  className="flex min-h-12 w-full items-center gap-3 px-4 text-left active:bg-slate-50 disabled:opacity-60"
                >
                  <span
                    className={clsx(
                      'grid size-6 shrink-0 place-items-center',
                      single ? 'rounded-full' : 'rounded-md',
                      on ? 'bg-brand-600 text-white' : 'ring-2 ring-slate-300',
                    )}
                  >
                    {on && <Check className="size-4" strokeWidth={3} />}
                  </span>
                  <span className={clsx('flex-1', on && 'font-semibold')}>{i.label}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
