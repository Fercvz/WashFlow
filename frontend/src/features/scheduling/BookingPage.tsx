import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { CalendarCheck, Car, Check, Clock, MapPin, MessageCircle } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, newKey, unwrap } from '@/api/client'
import { maskPhone } from '@/features/tablet/entry/draft'
import { clock, money } from '@/lib/format'
import { cleanPlate, formatPlate, isValidPlate } from '@/lib/plate'
import { Button } from '@/shared/ui/Button'
import { Card, EmptyState, PageLoader } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'
import { addDays, groupHours, isoDay } from './api'

const shortDay = (day: string) => {
  const d = new Date(`${day}T12:00:00`)
  return {
    week: d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''),
    dayNum: d.getDate(),
    month: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''),
    long: d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }),
  }
}

/** Um bloco numerado da página. Fica apagado até o passo anterior ser preenchido. */
function Section({
  n,
  title,
  done,
  locked,
  lockedText,
  children,
}: {
  n: number
  title: string
  done: boolean
  locked?: boolean
  lockedText?: string
  children: ReactNode
}) {
  return (
    <Card className="flex flex-col gap-3 p-4" aria-label={title}>
      <h2 className="flex items-center gap-2.5 text-lg font-extrabold">
        <span className={clsx('grid size-7 shrink-0 place-items-center rounded-full text-sm', done ? 'bg-ready text-white' : 'bg-brand-600 text-white')}>
          {done ? <Check className="size-4" /> : n}
        </span>
        {title}
      </h2>
      {locked ? <p className="text-muted">{lockedText}</p> : children}
    </Card>
  )
}

