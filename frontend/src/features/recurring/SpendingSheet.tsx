import { ClipboardList } from 'lucide-react'
import { Link } from 'react-router-dom'
import { dayBR, money } from '@/lib/format'
import { Card, EmptyState, PageLoader } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useSpending } from './api'
import { ClubIcon } from './ClubIcons'

/** Ao tocar no gasto total: lavagens, mensalidades e pacotes, cada real uma vez só. */
export function SpendingSheet({ open, onClose, customerId }: { open: boolean; onClose: () => void; customerId: string }) {
  const q = useSpending(customerId, open)
  const d = q.data
  return (
    <Sheet open={open} onClose={onClose} title="Gasto total" wide>
      {!d ? (
        <PageLoader />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="tabular text-4xl font-extrabold tracking-tight">{money(d.total_cents)}</p>
          <div className="flex flex-col gap-2 rounded-2xl bg-slate-50 p-4">
            {[
              ['Lavagens', d.washes_cents],
              ['Mensalidades da assinatura', d.subscriptions_cents],
              ['Pacotes comprados', d.packages_cents],
            ].map(([label, cents]) => (
              <p key={label} className="flex items-center justify-between gap-3">
                <span className="text-slate-600">{label}</span>
                <span className="tabular font-bold">{money(Number(cents))}</span>
              </p>
            ))}
          </div>
          <Card className="divide-y divide-line">
            {d.items.length === 0 && <EmptyState icon={<ClipboardList className="size-7" />} title="Nenhum gasto ainda" />}
            {d.items.map((i, n) => {
              const body = (
                <>
                  {i.kind === 'wash' ? (
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600">
                      <ClipboardList className="size-4" />
                    </span>
                  ) : (
                    <ClubIcon kind={i.kind === 'subscription' ? 'subscription' : 'package'} />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{i.title}</p>
                    {i.detail && <p className="text-sm text-muted">{i.detail}</p>}
                    <p className="text-xs text-muted">{dayBR(i.when)}</p>
                  </div>
                  <span className="tabular shrink-0 font-bold">{money(i.amount_cents)}</span>
                </>
              )
              return i.order_id ? (
                <Link key={n} to={`/painel/os/${i.order_id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                  {body}
                </Link>
              ) : (
                <div key={n} className="flex items-center gap-3 px-4 py-3">
                  {body}
                </div>
              )
            })}
          </Card>
        </div>
      )}
    </Sheet>
  )
}
