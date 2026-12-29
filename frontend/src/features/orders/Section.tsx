import clsx from 'clsx'
import { ChevronDown, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Card } from '@/shared/ui/primitives'

/** Bloco da OS que recolhe: ícone colorido, título, ação e a seta. O aparelho lembra se estava aberto. */
export function Section({
  id,
  icon: Icon,
  tone = 'bg-brand-50 text-brand-700',
  title,
  action,
  summary,
  children,
}: {
  id: string
  icon: LucideIcon
  tone?: string
  title: string
  action?: ReactNode
  /** O que continua à vista com o bloco recolhido (ex.: o valor total). */
  summary?: ReactNode
  children: ReactNode
}) {
  const key = `washflow.aberto.${id}`
  const [isOpen, setOpen] = useState(() => {
    try {
      return localStorage.getItem(key) !== '0'
    } catch {
      return true
    }
  })
  const toggle = () => {
    try {
      localStorage.setItem(key, isOpen ? '0' : '1')
    } catch {
      /* sem armazenamento: só não lembra */
    }
    setOpen(!isOpen)
  }
  return (
    <Card>
      <div className="flex items-center py-2 pr-1 pl-4">
        <button type="button" onClick={toggle} aria-expanded={isOpen} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-left">
          <span className={clsx('grid size-10 shrink-0 place-items-center rounded-xl', tone)}>
            <Icon className="size-5" />
          </span>
          <span className="min-w-0 flex-1 text-lg font-bold">{title}</span>
        </button>
        {isOpen ? action : summary}
        <button type="button" onClick={toggle} aria-label={`${isOpen ? 'Recolher' : 'Abrir'} ${title}`} className="grid h-14 w-12 shrink-0 place-items-center text-slate-500">
          <ChevronDown className={clsx('size-5 transition', isOpen && 'rotate-180')} />
        </button>
      </div>
      {isOpen && <div className="px-4 pb-4">{children}</div>}
    </Card>
  )
}
