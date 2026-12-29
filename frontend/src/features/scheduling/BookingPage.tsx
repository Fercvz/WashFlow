import { useMutation, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Bike, CalendarCheck, CalendarDays, Car, Check, ChevronDown, Clock, createLucideIcon, MapPin, MessageCircle, Plus, Truck } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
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

const dayParts = (day: string) => {
  const d = new Date(`${day}T12:00:00`)
  const week = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
  return { week: week.charAt(0).toUpperCase() + week.slice(1), num: d.getDate(), weekday: (d.getDay() + 6) % 7 }
}

export type VehicleGroup = 'moto' | 'carro' | 'caminhonete' | 'bicicleta' | 'outro'

/** Grupo do tipo de veículo pelo nome: a página mostra só Moto, Carro, Caminhonete, Bicicleta e Outro. */
export function vehicleGroup(name: string): VehicleGroup {
  const n = name.toLowerCase()
  if (/moto/.test(n)) return 'moto'
  if (/bicicleta|bike/.test(n)) return 'bicicleta'
  if (/van|ônibus|onibus|extra|caminhão|caminhao/.test(n)) return 'outro'
  if (/caminhonete|pick|suv|grande/.test(n)) return 'caminhonete'
  if (/carro|hatch|sed|pequeno|médio|medio|passeio/.test(n)) return 'carro'
  return 'outro'
}

export const GROUPS: { id: VehicleGroup; label: string }[] = [
  { id: 'moto', label: 'Moto' },
  { id: 'carro', label: 'Carro' },
  { id: 'caminhonete', label: 'Caminhonete' },
  { id: 'bicicleta', label: 'Bicicleta' },
  { id: 'outro', label: 'Outro' },
]

/** Moto (o ícone "Bike" é bicicleta; esta versão da biblioteca ainda não traz a moto). */
const Motorbike = createLucideIcon('Motorbike', [
  ['path', { d: 'm18 14-1-3', key: 'a' }],
  ['path', { d: 'm3 9 6 2a2 2 0 0 1 2-2h2a2 2 0 0 1 1.99 1.81', key: 'b' }],
  ['path', { d: 'M8 17h3a1 1 0 0 0 1-1 6 6 0 0 1 6-6 1 1 0 0 0 1-1v-.75A5 5 0 0 0 17 5', key: 'c' }],
  ['circle', { cx: '19', cy: '17', r: '3', key: 'd' }],
  ['circle', { cx: '5', cy: '17', r: '3', key: 'e' }],
])

const groupIcon = { moto: Motorbike, bicicleta: Bike, carro: Car, caminhonete: Truck, outro: Plus }

function Title({ children }: { children: ReactNode }) {
  return <h2 className="mt-4 mb-2 px-1 text-base font-bold text-ink first:mt-0">{children}</h2>
}

function Dot({ on }: { on: boolean }) {
  return (
    <span className={clsx('grid size-6 shrink-0 place-items-center rounded-full', on ? 'bg-brand-600 text-white' : 'ring-2 ring-slate-300')}>
      {on && <Check className="size-4" strokeWidth={3} />}
    </span>
  )
}

