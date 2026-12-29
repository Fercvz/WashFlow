import clsx from 'clsx'
import { CalendarCheck, CalendarX, Check, Clock, MessageCircle, UserX, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useWhatsApp } from '@/features/orders/useWhatsApp'
import { clock, dateTime, money, phoneBR } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Card, Field, PlateBadge } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { StatusPill } from '@/shared/ui/StatusPill'
import { beep, isoDay, STATUS_LABEL, useAppointmentActions, usePendingAppointments, type Appointment } from './api'

const KIND = {
  requested: 'waiting',
  confirmed: 'progress',
  arrived: 'done',
  rejected: 'cancelled',
  expired: 'cancelled',
  cancelled: 'cancelled',
  no_show: 'receivable',
} as const

export function StatusBadge({ status }: { status: Appointment['status'] }) {
  return <StatusPill kind={KIND[status]}>{STATUS_LABEL[status]}</StatusPill>
}

const DOT = {
  requested: 'bg-brand-500',
  confirmed: 'bg-brand-500',
  arrived: 'bg-done',
  rejected: 'bg-red-500',
  expired: 'bg-red-500',
  cancelled: 'bg-red-500',
  no_show: 'bg-red-500',
} as const

/** Bolinha no lugar do texto: verde = cliente veio, vermelha = não veio (ou cancelado). */
export function StatusDot({ status }: { status: Appointment['status'] }) {
  return (
    <span className={clsx('size-3 shrink-0 rounded-full', DOT[status])} title={STATUS_LABEL[status]} role="img" aria-label={STATUS_LABEL[status]} />
  )
}

function Summary({ a, withDate, compact }: { a: Appointment; withDate?: boolean; compact?: boolean }) {
  return (
    <div className={clsx('flex min-w-0 flex-1 gap-3', compact ? 'items-center' : 'items-start')}>
      <span
        className={clsx(
          'tabular grid shrink-0 place-items-center font-extrabold',
          compact ? 'h-6 text-base' : 'h-14 min-w-16 rounded-xl bg-slate-100 px-2 text-xl',
        )}
      >
        {withDate ? dateTime(a.starts_at) : clock(a.starts_at)}
      </span>
      <div className="min-w-0">
        <p className={clsx('truncate font-bold', !compact && 'text-lg')}>{a.customer_name}</p>
        <p className={clsx(compact ? 'line-clamp-2 text-sm text-muted' : 'truncate text-slate-600')}>
          {a.items.map((i) => i.description).join(', ')} · {money(a.total_cents)}
        </p>
        <div className={clsx('mt-1 flex-wrap items-center gap-2 text-sm text-muted', compact ? 'hidden' : 'flex')}>
          {a.plate && <PlateBadge plate={a.plate} size="sm" />}
          {a.vehicle_model && <span>{a.vehicle_model}</span>}
          <span>{phoneBR(a.whatsapp)}</span>
        </div>
      </div>
    </div>
  )
}