/** Página pública do lava-rápido: agendamento numa tela só, pensada para o celular. */
export function BookingPage() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const key = useRef(newKey())
  const shop = useQuery({
    queryKey: ['public-shop', slug],
    queryFn: () => unwrap(api.GET('/api/public/{slug}', { params: { path: { slug } } })),
    retry: false,
  })
  const [plate, setPlate] = useState('')
  const [typeId, setTypeId] = useState('')
  const [services, setServices] = useState<string[]>([])
  const [day, setDay] = useState(() => isoDay(new Date()))
  const [slot, setSlot] = useState<string | null>(null)
  const [who, setWho] = useState({ name: '', whatsapp: '', email: '' })

  const slots = useQuery({
    queryKey: ['public-slots', slug, day, typeId, services],
    queryFn: () =>
      unwrap(
        api.GET('/api/public/{slug}/slots', {
          params: { path: { slug }, query: { day, vehicle_type_id: typeId, service_ids: services } },
        }),
      ),
    enabled: !!typeId && services.length > 0,
  })

  const book = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/public/{slug}/appointments', {
          params: { path: { slug } },
          body: {
            idempotency_key: key.current,
            starts_at: slot ?? '',
            vehicle_type_id: typeId,
            service_ids: services,
            name: who.name.trim(),
            whatsapp: who.whatsapp,
            email: who.email.trim(),
            plate: cleanPlate(plate),
          },
        }),
      ),
    onSuccess: (res) => navigate(`/c/${slug}/a/${res.token}`, { replace: true }),
    onError: (e) => {
      toast.error((e as Error).message)
      key.current = newKey()
      setSlot(null)
      slots.refetch()
    },
  })

  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(isoDay(new Date()), i)), [])
  if (shop.isLoading) return <PageLoader />
  if (!shop.data)
    return (
      <div className="grid min-h-full place-items-center p-6">
        <EmptyState icon={<Car className="size-8" />} title="Página não encontrada" text="Confira o endereço com o lava-rápido." />
      </div>
    )
  const s = shop.data
  const offered = s.services.filter((sv) => typeId && sv.prices[typeId] != null)
  const total = services.reduce((sum, id) => sum + (s.services.find((sv) => sv.id === id)?.prices[typeId] ?? 0), 0)
  const whatsLink = s.whatsapp ? `https://wa.me/${s.whatsapp}` : null
  const phoneOk = [10, 11].includes(who.whatsapp.replace(/\D/g, '').length)
  const step1 = isValidPlate(plate) && !!typeId
  const step4 = who.name.trim().length >= 2 && phoneOk && /^\S+@\S+\.\S+$/.test(who.email.trim())
  const ready = step1 && services.length > 0 && !!slot && step4

  return (
    <div className="min-h-full bg-surface pb-28">
      <header className="bg-gradient-to-br from-brand-700 via-brand-600 to-aqua-500 px-5 pt-6 pb-14 text-white">
        <div className="mx-auto max-w-xl">
          <h1 className="text-3xl font-extrabold">{s.name}</h1>
          {s.address && (
            <p className="mt-2 flex items-start gap-2 text-white/90">
              <MapPin className="mt-0.5 size-5 shrink-0" /> {s.address}
            </p>
          )}
          {s.hours.length > 0 && (
            <div className="mt-3 flex items-start gap-2 text-[15px] text-white/90">
              <Clock className="mt-0.5 size-5 shrink-0" />
              <ul className="flex flex-col gap-0.5">
                {groupHours(s.hours).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto -mt-10 flex max-w-xl flex-col gap-3 px-3">
        {!s.online_enabled ? (
          <Card className="flex flex-col items-center gap-4 p-6 text-center">
            <CalendarCheck className="size-10 text-brand-600" />
            <p className="text-lg font-semibold">O agendamento online não está disponível agora.</p>
            {whatsLink && (
              <a href={whatsLink} className="inline-flex h-14 items-center gap-2 rounded-2xl bg-ready px-6 text-lg font-bold text-white">
                <MessageCircle className="size-6" /> Chamar no WhatsApp
              </a>
            )}
          </Card>
        ) : (
          <>
            <Section n={1} title="Seu carro" done={step1}>
              {/* Tudo numa linha: o rótulo e, na frente, o campo. */}
              <label className="flex items-center gap-3">
                <span className="w-24 shrink-0 font-semibold text-slate-700">Placa</span>
                <input
                  autoCapitalize="characters"
                  autoComplete="off"
                  placeholder="ABC1D23"
                  aria-invalid={plate.length >= 7 && !isValidPlate(plate)}
                  value={formatPlate(plate)}
                  onChange={(e) => setPlate(cleanPlate(e.target.value))}
                  className={clsx(
                    'tabular h-12 w-full min-w-0 rounded-xl bg-white px-3 font-mono text-lg font-bold tracking-wider uppercase ring-1 placeholder:font-normal placeholder:text-slate-300 focus:ring-2',
                    plate.length >= 7 && !isValidPlate(plate) ? 'ring-red-400 focus:ring-red-500' : 'ring-line focus:ring-brand-500',
                  )}
                />
              </label>
              {plate.length >= 7 && !isValidPlate(plate) && <p className="-mt-1 pl-27 text-sm font-medium text-red-600">Placa inválida.</p>}
              <label className="flex items-center gap-3">
                <span className="w-24 shrink-0 text-sm leading-tight font-semibold text-slate-700">Tipo de veículo</span>
                <select
                  value={typeId}
                  onChange={(e) => {
                    setTypeId(e.target.value)
                    setServices([])
                    setSlot(null)
                  }}
                  className={clsx(
                    'h-12 w-full min-w-0 rounded-xl bg-white px-3 text-base font-semibold ring-1 ring-line focus:ring-2 focus:ring-brand-500',
                    !typeId && 'text-slate-400',
                  )}
                >
                  <option value="" disabled>
                    Escolha
                  </option>
                  {s.vehicle_types.map((t) => (
                    <option key={t.id} value={t.id} className="text-ink">
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            </Section>

            <Section n={2} title="Serviços" done={services.length > 0} locked={!typeId} lockedText="Escolha o tipo de veículo acima.">
              <div className="flex flex-col gap-2">
                {offered.map((sv) => {
                  const on = services.includes(sv.id)
                  return (
                    <button
                      key={sv.id}
                      onClick={() => {
                        setServices(on ? services.filter((x) => x !== sv.id) : [...services, sv.id])
                        setSlot(null)
                      }}
                      aria-pressed={on}
                      className={clsx('flex items-center gap-3 rounded-xl px-3 py-2.5 text-left ring-2', on ? 'bg-brand-50 ring-brand-500' : 'bg-white ring-line')}
                    >
                      <span className={clsx('grid size-6 shrink-0 place-items-center rounded-full', on ? 'bg-brand-600 text-white' : 'ring-2 ring-slate-300')}>
                        {on && <Check className="size-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold">{sv.name}</p>
                        {/* A descrição aparece ao escolher: a lista fica curta e cabe na tela. */}
                        {on && sv.description && <p className="text-sm leading-snug text-muted">{sv.description}</p>}
                      </div>
                      <span className="tabular font-extrabold">{money(sv.prices[typeId] ?? 0)}</span>
                    </button>
                  )
                })}
                {offered.length === 0 && <p className="text-muted">Nenhum serviço para este tipo de veículo.</p>}
              </div>
            </Section>

            <Section n={3} title="Dia e horário" done={!!slot} locked={!services.length} lockedText="Escolha ao menos um serviço acima.">
              <div className="-mx-1 flex gap-2.5 overflow-x-auto px-1 py-1">
                {days.map((d) => {
                  const l = shortDay(d)
                  return (
                    <button
                      key={d}
                      onClick={() => {
                        setDay(d)
                        setSlot(null)
                      }}
                      aria-pressed={d === day}
                      className={clsx(
                        'flex h-16 w-[3.75rem] shrink-0 flex-col items-center justify-center gap-1 rounded-xl',
                        d === day ? 'bg-brand-600 text-white' : 'bg-slate-50 ring-1 ring-line',
                      )}
                    >
                      <span className={clsx('text-xs font-semibold uppercase', d === day ? 'text-white/80' : 'text-slate-500')}>{l.week}</span>
                      <span className="text-lg leading-none font-extrabold">{l.dayNum}</span>
                      <span className={clsx('text-xs font-medium', d === day ? 'text-white/80' : 'text-slate-500')}>{l.month}</span>
                    </button>
                  )
                })}
              </div>
              {slots.isLoading ? (
                <PageLoader />
              ) : slots.data?.slots.length ? (
                <div className="grid grid-cols-4 gap-2">
                  {slots.data.slots.map((t) => (
                    <button
                      key={t}
                      onClick={() => setSlot(t)}
                      aria-pressed={slot === t}
                      className={clsx('tabular h-12 rounded-xl text-base font-bold', slot === t ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}
                    >
                      {clock(t)}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl bg-slate-50 p-4 text-center text-muted">Sem horários livres neste dia. Escolha outro.</p>
              )}
            </Section>

            <Section n={4} title="Seus dados" done={step4}>
              {(
                [
                  ['Nome', 'name', { autoComplete: 'name' }],
                  ['WhatsApp', 'whatsapp', { inputMode: 'tel', autoComplete: 'tel', placeholder: '(43) 99999-0000' }],
                  ['E-mail', 'email', { type: 'email', inputMode: 'email', autoComplete: 'email', placeholder: 'para avisar a confirmação' }],
                ] as const
              ).map(([label, k, props]) => (
                <label key={k} className="flex items-center gap-3">
                  <span className="w-24 shrink-0 font-semibold text-slate-700">{label}</span>
                  <input
                    {...props}
                    value={who[k]}
                    onChange={(e) => setWho({ ...who, [k]: k === 'whatsapp' ? maskPhone(e.target.value) : e.target.value })}
                    className="h-12 w-full min-w-0 rounded-xl bg-white px-3 text-base ring-1 ring-line placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500"
                  />
                </label>
              ))}
            </Section>

            {ready && slot && (
              <Card className="flex flex-col gap-1 bg-brand-50 p-5 text-brand-900 ring-brand-100">
                <p className="text-sm font-bold tracking-wide text-brand-700 uppercase">Resumo do pedido</p>
                <p className="text-lg font-bold first-letter:uppercase">
                  {shortDay(day).long} às {clock(slot)}
                </p>
                <p>
                  {formatPlate(plate)} · {services.map((id) => s.services.find((sv) => sv.id === id)?.name).join(' + ')}
                </p>
                <p className="mt-2 text-sm text-brand-800">O lava-rápido confirma o pedido pelo WhatsApp. Até a resposta, o horário fica reservado para você.</p>
              </Card>
            )}
          </>
        )}
      </main>

      {s.online_enabled && (
        <div className="fixed inset-x-0 bottom-0 border-t border-line bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          {/* Botão na largura toda; o total vai dentro dele. */}
          <div className="mx-auto max-w-xl">
            <Button
              size="lg"
              block
              variant="success"
              disabled={!ready}
              loading={book.isPending}
              onClick={() => book.mutate()}
              icon={<CalendarCheck className="size-5" />}
            >
              Pedir horário{services.length > 0 && <span className="tabular font-extrabold"> · {money(total)}</span>}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
