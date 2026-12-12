import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarCheck, CalendarClock, CalendarX, Car, Clock, MapPin, MessageCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, unwrap } from '@/api/client'
import { clock, money } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Card, EmptyState, PageLoader, PlateBadge } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'
import type { AppointmentStatus } from './api'

const longDay = (iso: string) => {
  const text = new Date(iso).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const HEAD: Record<AppointmentStatus, { title: string; text: string; tone: string; icon: ReactNode }> = {
  requested: {
    title: 'Pedido enviado',
    text: 'O horário está reservado para você. Assim que o lava-rápido confirmar, avisamos pelo WhatsApp.',
    tone: 'bg-brand-50 text-brand-800',
    icon: <CalendarClock className="size-8" />,
  },
  confirmed: { title: 'Agendamento confirmado', text: 'Te esperamos!', tone: 'bg-emerald-50 text-emerald-800', icon: <CalendarCheck className="size-8" /> },
  rejected: {
    title: 'Não foi possível atender neste horário',
    text: 'Fale com o lava-rápido pelo WhatsApp ou escolha outro horário.',
    tone: 'bg-orange-50 text-orange-800',
    icon: <CalendarX className="size-8" />,
  },
  expired: {
    title: 'Pedido sem resposta',
    text: 'O lava-rápido não conseguiu responder a tempo. Chame no WhatsApp ou escolha outro horário.',
    tone: 'bg-orange-50 text-orange-800',
    icon: <CalendarX className="size-8" />,
  },
  cancelled: { title: 'Agendamento cancelado', text: 'Quando quiser, é só agendar de novo.', tone: 'bg-slate-100 text-slate-700', icon: <CalendarX className="size-8" /> },
  arrived: { title: 'Atendimento realizado', text: 'Obrigado pela visita!', tone: 'bg-emerald-50 text-emerald-800', icon: <Car className="size-8" /> },
  no_show: { title: 'Falta registrada', text: 'Quando quiser, é só agendar de novo.', tone: 'bg-slate-100 text-slate-700', icon: <CalendarX className="size-8" /> },
}

/** Página do agendamento para o cliente: situação, detalhes e cancelamento. */
export function AppointmentPage() {
  const { slug = '', token = '' } = useParams()
  const qc = useQueryClient()
  const toast = useToast()
  const base = { params: { path: { slug, token } } }
  const key = ['public-appointment', slug, token]
  const page = useQuery({
    queryKey: key,
    queryFn: () => unwrap(api.GET('/api/public/{slug}/appointments/{token}', base)),
    retry: false,
    refetchInterval: 30_000,
  })
  const cancel = useMutation({
    mutationFn: () => unwrap(api.POST('/api/public/{slug}/appointments/{token}/cancel', base)),
    onSuccess: (data) => qc.setQueryData(key, data),
    onError: (e) => toast.error((e as Error).message),
  })

  if (page.isLoading) return <PageLoader />
  if (!page.data)
    return (
      <div className="grid min-h-full place-items-center p-6">
        <EmptyState icon={<Car className="size-8" />} title="Agendamento não encontrado" text="Confira o link recebido." />
      </div>
    )
  const a = page.data
  const head = HEAD[a.status]
  const whats = a.shop_whatsapp ? `https://wa.me/${a.shop_whatsapp}` : null
  const again = a.status !== 'requested' && a.status !== 'confirmed'

  return (
    <div className="min-h-full bg-surface pb-16">
      <header className="bg-gradient-to-br from-brand-700 via-brand-600 to-aqua-500 px-5 pt-8 pb-16 text-white">
        <div className="mx-auto max-w-xl">
          <p className="text-sm font-semibold tracking-wide text-white/80 uppercase">{a.shop_name}</p>
          <h1 className="mt-1 text-3xl font-extrabold">Seu agendamento</h1>
        </div>
      </header>
      <main className="mx-auto -mt-10 flex max-w-xl flex-col gap-4 px-4">
        <Card className={`flex items-start gap-4 p-5 ${head.tone}`}>
          {head.icon}
          <div>
            <p className="text-xl font-extrabold">{head.title}</p>
            <p className="mt-1">{head.text}</p>
            {a.reject_reason && <p className="mt-2 font-semibold">{a.reject_reason}</p>}
            {a.suggestion && <p className="mt-1">Sugestão do lava-rápido: {a.suggestion}</p>}
          </div>
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <p className="flex items-center gap-2 text-lg font-bold">
            <Clock className="size-5 text-brand-600" /> {longDay(a.starts_at)} às {clock(a.starts_at)}
          </p>
          {a.plate && (
            <div className="flex items-center gap-3">
              <PlateBadge plate={a.plate} size="sm" />
            </div>
          )}
          <ul className="divide-y divide-line">
            {a.services.map((s) => (
              <li key={s.service_id} className="flex justify-between py-2">
                <span>{s.description}</span>
                <span className="tabular font-semibold">{money(s.price_cents)}</span>
              </li>
            ))}
          </ul>
          {a.discount_cents > 0 && (
            <p className="flex justify-between font-semibold text-emerald-700">
              <span>{a.discount_label ?? 'Desconto'}</span>
              <span className="tabular">− {money(a.discount_cents)}</span>
            </p>
          )}
          <p className="flex justify-between text-lg font-extrabold">
            <span>Total</span>
            <span className="tabular">{money(a.total_cents)}</span>
          </p>
          {a.shop_address && (
            <p className="flex items-start gap-2 text-muted">
              <MapPin className="mt-0.5 size-5 shrink-0" /> {a.shop_address}
            </p>
          )}
        </Card>
        {whats && (
          <a href={whats} className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-ready text-lg font-bold text-white">
            <MessageCircle className="size-6" /> Falar com o lava-rápido
          </a>
        )}
        {again && (
          <Link to={`/c/${slug}`} className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-white text-lg font-bold text-brand-700 ring-1 ring-line">
            <CalendarCheck className="size-6" /> Agendar outro horário
          </Link>
        )}
        {a.can_cancel && (
          <Button variant="danger" size="lg" loading={cancel.isPending} onClick={() => cancel.mutate()}>
            Cancelar agendamento
          </Button>
        )}
        {!a.can_cancel && (a.status === 'confirmed' || a.status === 'requested') && (
          <p className="text-center text-sm text-muted">Cancelamento pela página só até {a.cancel_hours} h antes. Depois, avise pelo WhatsApp.</p>
        )}
      </main>
    </div>
  )
}
