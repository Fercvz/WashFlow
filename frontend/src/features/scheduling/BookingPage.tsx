import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { CalendarCheck, CalendarDays, Car, Check, ChevronDown, Clock, MapPin, MessageCircle } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, newKey, unwrap } from '@/api/client'
import { maskPhone } from '@/features/tablet/entry/draft'
import { clock, money } from '@/lib/format'
import { cleanPlate, formatPlate, isValidPlate } from '@/lib/plate'
import { Button } from '@/shared/ui/Button'
import { Card, EmptyState, PageLoader } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { addDays, isoDay } from './api'

const shortDay = (day: string) => {
  const d = new Date(`${day}T12:00:00`)
  return {
    week: d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''),
    dayNum: d.getDate(),
    month: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''),
    long: d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }),
  }
}

/** Uma linha do formulário: o rótulo à esquerda e o campo na frente, para tudo caber numa tela. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-3 py-1">
      <span className="w-24 shrink-0 text-[15px] leading-tight font-semibold text-slate-700">
        {label}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

const input =
  'h-11 w-full min-w-0 rounded-xl bg-white px-3 text-base ring-1 ring-line placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500'

/** Página pública do lava-rápido: agendamento numa tela só, sem rolar, pensada para o celular. */
export function BookingPage() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const key = useRef(newKey())
  const dateRef = useRef<HTMLInputElement>(null)
  const shop = useQuery({
    queryKey: ['public-shop', slug],
    queryFn: () => unwrap(api.GET('/api/public/{slug}', { params: { path: { slug } } })),
    retry: false,
  })
  const [who, setWho] = useState({ name: '', whatsapp: '' })
  const [typeId, setTypeId] = useState('')
  const [plate, setPlate] = useState('')
  const [model, setModel] = useState('')
  const [services, setServices] = useState<string[]>([])
  const [picking, setPicking] = useState(false)
  const [pickingTime, setPickingTime] = useState(false)
  const [day, setDay] = useState(() => isoDay(new Date()))
  const [slot, setSlot] = useState<string | null>(null)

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
            plate: plate ? cleanPlate(plate) : null,
            vehicle_model: model.trim() || null,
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

  const today = isoDay(new Date())
  if (shop.isLoading) return <PageLoader />
  if (!shop.data)
    return (
      <div className="grid min-h-full place-items-center p-6">
        <EmptyState icon={<Car className="size-8" />} title="Página não encontrada" text="Confira o endereço com o lava-rápido." />
      </div>
    )
  const s = shop.data
  const offered = s.services.filter((sv) => typeId && sv.prices[typeId] != null)
  const chosen = services.map((id) => s.services.find((sv) => sv.id === id)?.name).filter(Boolean)
  const total = services.reduce((sum, id) => sum + (s.services.find((sv) => sv.id === id)?.prices[typeId] ?? 0), 0)
  const whatsLink = s.whatsapp ? `https://wa.me/${s.whatsapp}` : null
  const phoneOk = [10, 11].includes(who.whatsapp.replace(/\D/g, '').length)
  const plateBad = plate.length > 0 && !isValidPlate(plate)
  const ready = who.name.trim().length >= 2 && phoneOk && !!typeId && !plateBad && services.length > 0 && !!slot
  const openCalendar = () => {
    const el = dateRef.current
    if (!el) return
    try {
      el.showPicker()
    } catch {
      el.focus()
    }
  }

  return (
    <div className="min-h-full bg-surface pb-24">
      <header className="bg-gradient-to-br from-brand-700 via-brand-600 to-aqua-500 px-5 py-5 text-white">
        <div className="mx-auto max-w-xl">
          <h1 className="text-2xl font-extrabold">{s.name}</h1>
          {s.address && (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-white/90">
              <MapPin className="size-4 shrink-0" /> <span className="truncate">{s.address}</span>
            </p>
          )}
        </div>
      </header>

      <main className="mx-auto mt-3 flex max-w-xl flex-col gap-3 px-3">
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
          <Card className="flex flex-col divide-y divide-line px-4 py-1">
            {/* Primeiro o cliente, depois o carro, depois o que fazer e quando. */}
            <Row label="Nome">
              <input autoComplete="name" value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} className={input} aria-label="Nome" />
            </Row>
            <Row label="WhatsApp">
              <input
                inputMode="tel"
                autoComplete="tel"
                placeholder="(43) 99999-0000"
                value={who.whatsapp}
                onChange={(e) => setWho({ ...who, whatsapp: maskPhone(e.target.value) })}
                className={input}
                aria-label="WhatsApp"
              />
            </Row>
            <Row label="Tipo de veículo">
              <select
                value={typeId}
                aria-label="Tipo de veículo"
                onChange={(e) => {
                  setTypeId(e.target.value)
                  setServices([])
                  setSlot(null)
                }}
                className={clsx(input, 'font-semibold', !typeId && 'text-slate-400')}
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
            </Row>
            <Row label="Placa">
              <input
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="Opcional"
                aria-label="Placa"
                aria-invalid={plateBad}
                value={formatPlate(plate)}
                onChange={(e) => setPlate(cleanPlate(e.target.value))}
                className={clsx(input, 'font-mono font-bold tracking-wider uppercase placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:normal-case', plate.length >= 7 && plateBad && 'ring-2 ring-red-400')}
              />
            </Row>
            <Row label="Modelo">
              <input placeholder="Opcional" value={model} onChange={(e) => setModel(e.target.value)} className={input} aria-label="Modelo" />
            </Row>
            <Row label="Serviços">
              <button
                type="button"
                onClick={() => setPicking(true)}
                disabled={!typeId}
                className={clsx(input, 'flex items-center gap-2 text-left disabled:bg-slate-50')}
              >
                <span className={clsx('min-w-0 flex-1 truncate', chosen.length ? 'font-semibold' : 'text-slate-400')}>
                  {!typeId ? 'Escolha o tipo antes' : chosen.length ? chosen.join(' + ') : 'Escolher'}
                </span>
                <ChevronDown className="size-5 shrink-0 text-slate-500" />
              </button>
            </Row>
            <Row label="Dia">
              {/* O ícone abre o calendário do celular. */}
              <button type="button" onClick={openCalendar} disabled={!services.length} className={clsx(input, 'relative flex items-center gap-2 text-left disabled:bg-slate-50')}>
                <CalendarDays className="size-5 shrink-0 text-brand-600" />
                <span className="flex-1 truncate font-semibold first-letter:uppercase">
                  {shortDay(day).week}, {day.slice(8, 10)}/{day.slice(5, 7)}
                </span>
                <input
                  ref={dateRef}
                  type="date"
                  tabIndex={-1}
                  aria-label="Escolher o dia"
                  min={today}
                  max={addDays(today, 59)}
                  value={day}
                  onChange={(e) => {
                    if (!e.target.value) return
                    setDay(e.target.value)
                    setSlot(null)
                  }}
                  className="pointer-events-none absolute inset-0 opacity-0"
                />
              </button>
            </Row>
            <Row label="Horário">
              {/* O relógio abre a lista de horários livres do dia. */}
              <button
                type="button"
                onClick={() => setPickingTime(true)}
                disabled={!services.length}
                className={clsx(input, 'flex items-center gap-2 text-left disabled:bg-slate-50')}
              >
                <Clock className="size-5 shrink-0 text-brand-600" />
                <span className={clsx('min-w-0 flex-1 truncate', slot ? 'tabular font-semibold' : 'text-slate-400')}>
                  {!services.length ? 'Escolha os serviços antes' : slot ? clock(slot) : 'Escolher'}
                </span>
                <ChevronDown className="size-5 shrink-0 text-slate-500" />
              </button>
            </Row>
          </Card>
        )}
        {s.online_enabled && <p className="px-2 text-center text-sm text-muted">O lava-rápido confirma pelo WhatsApp.</p>}
      </main>

      <Sheet open={pickingTime} onClose={() => setPickingTime(false)} title={`Horários · ${shortDay(day).week}, ${day.slice(8, 10)}/${day.slice(5, 7)}`}>
        {slots.isLoading ? (
          <p className="py-4 text-center text-muted">Procurando horários…</p>
        ) : slots.data?.slots.length ? (
          <div className="grid grid-cols-4 gap-2 pb-2">
            {slots.data.slots.map((t) => (
              <button
                key={t}
                onClick={() => {
                  setSlot(t)
                  setPickingTime(false)
                }}
                aria-pressed={slot === t}
                className={clsx('tabular h-12 rounded-xl text-base font-bold', slot === t ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}
              >
                {clock(t)}
              </button>
            ))}
          </div>
        ) : (
          <p className="py-4 text-center text-muted">Sem horário livre neste dia. Escolha outro dia.</p>
        )}
      </Sheet>

      <Sheet
        open={picking}
        onClose={() => setPicking(false)}
        title="Serviços"
        footer={
          <Button size="lg" block onClick={() => setPicking(false)}>
            {services.length ? `Pronto · ${money(total)}` : 'Pronto'}
          </Button>
        }
      >
        <ul className="flex flex-col divide-y divide-line">
          {offered.map((sv) => {
            const on = services.includes(sv.id)
            return (
              <li key={sv.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => {
                    setServices(on ? services.filter((x) => x !== sv.id) : [...services, sv.id])
                    setSlot(null)
                  }}
                  className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
                >
                  <span className={clsx('grid size-6 shrink-0 place-items-center rounded-full', on ? 'bg-brand-600 text-white' : 'ring-2 ring-slate-300')}>
                    {on && <Check className="size-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={clsx('block', on && 'font-semibold')}>{sv.name}</span>
                    {sv.description && <span className="block text-sm leading-snug text-muted">{sv.description}</span>}
                  </span>
                  <span className="tabular shrink-0 font-bold">{money(sv.prices[typeId] ?? 0)}</span>
                </button>
              </li>
            )
          })}
          {offered.length === 0 && <li className="py-3 text-muted">Nenhum serviço para este tipo de veículo.</li>}
        </ul>
      </Sheet>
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
