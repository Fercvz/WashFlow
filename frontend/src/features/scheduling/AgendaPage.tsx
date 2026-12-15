import clsx from 'clsx'
import {
  CalendarCheck,
  CalendarClock,
  CalendarOff,
  CalendarPlus,
  CalendarX2,
  Car,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Link2,
  Mail,
  MessageCircle,
  Minus,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Timer,
  Trash2,
  User,
  XCircle,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { newKey } from '@/api/client'
import { isOwner, useMe } from '@/features/auth/useMe'
import { openWhatsApp, useCatalog } from '@/features/orders/api'
import { maskPhone } from '@/features/tablet/entry/draft'
import { clock, dateBR, money } from '@/lib/format'
import { cleanPlate, formatPlate } from '@/lib/plate'
import { Button } from '@/shared/ui/Button'
import { BottomBar } from '@/shared/ui/BottomBar'
import { Card, EmptyState, Field, PageLoader, SectionTitle } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { GROUPS, groupIcon, vehicleGroup, type VehicleGroup } from './BookingPage'
import { CardIcon, RejectSheet, RequestCard, StatusDot, TodayCard } from './AppointmentCards'
import {
  addMonths,
  dayLabel,
  groupByDay,
  isActive,
  isoDay,
  monthGrid,
  monthLabel,
  monthStart,
  useAppointmentActions,
  useAppointments,
  useClosedDays,
  usePendingAppointments,
  useSaveConfig,
  useSchedulingConfig,
  WEEKDAYS,
  type Appointment,
} from './api'
import { api, unwrap } from '@/api/client'
import { useQuery } from '@tanstack/react-query'
import { AGENDA_TABS } from '@/features/panel/nav'
import { usePageTab } from '@/features/panel/PageTabs'

/** Agenda do lava-rápido (painel): pedidos, o dia e as regras de agendamento. */
export function AgendaPage() {
  const { data: me } = useMe()
  const [tab] = usePageTab(AGENDA_TABS)
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
      {/* Na lista de agendamentos o topo já diz "Agenda"; o título fica só nas regras. */}
      {tab !== 'agenda' && <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">Regras da agenda</h1>}
      <div className={clsx(tab !== 'agenda' && 'mt-6')}>{tab === 'agenda' ? <AgendaTab /> : <RulesTab canEdit={isOwner(me)} />}</div>
    </div>
  )
}

const PER_DAY = 5

function AgendaTab() {
  const today = isoDay(new Date())
  const [day, setDay] = useState(today)
  const [month, setMonth] = useState(() => monthStart(today))
  const [expanded, setExpanded] = useState<string[]>([])
  const [rejecting, setRejecting] = useState<Appointment | null>(null)
  const [creating, setCreating] = useState(false)
  const pending = usePendingAppointments()
  const upcoming = useAppointments(day, 7)
  const monthDays = monthGrid(month).filter(Boolean).length
  const monthList = useAppointments(month, monthDays)
  const actions = useAppointmentActions()
  const toast = useToast()
  const listTop = useRef<HTMLDivElement>(null)

  const reminder = async (a: Appointment) => {
    try {
      openWhatsApp((await actions.message(a.id, 'reminder')).whatsapp_url)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const counts = new Map(groupByDay((monthList.data ?? []).filter(isActive)).map(([d, l]) => [d, l.length]))
  const groups = groupByDay((upcoming.data ?? []).filter(isActive))
  const pick = (d: string) => {
    setDay(d)
    listTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="flex flex-col gap-6">
      {!!pending.data?.pending.length && (
        <section className="flex flex-col gap-3">
          <SectionTitle>Esperando resposta</SectionTitle>
          {pending.data.pending.map((a) => (
            <RequestCard key={a.id} a={a} onReject={setRejecting} />
          ))}
        </section>
      )}

      <section ref={listTop} className="scroll-mt-20">
        {upcoming.isLoading ? (
          <PageLoader />
        ) : groups.length === 0 ? (
          <Card>
            <EmptyState icon={<CalendarPlus className="size-7" />} title="Nenhum agendamento nesses dias" />
          </Card>
        ) : (
          <div className="flex flex-col gap-5">
            {groups.map(([d, list]) => {
              const all = expanded.includes(d)
              const shown = all ? list : list.slice(0, PER_DAY)
              return (
                <div key={d} className="flex flex-col gap-2">
                  <p className="flex items-center gap-2 font-bold capitalize">
                    {dayLabel(d)}
                    <span className="tabular rounded-full bg-slate-200/70 px-2 text-sm text-slate-600">{list.length}</span>
                  </p>
                  {shown.map((a) =>
                    a.status === 'confirmed' ? (
                      <TodayCard
                        key={a.id}
                        a={a}
                        entryPath="/patio/entrada"
                        compact
                        tools={
                          <>
                            <CardIcon label="Enviar lembrete" onClick={() => reminder(a)}>
                              <MessageCircle className="size-6" />
                            </CardIcon>
                            <CardIcon
                              label="Cancelar agendamento"
                              tone="danger"
                              onClick={() =>
                                actions.cancel.mutate(
                                  { id: a.id },
                                  {
                                    onSuccess: () => toast.success(`Agendamento de ${a.customer_name} cancelado.`),
                                    onError: (e) => toast.error(e.message),
                                  },
                                )
                              }
                            >
                              <XCircle className="size-6" />
                            </CardIcon>
                          </>
                        }
                      />
                    ) : (
                      <Card key={a.id} className="flex items-center gap-3 px-3 py-2.5">
                        <span className="tabular shrink-0 text-base font-extrabold">{clock(a.starts_at)}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold">{a.customer_name}</p>
                          <p className="truncate text-sm text-muted">
                            {a.items.map((i) => i.description).join(', ')} · {money(a.total_cents)}
                          </p>
                        </div>
                        <StatusDot status={a.status} />
                      </Card>
                    ),
                  )}
                  {list.length > PER_DAY && (
                    <Button variant="secondary" onClick={() => setExpanded(all ? expanded.filter((x) => x !== d) : [...expanded, d])}>
                      {all ? 'Mostrar menos' : `Ver todos (${list.length})`}
                    </Button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex items-center gap-2">
          <Button variant="secondary" onClick={() => setMonth(addMonths(month, -1))} icon={<ChevronLeft className="size-5" />} aria-label="Mês anterior" />
          <p className="flex-1 text-center text-lg font-bold">
            {monthLabel(month)}
          </p>
          <Button variant="secondary" onClick={() => setMonth(addMonths(month, 1))} icon={<ChevronRight className="size-5" />} aria-label="Próximo mês" />
        </div>
        <Card className="p-2 sm:p-4">
          <div className="grid grid-cols-7 text-center text-xs font-bold text-slate-400 uppercase">
            {['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((w) => (
              <span key={w} className="py-1">{w}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {monthGrid(month).map((d, i) => {
              if (!d) return <span key={`v${i}`} />
              const n = counts.get(d) ?? 0
              return (
                <button
                  key={d}
                  onClick={() => pick(d)}
                  aria-label={`${dateBR(d)}: ${n} agendamentos`}
                  className={clsx(
                    'flex h-14 flex-col items-center justify-center rounded-xl text-sm font-semibold transition active:scale-95',
                    d === day ? 'bg-brand-600 text-white' : d === today ? 'bg-brand-50 text-brand-800 ring-1 ring-brand-200' : 'hover:bg-slate-50',
                    d < today && d !== day && 'text-slate-400',
                  )}
                >
                  <span>{Number(d.slice(8))}</span>
                  <span
                    className={clsx(
                      'tabular mt-0.5 min-w-5 rounded-full px-1 text-xs leading-5 font-bold',
                      n === 0 ? 'opacity-0' : d === day ? 'bg-white text-brand-700' : 'bg-brand-600 text-white',
                    )}
                  >
                    {n}
                  </span>
                </button>
              )
            })}
          </div>
        </Card>
      </section>

      <BottomBar>
        <Button size="lg" onClick={() => setCreating(true)} icon={<Plus className="size-6" />}>
          Novo agendamento
        </Button>
      </BottomBar>
      <RejectSheet appointment={rejecting} onClose={() => setRejecting(null)} />
      <NewAppointmentSheet open={creating} day={day} onClose={() => setCreating(false)} />
    </div>
  )
}

const QUICK_SLOTS = 3

const shortDay = (d: string) => {
  const date = new Date(`${d}T12:00:00`)
  const week = date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
  return `${week.charAt(0).toUpperCase()}${week.slice(1)} ${dateBR(d).slice(0, 5)}`
}

/** Rótulo do campo: obrigatório com * vermelho, opcional com "(opcional)". */
function Label({ htmlFor, children, optional }: { htmlFor?: string; children: ReactNode; optional?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="text-base font-bold text-ink">
      {children}
      {optional ? <span className="font-normal text-slate-600"> (opcional)</span> : <span className="ml-1 text-red-500">*</span>}
    </label>
  )
}

const box = 'flex h-12 w-full items-center gap-3 rounded-xl bg-slate-50 px-4 ring-1 ring-line transition focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500'

function IconInput({ id, icon, ...rest }: { id: string; icon: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={box}>
      <span className="shrink-0 text-slate-500">{icon}</span>
      <input id={id} {...rest} className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-slate-400" />
    </div>
  )
}

/** Agendamento feito pelo atendente (telefone, balcão): entra já confirmado. */
function NewAppointmentSheet({ open, day: initialDay, onClose }: { open: boolean; day: string; onClose: () => void }) {
  const catalog = useCatalog()
  const actions = useAppointmentActions()
  const toast = useToast()
  const key = useRef(newKey())
  const [day, setDay] = useState(initialDay)
  const [group, setGroup] = useState<VehicleGroup | null>(null)
  const [typeId, setTypeId] = useState('')
  const [services, setServices] = useState<string[]>([])
  const [slot, setSlot] = useState<string | null>(null)
  const [pickingTime, setPickingTime] = useState(false)
  const [pickingServices, setPickingServices] = useState(false)
  const [form, setForm] = useState({ name: '', whatsapp: '', email: '', plate: '', model: '' })
  useEffect(() => setDay(initialDay), [initialDay])

  // Sem veículo e serviço o servidor usa um horário; com eles, a duração dos serviços.
  const withServices = !!typeId && services.length > 0
  const slots = useQuery({
    queryKey: ['staff-slots', day, withServices ? typeId : '', withServices ? services : []],
    queryFn: () =>
      unwrap(
        api.GET('/api/appointments/slots', {
          params: { query: withServices ? { day, vehicle_type_id: typeId, service_ids: services } : { day } },
        }),
      ),
    enabled: open,
  })
  const types = catalog.data?.vehicle_types.filter((t) => t.active) ?? []
  const groups = GROUPS.filter((g) => types.some((t) => vehicleGroup(t.name) === g.id))
  const inGroup = types.filter((t) => group && vehicleGroup(t.name) === group)
  const offered = catalog.data?.services.filter((s) => s.active && typeId && s.prices[typeId] != null) ?? []
  const chosen = offered.filter((x) => services.includes(x.id))
  const free = slots.data?.slots ?? []
  // O horário escolhido pode não caber depois de escolher serviços mais demorados.
  const slotGone = !!slot && !!slots.data && !slots.isFetching && slots.data.day === day && !free.includes(slot)
  const ok =
    !!slot && !slotGone && withServices && form.name.trim().length >= 2 && form.whatsapp.replace(/\D/g, '').length >= 10

  const pickType = (id: string) => {
    setTypeId(id)
    setServices([])
  }
  const pickGroup = (g: VehicleGroup) => {
    setGroup(g)
    pickType(types.find((t) => vehicleGroup(t.name) === g)?.id ?? '')
  }

  const save = async () => {
    try {
      await actions.create.mutateAsync({
        idempotency_key: key.current,
        starts_at: slot ?? '',
        vehicle_type_id: typeId,
        service_ids: services,
        name: form.name.trim(),
        whatsapp: form.whatsapp,
        email: form.email.trim() || null,
        plate: form.plate ? cleanPlate(form.plate) : null,
        vehicle_model: form.model || null,
      })
      toast.success('Agendamento criado.')
      key.current = newKey()
      setSlot(null)
      setServices([])
      setForm({ name: '', whatsapp: '', email: '', plate: '', model: '' })
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
      slots.refetch()
    }
  }

  const chip = (t: string) => (
    <button
      key={t}
      type="button"
      onClick={() => setSlot(t)}
      aria-pressed={slot === t}
      className={clsx(
        'tabular h-11 min-w-20 rounded-full px-4 text-base font-semibold ring-1 transition active:scale-95',
        slot === t ? 'bg-brand-600 text-white ring-brand-600' : 'bg-brand-50 text-brand-800 ring-brand-200',
      )}
    >
      {clock(t)}
    </button>
  )

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Novo agendamento"
      subtitle="Cadastre um novo serviço"
      icon={<CalendarPlus className="size-8" strokeWidth={1.75} />}
      footer={
        <Button block size="lg" disabled={!ok} loading={actions.create.isPending} onClick={save} icon={<CalendarPlus className="size-6" />}>
          Agendar
        </Button>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ag-nome">Nome do cliente</Label>
          <IconInput
            id="ag-nome"
            icon={<User className="size-6" />}
            placeholder="Digite o nome do cliente"
            autoComplete="name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ag-whatsapp">WhatsApp</Label>
          <IconInput
            id="ag-whatsapp"
            icon={<MessageCircle className="size-6" />}
            placeholder="(00) 00000-0000"
            inputMode="tel"
            autoComplete="tel"
            value={form.whatsapp}
            onChange={(e) => setForm({ ...form, whatsapp: maskPhone(e.target.value) })}
          />
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ag-placa" optional>
              Placa
            </Label>
            <IconInput
              id="ag-placa"
              icon={<Car className="size-6" />}
              placeholder="ABC-1234"
              autoCapitalize="characters"
              value={formatPlate(form.plate)}
              onChange={(e) => setForm({ ...form, plate: cleanPlate(e.target.value) })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ag-modelo" optional>
              Modelo
            </Label>
            <IconInput
              id="ag-modelo"
              icon={<Tag className="size-6" />}
              placeholder="Ex.: Corolla"
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ag-email" optional>
            E-mail
          </Label>
          <IconInput
            id="ag-email"
            icon={<Mail className="size-6" />}
            type="email"
            placeholder="cliente@email.com"
            autoComplete="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ag-horario">Horário</Label>
          <button id="ag-horario" type="button" onClick={() => setPickingTime(true)} className={clsx(box, 'text-left')}>
            <Clock className="size-6 shrink-0 text-slate-500" />
            <span className={clsx('min-w-0 flex-1 truncate text-base', slot ? 'font-semibold' : 'text-slate-400')}>
              {slot ? `${shortDay(day)} às ${clock(slot)}` : 'Selecione um horário'}
            </span>
            <ChevronRight className="size-6 shrink-0 text-slate-500" />
          </button>
          {slotGone ? (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
              Os serviços escolhidos não cabem às {clock(slot ?? '')}. Escolha outro horário.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {free.slice(0, QUICK_SLOTS).map(chip)}
              {slots.data && free.length === 0 && <p className="text-sm text-muted">Sem horários livres em {shortDay(day)}.</p>}
            </div>
          )}
        </div>

        <div className="mt-1 border-t border-line pt-4">
          <p className="mb-3 flex items-center gap-2 text-base font-bold text-ink">
            <Car className="size-6 text-slate-500" /> Tipo de veículo
          </p>
          <div className={clsx('grid gap-2', groups.length > 4 ? 'grid-cols-3 sm:grid-cols-5' : 'grid-cols-4')}>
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
                    'relative flex h-20 flex-col items-center justify-center gap-1 rounded-2xl px-0.5 text-center transition active:scale-95',
                    on ? 'bg-brand-50 text-brand-800 ring-2 ring-brand-600' : 'bg-slate-50 text-slate-700 ring-1 ring-line',
                  )}
                >
                  {on && (
                    <span className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-brand-600 text-white ring-2 ring-white">
                      <Check className="size-4" strokeWidth={3} />
                    </span>
                  )}
                  <Icon className={clsx('size-8', on ? 'text-brand-600' : 'text-slate-500')} strokeWidth={1.75} />
                  <span className="max-w-full text-[12px] leading-tight font-semibold tracking-tight min-[400px]:text-[13px] sm:text-sm">{g.label}</span>
                </button>
              )
            })}
          </div>
          {inGroup.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {inGroup.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => pickType(t.id)}
                  aria-pressed={typeId === t.id}
                  className={clsx('h-12 rounded-xl px-4 font-semibold', typeId === t.id ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}
                >
                  {t.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {typeId && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ag-servicos">Serviços</Label>
            {/* Abre a lista: com muitos serviços, a tela continua curta. */}
            <button id="ag-servicos" type="button" onClick={() => setPickingServices(true)} className={clsx(box, 'text-left')}>
              <Sparkles className="size-6 shrink-0 text-slate-500" />
              <span className={clsx('min-w-0 flex-1 truncate text-base', chosen.length ? 'font-semibold' : 'text-slate-400')}>
                {chosen.length ? chosen.map((x) => x.name).join(' + ') : 'Selecione os serviços'}
              </span>
              {chosen.length > 0 && (
                <span className="tabular shrink-0 font-semibold text-slate-600">{money(chosen.reduce((t, x) => t + (x.prices[typeId] ?? 0), 0))}</span>
              )}
              <ChevronRight className="size-6 shrink-0 text-slate-500" />
            </button>
          </div>
        )}
      </div>

      <Sheet
        open={pickingServices}
        onClose={() => setPickingServices(false)}
        title="Escolha os serviços"
        footer={
          <Button block size="lg" disabled={!services.length} onClick={() => setPickingServices(false)} icon={<Check className="size-6" />}>
            Pronto
          </Button>
        }
      >
        <div className="flex flex-col gap-2">
          {offered.map((s) => {
            const on = services.includes(s.id)
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setServices(on ? services.filter((x) => x !== s.id) : [...services, s.id])}
                aria-pressed={on}
                className={clsx(
                  'flex min-h-14 items-center gap-3 rounded-xl px-4 text-left font-semibold transition',
                  on ? 'bg-brand-50 ring-2 ring-brand-600' : 'bg-white ring-1 ring-line',
                )}
              >
                <span className={clsx('grid size-6 shrink-0 place-items-center rounded-full', on ? 'bg-brand-600 text-white' : 'ring-2 ring-slate-300')}>
                  {on && <Check className="size-4" strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1">{s.name}</span>
                <span className="tabular shrink-0 text-slate-600">{money(s.prices[typeId] ?? 0)}</span>
              </button>
            )
          })}
        </div>
      </Sheet>

      <Sheet open={pickingTime} onClose={() => setPickingTime(false)} title="Escolha o horário">
        <div className="flex flex-col gap-4">
          <Field label="Dia" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          {slots.isLoading ? (
            <PageLoader />
          ) : free.length === 0 ? (
            <p className="text-muted">Sem horários livres neste dia.</p>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {free.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setSlot(t)
                    setPickingTime(false)
                  }}
                  className={clsx('tabular h-12 rounded-xl font-bold', slot === t ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}
                >
                  {clock(t)}
                </button>
              ))}
            </div>
          )}
        </div>
      </Sheet>
    </Sheet>
  )
}

function IconTile({ children }: { children: ReactNode }) {
  return <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600">{children}</span>
}

/** Liga/desliga grande, fácil de tocar. */
function Switch({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx(
        'relative h-8 w-14 shrink-0 rounded-full transition disabled:opacity-60',
        checked ? 'bg-brand-600' : 'bg-slate-200',
      )}
    >
      <span className={clsx('absolute top-1 left-1 size-6 rounded-full bg-white shadow transition', checked && 'translate-x-6')} />
    </button>
  )
}

/** Número com − e +; o meio também aceita digitar. */
function Stepper({
  label,
  value,
  unit,
  min,
  step,
  disabled,
  onChange,
}: {
  label: string
  value: number
  unit: string
  min: number
  step: number
  disabled?: boolean
  onChange: (v: number) => void
}) {
  const btn = 'grid size-9 place-items-center rounded-lg bg-white text-brand-600 shadow-sm disabled:text-slate-300'
  return (
    <div className="flex shrink-0 items-center gap-1 rounded-xl bg-slate-100 p-1">
      <button type="button" className={btn} aria-label={`Diminuir ${label}`} disabled={disabled || value <= min} onClick={() => onChange(value - step)}>
        <Minus className="size-5" />
      </button>
      <label className="tabular flex w-16 items-baseline justify-center text-base font-bold">
        <input
          type="number"
          inputMode="numeric"
          aria-label={label}
          min={min}
          step={step}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-9 bg-transparent text-right outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          style={{ width: `${String(value).length + 0.6}ch` }}
        />
        {unit && <span className="ml-0.5 font-semibold">{unit.trim()}</span>}
      </label>
      <button type="button" className={btn} aria-label={`Aumentar ${label}`} disabled={disabled} onClick={() => onChange(value + step)}>
        <Plus className="size-5" />
      </button>
    </div>
  )
}

/** Cartão com ícone e título que recolhe; o aparelho lembra se estava aberto. */
function PanelCard({ id, title, icon, defaultOpen = true, children }: { id: string; title: string; icon: ReactNode; defaultOpen?: boolean; children: ReactNode }) {
  const key = `washflow.aberto.${id}`
  const [open, setOpen] = useState(() => {
    try {
      const v = localStorage.getItem(key)
      return v === null ? defaultOpen : v === '1'
    } catch {
      return defaultOpen
    }
  })
  const toggle = () => {
    try {
      localStorage.setItem(key, open ? '0' : '1')
    } catch {
      /* sem armazenamento: só não lembra */
    }
    setOpen(!open)
  }
  return (
    <Card className="px-4 sm:px-5">
      <button type="button" onClick={toggle} aria-expanded={open} className={clsx('flex w-full items-center gap-4 py-4 text-left', open && 'border-b border-line')}>
        <IconTile>{icon}</IconTile>
        <span className="min-w-0 flex-1 text-lg font-bold">{title}</span>
        <ChevronDown className={clsx('size-6 shrink-0 text-slate-500 transition', open && 'rotate-180')} />
      </button>
      {open && children}
    </Card>
  )
}

type Hours = { weekday: number; opens: string; closes: string; break_start: string | null; break_end: string | null }

function RulesTab({ canEdit }: { canEdit: boolean }) {
  const config = useSchedulingConfig()
  const save = useSaveConfig()
  const closed = useClosedDays()
  const toast = useToast()
  const [settings, setSettings] = useState<NonNullable<typeof config.data>['settings'] | null>(null)
  const [hours, setHours] = useState<Record<number, Hours | null>>({})
  const [openDays, setOpenDays] = useState<number[]>([])

  useEffect(() => {
    if (!config.data) return
    setSettings(config.data.settings)
    const map: Record<number, Hours | null> = {}
    for (let d = 0; d < 7; d++) {
      const h = config.data.hours.find((x) => x.weekday === d)
      map[d] = h
        ? { weekday: d, opens: h.opens.slice(0, 5), closes: h.closes.slice(0, 5), break_start: h.break_start?.slice(0, 5) ?? null, break_end: h.break_end?.slice(0, 5) ?? null }
        : null
    }
    setHours(map)
  }, [config.data])

  if (!config.data || !settings) return <PageLoader />
  const setDay = (d: number, p: Partial<Hours> | null) =>
    setHours((all) => ({ ...all, [d]: p === null ? null : { ...(all[d] ?? { weekday: d, opens: '08:00', closes: '18:00', break_start: null, break_end: null }), ...p } }))

  const submit = async () => {
    try {
      await save.mutateAsync({
        settings,
        hours: Object.values(hours)
          .filter((h): h is Hours => !!h)
          .map((h) => ({ ...h, break_start: h.break_start || null, break_end: h.break_end || null })),
      })
      toast.success('Regras de agendamento salvas.')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  
  const settingRows: [keyof typeof settings, string, ReactNode, number, number, string][] = [
    ['cars_per_slot', 'Veículos simultâneos', <Car key="i" className="size-6" />, 1, 1, ''],
    ['slot_minutes', 'Intervalo entre horários', <Timer key="i" className="size-6" />, 10, 5, ' min'],
    ['min_notice_hours', 'Antecedência mínima', <CalendarClock key="i" className="size-6" />, 0, 1, ' h'],
    ['cancel_hours', 'Prazo de cancelamento', <CalendarX2 key="i" className="size-6" />, 0, 1, ' h'],
  ]
  const time = (value: string | null, onChange: (v: string) => void, label: string) => (
    <input
      type="time"
      aria-label={label}
      disabled={!canEdit}
      className="tabular h-10 w-full min-w-0 rounded-lg bg-white px-1 text-sm ring-1 ring-line focus:ring-2 focus:ring-brand-500"
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  )

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-4 sm:p-5">
        <div className="flex items-center gap-4">
          <IconTile>
            <CalendarCheck className="size-6" />
          </IconTile>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold">Agendamento online</p>
            <p className="text-muted">{settings.online_enabled ? 'Liberado' : 'Desligado'}</p>
          </div>
          <Switch
            label="Agendamento online"
            checked={settings.online_enabled}
            disabled={!canEdit}
            onChange={(v) => setSettings({ ...settings, online_enabled: v })}
          />
        </div>
        <button
          type="button"
          className="mt-4 flex min-h-12 w-full items-center gap-3 border-t border-line pt-3 text-left font-semibold text-brand-700"
          onClick={() => navigator.clipboard.writeText(config.data.public_url).then(() => toast.success('Link copiado.'))}
        >
          <Link2 className="size-5 shrink-0" />
          <span className="flex-1">Copiar link de agendamento</span>
          <Copy className="size-5 shrink-0" />
        </button>
      </Card>

      <PanelCard id="agenda-regras" title="Regras de agendamento" icon={<SlidersHorizontal className="size-6" />}>
        <div className="divide-y divide-line">
          {settingRows.map(([key, label, icon, min, step, unit]) => {
            const value = settings[key] as number
            return (
              <div key={key} className="flex items-center gap-3 py-3">
                <span className="shrink-0 text-slate-500">{icon}</span>
                <span className="min-w-0 flex-1 text-[15px] leading-snug font-medium sm:text-base">{label}</span>
                <Stepper
                  label={label}
                  value={value}
                  unit={unit}
                  disabled={!canEdit}
                  onChange={(v) => setSettings({ ...settings, [key]: Math.max(min, v) })}
                  min={min}
                  step={step}
                />
              </div>
            )
          })}
        </div>
      </PanelCard>

      <PanelCard id="agenda-horarios" title="Horários de funcionamento" icon={<Clock className="size-6" />}>
        <div className="divide-y divide-line">
          {WEEKDAYS.map((name, d) => {
            const h = hours[d]
            const full = d < 5 ? `${name}-feira` : name
            const editing = !!h && openDays.includes(d)
            return (
              <div key={name}>
                <div className="flex min-h-14 items-center gap-3">
                  <Switch label={full} checked={!!h} disabled={!canEdit} onChange={() => setDay(d, h ? null : {})} />
                  <span className={clsx('min-w-0 flex-1 text-base font-semibold', !h && 'text-slate-400')}>{full}</span>
                  {h ? (
                    <button
                      type="button"
                      aria-expanded={editing}
                      aria-label={`Horário de ${full}`}
                      onClick={() => setOpenDays(editing ? openDays.filter((x) => x !== d) : [...openDays, d])}
                      className="tabular flex h-11 items-center gap-1 rounded-lg pl-2 text-slate-600"
                    >
                      {h.opens} – {h.closes}
                      <ChevronDown className={clsx('size-5 transition', editing && 'rotate-180')} />
                    </button>
                  ) : (
                    <span className="pr-7 text-slate-400">Fechado</span>
                  )}
                </div>
                {editing && (
                  <div className="grid grid-cols-4 gap-x-1.5 pb-3 sm:gap-x-3">
                    <label className="flex min-w-0 flex-col gap-0.5 text-xs font-semibold text-slate-500">
                      Abre
                      {time(h.opens, (v) => setDay(d, { opens: v }), `${name}: abre`)}
                    </label>
                    <label className="flex min-w-0 flex-col gap-0.5 text-xs font-semibold text-slate-500">
                      Fecha
                      {time(h.closes, (v) => setDay(d, { closes: v }), `${name}: fecha`)}
                    </label>
                    <label className="flex min-w-0 flex-col gap-0.5 text-xs font-semibold text-slate-500">
                      Pausa de
                      {time(h.break_start, (v) => setDay(d, { break_start: v || null }), `${name}: início da pausa`)}
                    </label>
                    <label className="flex min-w-0 flex-col gap-0.5 text-xs font-semibold text-slate-500">
                      Pausa até
                      {time(h.break_end, (v) => setDay(d, { break_end: v || null }), `${name}: fim da pausa`)}
                    </label>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </PanelCard>

      <PanelCard id="agenda-feriados" title="Feriados e dias fechados" icon={<CalendarOff className="size-6" />} defaultOpen={false}>
        <div className="flex flex-col gap-3 py-3">
          {canEdit && (
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-slate-700">Escolha um dia para fechar (pode adicionar quantos quiser)</span>
              <input
                type="date"
                value=""
                min={isoDay(new Date())}
                onChange={(e) => {
                  const picked = e.target.value
                  if (!picked || config.data?.closed_days.some((c) => c.day === picked)) return
                  closed.add.mutate({ day: picked, reason: null }, { onError: (err) => toast.error(err.message) })
                }}
                className="h-12 w-full rounded-xl bg-white px-3 text-base ring-1 ring-line focus:ring-2 focus:ring-brand-500 sm:w-64"
              />
            </label>
          )}
          {config.data.closed_days.length === 0 && <p className="text-muted">Nenhum dia fechado marcado.</p>}
          {config.data.closed_days.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {[...config.data.closed_days]
                .sort((x, y) => x.day.localeCompare(y.day))
                .map((c) => (
                  <span key={c.id} className="flex h-11 items-center gap-1 rounded-xl bg-slate-100 pr-1 pl-3 font-semibold">
                    {dateBR(c.day)}
                    {canEdit && (
                      <button
                        className="grid size-9 place-items-center rounded-lg text-red-600 hover:bg-red-50"
                        aria-label={`Remover ${dateBR(c.day)}`}
                        onClick={() => closed.remove.mutate(c.id)}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </span>
                ))}
            </div>
          )}
        </div>
      </PanelCard>

      {canEdit && (
        <BottomBar>
          <Button size="lg" loading={save.isPending} onClick={submit} icon={<Check className="size-6" />}>
            Salvar regras
          </Button>
        </BottomBar>
      )}
    </div>
  )
}
