import clsx from 'clsx'
import { ChevronDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'

const read = (key: string, fallback: boolean) => {
  try {
    const v = localStorage.getItem(key)
    return v === null ? fallback : v === '1'
  } catch {
    return fallback
  }
}

/** Grupo com título que recolhe e expande. O aparelho lembra a escolha (pela chave). */
export function Collapsible({
  id,
  title,
  action,
  defaultOpen = true,
  children,
}: {
  id: string
  title: ReactNode
  action?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
}) {
  const key = `washflow.aberto.${id}`
  const [open, setOpen] = useState(() => read(key, defaultOpen))
  const toggle = () =>
    setOpen((o) => {
      try {
        localStorage.setItem(key, o ? '0' : '1')
      } catch {
        /* sem armazenamento: só não lembra */
      }
      return !o
    })
  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="flex min-h-12 flex-1 items-center gap-2 rounded-xl text-left text-[15px] font-bold tracking-wide text-slate-500 uppercase"
        >
          {title}
          <ChevronDown className={clsx('ml-auto size-5 transition', open && 'rotate-180')} />
        </button>
        {open && action}
      </div>
      {open && children}
    </section>
  )
}
