import { CalendarClock, Gift, MessageCircle, Repeat, UserRoundCheck, Wallet } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { openWhatsApp } from '@/features/orders/api'
import { isOwner, useMe } from '@/features/auth/useMe'
import { useOverdue } from '@/features/recurring/api'
import { usePendingAppointments } from '@/features/scheduling/api'
import { clock, money } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'
import { useContacted, useDailyActions, type ActionItem } from './api'

/** Itens das Ações do dia que vêm do agendamento, do clube e das sugestões de contato. */
export function useDailyActionCount() {
  const pending = usePendingAppointments()
  // Cobrança e sugestões de contato são gestão do clube: só o dono vê.
  const owner = isOwner(useMe().data)
  const overdue = useOverdue(owner)
  const acts = useDailyActions(owner)
  const a = acts.data
  return (
    (pending.data?.requested ?? 0) +
    (overdue.data?.length ?? 0) +
    (a ? a.return_reminders.length + a.near_reward.length + a.subscription_candidates.length : 0)
  )
}

function Row({ icon, tone, title, sub, action }: { icon: ReactNode; tone: string; title: string; sub: string; action: ReactNode }) {
  return (
    <Card className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${tone}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="font-bold break-words">{title}</p>
        <p className="text-sm text-muted break-words">{sub}</p>
      </div>
      {/* No celular o botão desce para a linha de baixo, na largura toda: o texto não fica espremido. */}
      <div className="w-full sm:w-auto [&_a]:block [&_button]:w-full sm:[&_button]:w-auto">{action}</div>
    </Card>
  )
}

const ICONS: Record<string, { icon: ReactNode; tone: string; title: (name: string) => string }> = {
  return: { icon: <Repeat className="size-5" />, tone: 'bg-sky-50 text-sky-700', title: (n) => `Chamar ${n} de volta` },
  reward: { icon: <Gift className="size-5" />, tone: 'bg-violet-50 text-violet-700', title: (n) => `${n} está perto do prêmio` },
  subscription: { icon: <UserRoundCheck className="size-5" />, tone: 'bg-emerald-50 text-emerald-700', title: (n) => `Oferecer plano para ${n}` },
}

export function DailyActions() {
  const pending = usePendingAppointments()
  // Cobrança e sugestões de contato são gestão do clube: só o dono vê.
  const owner = isOwner(useMe().data)
  const overdue = useOverdue(owner)
  const acts = useDailyActions(owner)
  const contacted = useContacted()
  const toast = useToast()
  const contact = (a: ActionItem) => {
    openWhatsApp(a.whatsapp_url)
    contacted.mutate({ customer_id: a.customer_id, kind: a.kind }, { onError: (e) => toast.error(e.message) })
  }
  const suggestions = acts.data ? [...acts.data.return_reminders, ...acts.data.near_reward, ...acts.data.subscription_candidates] : []
  return (
    <>
      {(pending.data?.pending ?? []).map((p) => (
        <Row
          key={p.id}
          icon={<CalendarClock className="size-5" />}
          tone="bg-brand-50 text-brand-600"
          title={`Pedido de horário · ${p.customer_name}`}
          sub={`${new Date(p.starts_at).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'numeric' })} às ${clock(p.starts_at)}`}
          action={
            <Link to="/painel/agenda">
              <Button>Responder</Button>
            </Link>
          }
        />
      ))}
      {(overdue.data ?? []).map((o) => (
        <Row
          key={o.charge.id}
          icon={<Wallet className="size-5" />}
          tone="bg-orange-50 text-receivable"
          title={`Mensalidade atrasada · ${o.customer_name}`}
          sub={`${o.plan_name} · ${money(o.charge.amount_cents)} · ${o.days_late} ${o.days_late === 1 ? 'dia' : 'dias'}`}
          action={
            <Link to="/painel/clube">
              <Button variant="secondary">Cobrar</Button>
            </Link>
          }
        />
      ))}
      {suggestions.map((a) => {
        const look = ICONS[a.kind] ?? ICONS.return!
        return (
          <Row
            key={`${a.kind}-${a.customer_id}`}
            icon={look.icon}
            tone={look.tone}
            title={look.title(a.name.split(' ')[0] ?? a.name)}
            sub={a.detail}
            action={
              <Button variant="secondary" onClick={() => contact(a)} icon={<MessageCircle className="size-5 text-emerald-600" />}>
                WhatsApp
              </Button>
            }
          />
        )
      })}
    </>
  )
}
