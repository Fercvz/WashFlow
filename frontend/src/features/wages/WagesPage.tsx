import { CalendarDays, ChevronLeft, ChevronRight, HandCoins, Plus, UserRound, Users, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { isoDate } from '@/features/insights/api'
import { EmployeeSheet } from '@/features/panel/EmployeeSheet'
import { dateBR, money } from '@/lib/format'
import { BottomBar } from '@/shared/ui/BottomBar'
import { Button } from '@/shared/ui/Button'
import { IconTile, List, ListRow, PageTitle, Stat } from '@/shared/ui/Layout'
import { Badge, Card, EmptyState, PageLoader } from '@/shared/ui/primitives'
import { PRESENCE_LABELS, useWageDay, type DayRow } from './api'
import { shiftDay } from './wages'
import { WageSheet } from './WageSheet'

/** Equipe do dia: quem veio e quanto recebeu. Só o dono abre. */
export function WagesPage() {
  const today = isoDate(new Date())
  const [day, setDay] = useState(today)
  const [editing, setEditing] = useState<DayRow | null>(null)
  const [adding, setAdding] = useState(false)
  const q = useWageDay(day)
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 lg:px-8 lg:py-8">
      <PageTitle
        title="Diárias"
        action={
          <Link to="/painel/numeros?aba=diarias" className="flex h-11 items-center gap-0.5 font-semibold text-brand-700">
            Ver histórico <ChevronRight className="size-5" />
          </Link>
        }
      />
      <div className="flex flex-col gap-4">
        <DayPicker day={day} today={today} onChange={setDay} />
        {q.isError && <Card className="p-5 text-red-700">{q.error.message}</Card>}
        {q.isLoading && <PageLoader />}
        {q.data && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Stat icon={Wallet} label="Total do dia" value={money(q.data.total_cents)} />
              <Stat icon={HandCoins} tone="money" label="A pagar" value={money(q.data.due_cents)} warn={q.data.due_cents > 0} />
            </div>
            {q.data.rows.length === 0 ? (
              <Card>
                <EmptyState icon={<Users className="size-7" />} title="Nenhum funcionário" text="Cadastre quem trabalha com você para lançar as diárias." />
              </Card>
            ) : (
              <List>
                {q.data.rows.map((r) => (
                  <PersonRow key={r.employee_id} row={r} onClick={() => setEditing(r)} />
                ))}
              </List>
            )}
          </>
        )}
      </div>
      <BottomBar>
        <Button size="lg" onClick={() => setAdding(true)} icon={<Plus className="size-6" />}>
          Novo funcionário
        </Button>
      </BottomBar>
      {adding && <EmployeeSheet employee={null} onClose={() => setAdding(false)} />}
      {editing && <WageSheet day={day} employeeId={editing.employee_id} name={editing.name} wage={editing.wage} onClose={() => setEditing(null)} />}
    </div>
  )
}

function PersonRow({ row: { name, wage }, onClick }: { row: DayRow; onClick: () => void }) {
  return (
    <ListRow
      onClick={onClick}
      leading={<IconTile icon={UserRound} size="sm" tone={!wage || wage.presence === 'absent' ? 'neutral' : 'brand'} />}
      title={name}
      subtitle={wage ? PRESENCE_LABELS[wage.presence] : 'Toque para lançar'}
      trailing={
        !wage ? (
          <Badge>Não lançado</Badge>
        ) : wage.total_cents > 0 ? (
          <>
            <span className="tabular font-bold">{money(wage.total_cents)}</span>
            <PaidBadge paid={wage.paid} />
          </>
        ) : wage.presence === 'absent' ? null : (
          <Badge>Sem valor</Badge>
        )
      }
    />
  )
}

export function PaidBadge({ paid }: { paid: boolean }) {
  return <Badge tone={paid ? 'done' : 'receivable'}>{paid ? 'Pago' : 'A pagar'}</Badge>
}

function DayPicker({ day, today, onChange }: { day: string; today: string; onChange: (d: string) => void }) {
  const label =
    day === today ? 'Hoje' : day === shiftDay(today, -1) ? 'Ontem' : new Date(day + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long' })
  const arrow = 'grid size-14 shrink-0 place-items-center rounded-xl text-brand-700 active:bg-slate-100 disabled:text-slate-300'
  return (
    <Card className="flex items-center gap-1 p-1">
      <button type="button" className={arrow} onClick={() => onChange(shiftDay(day, -1))} aria-label="Dia anterior">
        <ChevronLeft className="size-7" />
      </button>
      <label className="relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center">
        <span className="font-bold first-letter:uppercase">{label}</span>
        <span className="tabular flex items-center gap-1.5 text-slate-600">
          {dateBR(day)} <CalendarDays className="size-4" />
        </span>
        {/* O campo fica invisível por cima: a data aparece sempre como dd/mm/aaaa. */}
        <input
          type="date"
          aria-label="Escolher o dia"
          value={day}
          max={today}
          onChange={(e) => e.target.value && e.target.value <= today && onChange(e.target.value)}
          onClick={(e) => e.currentTarget.showPicker?.()}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>
      <button type="button" className={arrow} onClick={() => onChange(shiftDay(day, 1))} disabled={day >= today} aria-label="Próximo dia">
        <ChevronRight className="size-7" />
      </button>
    </Card>
  )
}
