import clsx from 'clsx'
import { LogIn } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Order } from '@/api/client'
import { clock, dateTime, dayBR } from '@/lib/format'
import { Card } from '@/shared/ui/primitives'
import { STATUS_STYLE } from '@/shared/ui/StatusPill'
import { durationLabel, stageTimes, type StageTime } from './stageTimes'

/** Bloco da OS com a entrada e o tempo em cada etapa, que se preenche conforme o carro avança. */
export function TimesCard({ order: o }: { order: Order }) {
  const [now, setNow] = useState(() => Date.now())
  const stages = stageTimes(o, now)
  const counting = stages.some((s) => s.running)
  useEffect(() => {
    if (!counting) return
    const timer = setInterval(() => setNow(Date.now()), 10_000)
    return () => clearInterval(timer)
  }, [counting])

  // Só a hora; com a data quando o carro virou o dia no pátio.
  const hour = (iso: string) => (dayBR(iso) === dayBR(o.created_at) ? clock(iso) : dateTime(iso))
  const detail = (s: StageTime) => {
    if (s.skipped) return 'Foi direto para pronto'
    if (!s.from) return null
    return s.to ? `${hour(s.from)} até ${hour(s.to)}` : `Desde ${hour(s.from)}`
  }

  return (
    <Card className="p-4">
      <h2 className="text-lg font-bold">Tempos</h2>
      <ul className="mt-1 divide-y divide-line">
        <li className="flex items-center gap-3 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">
            <LogIn className="size-5" />
          </span>
          <span className="min-w-0 flex-1 font-semibold">
            Entrada
            <span className="tabular block text-sm font-normal text-muted">{dayBR(o.created_at)}</span>
          </span>
          <span className="tabular shrink-0 text-lg font-bold">{clock(o.created_at)}</span>
        </li>
        {stages.map((s) => {
          const { className: tone, icon: Icon } = STATUS_STYLE[s.kind]
          const text = detail(s)
          return (
            <li key={s.kind} className="flex items-center gap-3 py-3 last:pb-0">
              <span className={clsx('grid size-10 shrink-0 place-items-center rounded-xl', s.from ? tone : 'bg-slate-50 text-slate-300')}>
                <Icon className="size-5" />
              </span>
              <span className={clsx('min-w-0 flex-1 font-semibold', !s.from && 'text-slate-400')}>
                {s.label}
                {text && <span className="tabular block text-sm font-normal text-muted">{text}</span>}
              </span>
              <span className={clsx('tabular shrink-0 text-right text-lg font-bold', s.minutes === null && 'text-slate-300')}>
                {s.minutes === null || s.skipped ? '—' : durationLabel(s.minutes)}
                {s.running && <span className="block text-sm font-semibold text-brand-700">contando</span>}
              </span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