/** Linha de campo: rótulo à esquerda, campo à direita. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-20 shrink-0 text-[15px] font-semibold text-slate-700">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

const input =
  'h-11 w-full min-w-0 rounded-xl bg-white px-3 text-base ring-1 ring-line placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500'

/** Página pública do lava-rápido: dia, horário, carro e serviço, e por último os dados. */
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
  const [day, setDay] = useState(() => isoDay(new Date()))
  const [slot, setSlot] = useState<string | null>(null)
  const [group, setGroup] = useState<VehicleGroup | null>(null)
  const [typeId, setTypeId] = useState('')
  const [services, setServices] = useState<string[]>([])
  const [who, setWho] = useState({ name: '', whatsapp: '' })
  const [pickingTime, setPickingTime] = useState(false)
  const [pickingServices, setPickingServices] = useState(false)
  const [plate, setPlate] = useState('')
  const [model, setModel] = useState('')

  // Sem serviço escolhido o servidor usa um horário; depois confere com a duração do serviço.
  const withServices = !!typeId && services.length > 0
  const slots = useQuery({
    queryKey: ['public-slots', slug, day, withServices ? typeId : '', withServices ? services : []],
    queryFn: () =>
      unwrap(
        api.GET('/api/public/{slug}/slots', {
          params: { path: { slug }, query: withServices ? { day, vehicle_type_id: typeId, service_ids: services } : { day } },
        }),
      ),
    enabled: !!shop.data?.online_enabled,
    placeholderData: (prev) => prev,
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
  const openDays = useMemo(() => {
    const open = new Set((shop.data?.hours ?? []).map((h) => h.weekday))
    return Array.from({ length: 21 }, (_, i) => addDays(today, i))
      .filter((d) => !open.size || open.has(dayParts(d).weekday))
      .slice(0, 10)
  }, [shop.data, today])

  if (shop.isLoading) return <PageLoader />
  if (!shop.data)
    return (
      <div className="grid min-h-full place-items-center p-6">
        <EmptyState icon={<Car className="size-8" />} title="Página não encontrada" text="Confira o endereço com o lava-rápido." />
      </div>
    )
  const s = shop.data
  const offered = s.services.filter((sv) => typeId && sv.prices[typeId] != null)
  const chosen = services.map((id) => s.services.find((sv) => sv.id === id)?.name ?? '').filter(Boolean)
  const total = services.reduce((sum, id) => sum + (s.services.find((sv) => sv.id === id)?.prices[typeId] ?? 0), 0)
  const whatsLink = s.whatsapp ? `https://wa.me/${s.whatsapp}` : null
  const phoneOk = [10, 11].includes(who.whatsapp.replace(/\D/g, '').length)
  const plateBad = plate.length > 0 && !isValidPlate(plate)
  const list = slots.data?.slots ?? []
  // O serviço escolhido pode não caber no horário marcado antes: aí pede outro horário.
  const slotGone = !!slot && withServices && !slots.isFetching && !list.includes(slot)
  const ready = !!slot && !slotGone && !!typeId && services.length > 0 && who.name.trim().length >= 2 && phoneOk && !plateBad
  const pickDay = (d: string) => {
    setDay(d)
    setSlot(null)
  }
  const openCalendar = () => {
    try {
      dateRef.current?.showPicker()
    } catch {
      dateRef.current?.focus()
    }
  }
  const extraDay = !openDays.includes(day)
  const typesIn = (g: VehicleGroup) => s.vehicle_types.filter((t) => vehicleGroup(t.name) === g)
  const groups = GROUPS.filter((g) => typesIn(g.id).length > 0)
  const motoTypes = group === 'moto' ? typesIn('moto') : []
  const pickType = (id: string) => {
    setTypeId(id)
    setServices([])
  }
  const pickGroup = (g: VehicleGroup) => {
    // Sem escolher tamanho: usa o primeiro tipo cadastrado no grupo (preço dele). A moto é
    // exceção: com mais de um tipo o preço muda muito, então o cliente escolhe qual.
    setGroup(g)
    const types = typesIn(g)
    pickType(g === 'moto' && types.length > 1 ? '' : (types[0]?.id ?? ''))
  }

  return (
    <div className="min-h-full bg-surface pb-24">
      <header className="bg-gradient-to-br from-brand-700 via-brand-600 to-aqua-500 px-5 py-4 text-white">
        <div className="mx-auto max-w-xl">
          <h1 className="text-2xl font-extrabold">{s.name}</h1>
          {s.address && (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-white/90">
              <MapPin className="size-4 shrink-0" /> <span className="truncate">{s.address}</span>
            </p>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 pt-3">
        {!s.online_enabled ? (
          <Card className="flex flex-col items-center gap-4 p-6 text-center">
            <CalendarCheck className="size-10 text-brand-600" />
            <p className="text-lg font-semibold">O agendamento online não está disponível agora.</p>
            {whatsLink && (
              <a href={whatsLink} className="inline-flex h-14 items-center gap-2 rounded-2xl bg-done px-6 text-lg font-bold text-white">
                <MessageCircle className="size-6" /> Chamar no WhatsApp
              </a>
            )}
          </Card>
        ) : (
          <>
            <Title>Escolha o melhor dia</Title>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {[...(extraDay ? [day] : []), ...openDays].map((d) => {
                const p = dayParts(d)
                const on = d === day
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => pickDay(d)}
                    aria-pressed={on}
                    className={clsx(
                      'flex h-16 w-16 shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl transition',
                      on ? 'bg-brand-600 text-white shadow-[0_8px_20px_-10px_rgb(27_89_237/0.7)]' : 'bg-white ring-1 ring-line',
                    )}
                  >
                    <span className={clsx('text-sm', on ? 'text-white/90' : 'text-slate-500')}>{d === today ? 'Hoje' : p.week}</span>
                    <span className="text-2xl leading-none font-bold">{p.num}</span>
                  </button>
                )
              })}
              {/* Outro dia: abre o calendário do celular. */}
              <button
                type="button"
                onClick={openCalendar}
                className="relative flex h-16 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl bg-white text-brand-600 ring-1 ring-line"
                aria-label="Escolher outro dia no calendário"
              >
                <CalendarDays className="size-6" />
                <span className="text-xs font-semibold">Outro</span>
                <input
                  ref={dateRef}
                  type="date"
                  tabIndex={-1}
                  aria-label="Escolher o dia"
                  min={today}
                  max={addDays(today, 59)}
                  value={day}
                  onChange={(e) => e.target.value && pickDay(e.target.value)}
                  className="pointer-events-none absolute inset-0 opacity-0"
                />
              </button>
            </div>

            <Card className="mt-3 p-3">
              <Row label="Horário">
                {/* O relógio abre os horários livres do dia. */}
                <button type="button" onClick={() => setPickingTime(true)} className={clsx(input, 'flex items-center gap-2 text-left')}>
                  <Clock className="size-5 shrink-0 text-brand-600" />
                  <span className={clsx('min-w-0 flex-1 truncate', slot ? 'tabular font-semibold' : 'text-slate-400')}>
                    {slot ? clock(slot) : slots.isLoading ? 'Procurando…' : list.length ? 'Escolher' : 'Sem horário neste dia'}
                  </span>
                  <ChevronDown className="size-5 shrink-0 text-slate-500" />
                </button>
              </Row>
            </Card>
            {slotGone && (
              <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
                O serviço escolhido leva mais tempo e não cabe às {clock(slot)}. Escolha outro horário.
              </p>
            )}

            <Title>Qual é o seu veículo?</Title>
            <div className={clsx('grid gap-2', groups.length > 4 ? 'grid-cols-5' : 'grid-cols-4')}>
              {groups.map((g) => {
                const Icon = groupIcon[g.id]
                const on = g.id === group
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => pickGroup(g.id)}
                    aria-pressed={on}
                    className={clsx(
                      'flex h-[4.5rem] flex-col items-center justify-center gap-1 rounded-2xl px-1 text-center transition',
                      on ? 'bg-brand-50 text-brand-700 ring-2 ring-brand-600' : 'bg-white text-slate-600 ring-1 ring-line',
                    )}
                  >
                    <Icon className={clsx('size-8', on ? 'text-brand-600' : 'text-slate-400')} strokeWidth={1.75} />
                    <span className="text-[13px] font-semibold tracking-tight">{g.label}</span>
                  </button>
                )
              })}
            </div>
            {motoTypes.length > 1 && (
              <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="Qual moto?">
                {motoTypes.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => pickType(t.id)}
                    aria-pressed={t.id === typeId}
                    className={clsx(
                      'min-h-12 rounded-xl px-2 text-[15px] font-semibold transition',
                      t.id === typeId ? 'bg-brand-50 text-brand-700 ring-2 ring-brand-600' : 'bg-white text-slate-700 ring-1 ring-line',
                    )}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            )}

            <Card className="mt-3 flex flex-col gap-2 p-3">
              <Row label="Serviço">
                {/* Abre a lista com a descrição completa de cada serviço. */}
                <button
                  type="button"
                  onClick={() => setPickingServices(true)}
                  disabled={!typeId}
                  className={clsx(input, 'flex items-center gap-2 text-left disabled:bg-slate-50')}
                >
                  <span className={clsx('min-w-0 flex-1 truncate', chosen.length ? 'font-semibold' : 'text-slate-400')}>
                    {!typeId ? 'Escolha o veículo' : chosen.length ? chosen.join(' + ') : 'Escolher'}
                  </span>
                  <ChevronDown className="size-5 shrink-0 text-slate-500" />
                </button>
              </Row>
              <Row label="Nome">
                <input autoComplete="name" aria-label="Nome" value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} className={input} />
              </Row>
              <Row label="WhatsApp">
                <input
                  inputMode="tel"
                  autoComplete="tel"
                  aria-label="WhatsApp"
                  placeholder="(43) 99999-9999"
                  value={who.whatsapp}
                  onChange={(e) => setWho({ ...who, whatsapp: maskPhone(e.target.value) })}
                  className={input}
                />
              </Row>
              <div className="grid grid-cols-2 gap-2">
                <input
                  autoCapitalize="characters"
                  autoComplete="off"
                  placeholder="Placa (opcional)"
                  aria-label="Placa"
                  aria-invalid={plateBad}
                  value={formatPlate(plate)}
                  onChange={(e) => setPlate(cleanPlate(e.target.value))}
                  className={clsx(input, plate && 'font-mono font-bold tracking-wider uppercase', plate.length >= 7 && plateBad && 'ring-2 ring-red-400')}
                />
                <input placeholder="Modelo (opcional)" aria-label="Modelo" value={model} onChange={(e) => setModel(e.target.value)} className={input} />
              </div>
            </Card>
            <p className="mt-2 px-2 text-center text-sm text-muted">O lava-rápido confirma pelo WhatsApp.</p>
          </>
        )}
      </main>

      <Sheet open={pickingTime} onClose={() => setPickingTime(false)} title={`Horários · ${dayParts(day).week}, ${day.slice(8, 10)}/${day.slice(5, 7)}`}>
        {slots.isLoading ? (
          <p className="py-4 text-center text-muted">Procurando horários…</p>
        ) : list.length ? (
          <div className="grid grid-cols-4 gap-2 pb-2">
            {list.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setSlot(t)
                  setPickingTime(false)
                }}
                aria-pressed={slot === t}
                className={clsx(
                  'tabular h-12 rounded-xl text-base font-semibold',
                  slot === t ? 'bg-brand-50 text-brand-700 ring-2 ring-brand-600' : 'bg-white text-slate-700 ring-1 ring-line',
                )}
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
        open={pickingServices}
        onClose={() => setPickingServices(false)}
        title="Serviços"
        footer={
          <Button icon={<Check className="size-5" />} size="lg" block onClick={() => setPickingServices(false)}>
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
                  onClick={() => setServices(on ? services.filter((x) => x !== sv.id) : [...services, sv.id])}
                  className="flex min-h-14 w-full items-center gap-3 py-3 text-left"
                >
                  <Dot on={on} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base leading-tight font-semibold">{sv.name}</span>
                    {sv.description && <span className="mt-1 block text-sm leading-snug text-muted">{sv.description}</span>}
                  </span>
                  <span className="tabular shrink-0 font-bold">{money(sv.prices[typeId] ?? 0)}</span>
                </button>
              </li>
            )
          })}
          {offered.length === 0 && <li className="py-3 text-muted">Nenhum serviço para este veículo.</li>}
        </ul>
      </Sheet>

      {s.online_enabled && (
        <div className="fixed inset-x-0 bottom-0 border-t border-line bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          {/* Botão na largura toda; o total vai dentro dele. */}
          <div className="mx-auto max-w-xl">
            <Button
              size="lg"
              block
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