/** Recusa com sugestão de outro horário: o WhatsApp abre com a mensagem pronta. */
export function RejectSheet({ appointment, onClose }: { appointment: Appointment | null; onClose: () => void }) {
  const actions = useAppointmentActions()
  const toast = useToast()
  const sendWhatsApp = useWhatsApp()
  const [reason, setReason] = useState('')
  const [suggestion, setSuggestion] = useState('')
  const submit = async () => {
    if (!appointment) return
    try {
      const res = await actions.reject.mutateAsync({ id: appointment.id, reason: reason || null, suggestion: suggestion || null })
      sendWhatsApp(res.whatsapp_url)
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  return (
    <Sheet
      open={!!appointment}
      onClose={onClose}
      title="Recusar pedido"
      footer={
        <Button block size="lg" variant="danger" loading={actions.reject.isPending} onClick={submit} icon={<MessageCircle className="size-5" />}>
          Recusar e avisar no WhatsApp
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Motivo (opcional)" placeholder="Ex.: estamos com a agenda cheia" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Field label="Sugerir outro horário (opcional)" placeholder="Ex.: amanhã às 14h" value={suggestion} onChange={(e) => setSuggestion(e.target.value)} />
      </div>
    </Sheet>
  )
}

/** Pedido esperando resposta: aceitar ou recusar, os dois abrem o WhatsApp. */
export function RequestCard({ a, actor, onReject }: { a: Appointment; actor?: string | null; onReject: (a: Appointment) => void }) {
  const actions = useAppointmentActions()
  const toast = useToast()
  const sendWhatsApp = useWhatsApp()
  const accept = async () => {
    try {
      const res = await actions.confirm.mutateAsync({ id: a.id, actor })
      sendWhatsApp(res.whatsapp_url, `Agendamento de ${a.customer_name} confirmado.`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  return (
    <Card className="flex flex-col gap-4 p-4 ring-2 ring-brand-200 sm:flex-row sm:items-center">
      <Summary a={a} withDate />
      <div className="flex gap-2">
        <Button size="lg" variant="success" loading={actions.confirm.isPending} onClick={accept} icon={<Check className="size-6" strokeWidth={3} />}>
          Aceitar
        </Button>
        <Button size="lg" variant="secondary" onClick={() => onReject(a)} icon={<X className="size-6" />}>
          Recusar
        </Button>
      </div>
      {a.expires_at && (
        <p className="flex items-center gap-1 text-sm text-muted sm:hidden">
          <Clock className="size-4" /> Responder até {dateTime(a.expires_at)}
        </p>
      )}
    </Card>
  )
}

/** Agendamento confirmado de hoje: Chegou abre a entrada já preenchida. */
export function TodayCard({
  a,
  entryPath,
  compact,
  tools,
}: {
  a: Appointment
  entryPath: string
  compact?: boolean
  /** Ícones dentro do cartão, à direita (na agenda: lembrete e cancelar). */
  tools?: ReactNode
}) {
  const navigate = useNavigate()
  const actions = useAppointmentActions()
  const toast = useToast()
  const noShow = async () => {
    try {
      await actions.noShow.mutateAsync({ id: a.id })
      toast.success(`Falta de ${a.customer_name} registrada.`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  return (
    <Card className={clsx('flex flex-col sm:flex-row sm:items-center', compact ? 'gap-2 px-3 py-2.5' : 'gap-4 p-4')}>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Summary a={a} compact={compact} />
        {tools && <div className="-mr-1 flex shrink-0 items-center">{tools}</div>}
      </div>
      {/* Na agenda (compacta), Chegou e Não veio só aparecem a partir do dia do agendamento. */}
      {(!compact || isoDay(new Date(a.starts_at)) <= isoDay(new Date())) && (
        <div className="flex gap-2">
          <Button size={compact ? 'md' : 'lg'} onClick={() => navigate(`${entryPath}?agendamento=${a.id}`)} icon={<CalendarCheck className="size-6" />}>
            Chegou
          </Button>
          <Button size={compact ? 'md' : 'lg'} variant="secondary" loading={actions.noShow.isPending} onClick={noShow} icon={<UserX className="size-6" />}>
            Não veio
          </Button>
        </div>
      )}
    </Card>
  )
}

/** Faixa de agendamentos no Início do tablet, com bipe quando chega pedido novo. */
/** Toca um aviso quando chega pedido de agendamento novo. Fica ligado em qualquer aba do pátio. */
export function useAppointmentBeep() {
  const pending = usePendingAppointments()
  const last = useRef<number | null>(null)
  const count = pending.data?.requested ?? 0
  useEffect(() => {
    if (last.current !== null && count > last.current) beep()
    last.current = count
  }, [count])
  return pending
}

export function TabletAppointments() {
  const pending = usePendingAppointments()
  const [rejecting, setRejecting] = useState<Appointment | null>(null)

  if (!pending.data || (pending.data.pending.length === 0 && pending.data.today.length === 0)) return null
  return (
    <section className="flex flex-col gap-4">
      {pending.data.pending.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 text-2xl font-extrabold">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-600 text-white">
              <CalendarX className="size-6" />
            </span>
            Pedidos de agendamento
            <span className="tabular rounded-full bg-brand-600 px-3 py-0.5 text-lg text-white">{pending.data.pending.length}</span>
          </h2>
          {pending.data.pending.map((a) => (
            <RequestCard key={a.id} a={a} onReject={setRejecting} />
          ))}
        </div>
      )}
      {pending.data.today.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 text-2xl font-extrabold">
            <span className="grid size-10 place-items-center rounded-xl bg-green-50 text-done">
              <CalendarCheck className="size-6" />
            </span>
            Agendados para hoje
          </h2>
          <div className="grid gap-3 xl:grid-cols-2">
            {pending.data.today.map((a) => (
              <TodayCard key={a.id} a={a} entryPath="/patio/entrada" />
            ))}
          </div>
        </div>
      )}
      <RejectSheet appointment={rejecting} onClose={() => setRejecting(null)} />
    </section>
  )
}

/** Botão só com ícone dentro do cartão (o nome aparece para leitor de tela e ao segurar). */
export function CardIcon({ label, onClick, children, tone }: { label: string; onClick: () => void; children: ReactNode; tone?: 'danger' }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={clsx(
        'grid size-11 place-items-center rounded-full transition active:scale-95',
        tone === 'danger' ? 'text-red-600 hover:bg-red-50' : 'text-brand-700 hover:bg-brand-50',
      )}
    >
      {children}
    </button>
  )
}
