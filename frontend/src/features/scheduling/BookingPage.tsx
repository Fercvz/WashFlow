import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, ArrowRight, CalendarCheck, Car, Clock, MapPin, MessageCircle } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, newKey, unwrap } from '@/api/client'
import { maskPhone } from '@/features/tablet/entry/draft'
import { clock, money } from '@/lib/format'
import { cleanPlate, formatPlate, isValidPlate } from '@/lib/plate'
import { Button } from '@/shared/ui/Button'
import { Card, EmptyState, Field, PageLoader } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'
import { addDays, isoDay, WEEKDAYS } from './api'

const STEPS = ['Veículo', 'Serviço', 'Horário', 'Seus dados']

const shortDay = (day: string) => {
  const d = new Date(`${day}T12:00:00`)
  return { week: d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''), date: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) }
}

const hhmm = (t: string) => t.slice(0, 5)

/** Página pública do lava-rápido: agendamento em 4 passos, pensada para o celular. */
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
  const [step, setStep] = useState(0)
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
    enabled: step === 2 && !!typeId && services.length > 0,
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
      setStep(2)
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
  const minutes = services.reduce((sum, id) => sum + (s.services.find((sv) => sv.id === id)?.minutes ?? 0), 0)
  const whatsLink = s.whatsapp ? `https://wa.me/${s.whatsapp}` : null
  const phoneOk = [10, 11].includes(who.whatsapp.replace(/\D/g, '').length)
  const canNext = [
    isValidPlate(plate) && !!typeId,
    services.length > 0,
    !!slot,
    who.name.trim().length >= 2 && phoneOk && /^\S+@\S+\.\S+$/.test(who.email.trim()),
  ][step]

  return (
    <div className="min-h-full bg-surface pb-32">
      <header className="bg-gradient-to-br from-brand-700 via-brand-600 to-aqua-500 px-5 pt-8 pb-16 text-white">
        <div className="mx-auto max-w-xl">
          <h1 className="text-3xl font-extrabold">{s.name}</h1>
          {s.address && (
            <p className="mt-2 flex items-start gap-2 text-white/90">
              <MapPin className="mt-0.5 size-5 shrink-0" /> {s.address}
            </p>
          )}
          {s.hours.length > 0 && (
            <p className="mt-1 flex items-start gap-2 text-sm text-white/80">
              <Clock className="mt-0.5 size-4 shrink-0" />
              {s.hours.map((h) => `${(WEEKDAYS[h.weekday] ?? '').slice(0, 3)} ${hhmm(h.opens)}–${hhmm(h.closes)}`).join(' · ')}
            </p>
          )}
        </div>
      </header>

      <main className="mx-auto -mt-10 flex max-w-xl flex-col gap-4 px-4">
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
            <Card className="p-4">
              <ol className="flex items-center gap-2 text-sm font-semibold">
                {STEPS.map((label, i) => (
                  <li key={label} className={clsx('flex-1 rounded-full py-1.5 text-center', i === step ? 'bg-brand-600 text-white' : i < step ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}>
                    {i + 1}. {label}
                  </li>
                ))}
              </ol>
            </Card>

            {step === 0 && (
              <Card className="flex flex-col gap-5 p-5">
                <Field
                  label="Placa do carro"
                  big
                  autoCapitalize="characters"
                  placeholder="ABC1D23"
                  value={formatPlate(plate)}
                  onChange={(e) => setPlate(cleanPlate(e.target.value))}
                  error={plate.length >= 7 && !isValidPlate(plate) ? 'Placa inválida.' : null}
                />
                <div>
                  <p className="mb-2 text-sm font-semibold text-slate-700">Tipo do veículo</p>
                  <div className="grid grid-cols-2 gap-2">
                    {s.vehicle_types.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          setTypeId(t.id)
                          setServices([])
                          setSlot(null)
                        }}
                        className={clsx('h-14 rounded-xl px-3 text-base font-semibold', typeId === t.id ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}
                      >
                        {t.name}
                      </button>
                    ))}
                  </div>
                </div>
              </Card>
            )}

            {step === 1 && (
              <div className="flex flex-col gap-3">
                {offered.map((sv) => {
                  const on = services.includes(sv.id)
                  return (
                    <button
                      key={sv.id}
                      onClick={() => {
                        setServices(on ? services.filter((x) => x !== sv.id) : [...services, sv.id])
                        setSlot(null)
                      }}
                      className={clsx('flex items-center gap-4 rounded-2xl bg-white p-4 text-left shadow-card ring-2', on ? 'ring-brand-500' : 'ring-transparent')}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-lg font-bold">{sv.name}</p>
                        {sv.description && <p className="text-sm text-muted">{sv.description}</p>}
                        <p className="text-sm text-muted">cerca de {sv.minutes} min</p>
                      </div>
                      <span className="tabular text-lg font-extrabold">{money(sv.prices[typeId] ?? 0)}</span>
                    </button>
                  )
                })}
                {offered.length === 0 && <Card className="p-5 text-muted">Nenhum serviço para este tipo de veículo.</Card>}
              </div>
            )}

            {step === 2 && (
              <Card className="flex flex-col gap-4 p-5">
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                  {days.map((d) => {
                    const l = shortDay(d)
                    return (
                      <button
                        key={d}
                        onClick={() => {
                          setDay(d)
                          setSlot(null)
                        }}
                        className={clsx('flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-xl text-sm font-semibold', d === day ? 'bg-brand-600 text-white' : 'bg-slate-50 ring-1 ring-line')}
                      >
                        <span className="capitalize">{l.week}</span>
                        <span>{l.date}</span>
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
                        className={clsx('tabular h-14 rounded-xl text-lg font-bold', slot === t ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}
                      >
                        {clock(t)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl bg-slate-50 p-4 text-center text-muted">Sem horários livres neste dia. Escolha outro.</p>
                )}
                <p className="text-sm text-muted">Tempo estimado: {minutes} min.</p>
              </Card>
            )}

            {step === 3 && (
              <Card className="flex flex-col gap-4 p-5">
                <Field label="Seu nome" autoComplete="name" value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} />
                <Field
                  label="WhatsApp"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="(43) 99999-0000"
                  value={who.whatsapp}
                  onChange={(e) => setWho({ ...who, whatsapp: maskPhone(e.target.value) })}
                />
                <Field
                  label="E-mail"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  hint="Para avisar se o horário for confirmado."
                  value={who.email}
                  onChange={(e) => setWho({ ...who, email: e.target.value })}
                />
                {slot && (
                  <div className="rounded-xl bg-brand-50 p-4 text-brand-800">
                    <p className="font-bold">
                      {shortDay(day).week}, {shortDay(day).date} às {clock(slot)}
                    </p>
                    <p>
                      {formatPlate(plate)} · {money(total)}
                    </p>
                  </div>
                )}
                <p className="text-sm text-muted">O lava-rápido confirma o pedido pelo WhatsApp. Até a resposta, o horário fica reservado para você.</p>
              </Card>
            )}
          </>
        )}
      </main>

      {s.online_enabled && (
        <div className="fixed inset-x-0 bottom-0 border-t border-line bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <div className="mx-auto flex max-w-xl items-center gap-3">
            {step > 0 && (
              <Button variant="secondary" size="lg" onClick={() => setStep(step - 1)} icon={<ArrowLeft className="size-5" />} aria-label="Voltar" />
            )}
            <div className="flex-1 text-sm">
              {services.length > 0 && (
                <p>
                  Total <span className="tabular text-xl font-extrabold">{money(total)}</span>
                </p>
              )}
            </div>
            {step < 3 ? (
              <Button size="lg" disabled={!canNext} onClick={() => setStep(step + 1)} icon={<ArrowRight className="size-5" />} className="flex-row-reverse">
                Continuar
              </Button>
            ) : (
              <Button size="lg" variant="success" disabled={!canNext} loading={book.isPending} onClick={() => book.mutate()} icon={<CalendarCheck className="size-5" />}>
                Pedir horário
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
