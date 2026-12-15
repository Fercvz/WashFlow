import clsx from 'clsx'
import { CalendarPlus, Check, ChevronLeft, ChevronRight, Copy, MessageCircle, Plus, Trash2, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
import { PageHeader, usePageTab } from '@/features/panel/PageTabs'

/** Agenda do lava-rápido (painel): pedidos, o dia e as regras de agendamento. */
export function AgendaPage() {
  const { data: me } = useMe()
  const [tab] = usePageTab(AGENDA_TABS)
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
      <PageHeader title="Agenda" tabs={AGENDA_TABS} current={tab} />
      <div className="mt-6">{tab === 'agenda' ? <AgendaTab /> : <RulesTab canEdit={isOwner(me)} />}</div>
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
    // Espaço no fim para o botão fixo "Novo agendamento" não cobrir nada.
    <div className="flex flex-col gap-6 pb-24">
      {!!pending.data?.pending.length && (
        <section className="flex flex-col gap-3">
          <SectionTitle>Esperando resposta</SectionTitle>
          {pending.data.pending.map((a) => (
            <RequestCard key={a.id} a={a} onReject={setRejecting} />
          ))}
        </section>
      )}

      {/* Calendário primeiro: o mês inteiro cabe na tela; tocar num dia desce para a lista. */}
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
                    'flex h-12 flex-col items-center justify-center rounded-xl text-sm font-semibold sm:h-14 transition active:scale-95',
                    d === day ? 'bg-brand-600 text-white' : d === today ? 'bg-brand-50 text-brand-800 ring-1 ring-brand-200' : 'hover:bg-slate-50',
                    d < today && d !== day && 'text-slate-400',
                  )}
                >
                  <span>{Number(d.slice(8))}</span>
                  <span
                    className={clsx(
                      'tabular mt-0.5 min-w-5 rounded-full px-1 text-xs leading-4 font-bold sm:leading-5',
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

/** Agendamento feito pelo atendente (telefone, balcão): entra já confirmado. */
function NewAppointmentSheet({ open, day: initialDay, onClose }: { open: boolean; day: string; onClose: () => void }) {
  const catalog = useCatalog()
  const actions = useAppointmentActions()
  const toast = useToast()
  const key = useRef(newKey())
  const [day, setDay] = useState(initialDay)
  const [typeId, setTypeId] = useState('')
  const [services, setServices] = useState<string[]>([])
  const [slot, setSlot] = useState<string | null>(null)
  const [form, setForm] = useState({ name: '', whatsapp: '', email: '', plate: '', model: '' })
  useEffect(() => setDay(initialDay), [initialDay])

  const slots = useQuery({
    queryKey: ['staff-slots', day, typeId, services],
    queryFn: () => unwrap(api.GET('/api/appointments/slots', { params: { query: { day, vehicle_type_id: typeId, service_ids: services } } })),
    enabled: open && !!typeId && services.length > 0,
  })
  const types = catalog.data?.vehicle_types.filter((t) => t.active) ?? []
  const offered = catalog.data?.services.filter((s) => s.active && typeId && s.prices[typeId] != null) ?? []
  const ok = !!slot && form.name.trim().length >= 2 && form.whatsapp.replace(/\D/g, '').length >= 10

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

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Novo agendamento"
      wide
      footer={
        <Button block size="lg" disabled={!ok} loading={actions.create.isPending} onClick={save} icon={<CalendarPlus className="size-5" />}>
          Agendar
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome do cliente" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Field label="WhatsApp" inputMode="tel" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: maskPhone(e.target.value) })} />
          <Field label="Placa (opcional)" value={formatPlate(form.plate)} onChange={(e) => setForm({ ...form, plate: cleanPlate(e.target.value) })} />
          <Field label="Modelo (opcional)" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
          <Field label="E-mail (opcional)" type="email" className="sm:col-span-2" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="flex flex-wrap gap-2">
          {types.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTypeId(t.id)
                setServices([])
                setSlot(null)
              }}
              className={clsx('h-12 rounded-xl px-4 font-semibold', typeId === t.id ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}
            >
              {t.name}
            </button>
          ))}
        </div>
        {typeId && (
          <div className="flex flex-wrap gap-2">
            {offered.map((s) => {
              const on = services.includes(s.id)
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setServices(on ? services.filter((x) => x !== s.id) : [...services, s.id])
                    setSlot(null)
                  }}
                  className={clsx('h-12 rounded-xl px-4 font-semibold', on ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}
                >
                  {s.name} · {money(s.prices[typeId] ?? 0)}
                </button>
              )
            })}
          </div>
        )}
        <Field label="Dia" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        {services.length > 0 && (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {(slots.data?.slots ?? []).map((t) => (
              <button
                key={t}
                onClick={() => setSlot(t)}
                className={clsx('tabular h-12 rounded-xl font-bold', slot === t ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}
              >
                {clock(t)}
              </button>
            ))}
            {slots.data && slots.data.slots.length === 0 && <p className="col-span-full text-muted">Sem horários livres neste dia.</p>}
          </div>
        )}
      </div>
    </Sheet>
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
  const num = (k: keyof typeof settings) => (e: React.ChangeEvent<HTMLInputElement>) => setSettings({ ...settings, [k]: Number(e.target.value) })

  const settingRows: [keyof typeof settings, string, number, number][] = [
    ['cars_per_slot', 'Carros ao mesmo tempo', 1, 1],
    ['slot_minutes', 'Intervalo entre horários (min)', 10, 5],
    ['min_notice_hours', 'Antecedência mínima (horas)', 0, 1],
    ['cancel_hours', 'Cliente cancela até (horas antes)', 0, 1],
  ]
  const time = (value: string | null, onChange: (v: string) => void, label: string) => (
    <input
      type="time"
      aria-label={label}
      disabled={!canEdit}
      className="tabular h-9 w-full min-w-0 rounded-lg bg-white px-1 text-sm ring-1 ring-line focus:ring-2 focus:ring-brand-500"
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  )

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-3 p-4 sm:p-5">
        <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 text-lg font-semibold">
          Agendamento liberado
          <input
            type="checkbox"
            className="size-7 shrink-0 accent-brand-600"
            disabled={!canEdit}
            checked={settings.online_enabled}
            onChange={(e) => setSettings({ ...settings, online_enabled: e.target.checked })}
          />
        </label>
        <div className="flex flex-col gap-1 rounded-xl bg-slate-50 py-1 pr-1 pl-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">Página para divulgar</span>
            <button
              type="button"
              className="grid size-11 shrink-0 place-items-center rounded-xl text-brand-700 hover:bg-white active:bg-white"
              aria-label="Copiar endereço"
              title="Copiar endereço"
              onClick={() => navigator.clipboard.writeText(config.data.public_url).then(() => toast.success('Endereço copiado.'))}
            >
              <Copy className="size-5" />
            </button>
          </div>
          <span className="pr-2 pb-2 break-all text-slate-700">{config.data.public_url}</span>
        </div>
      </Card>

      <section>
        <SectionTitle>Regras</SectionTitle>
        <Card className="divide-y divide-line">
          {settingRows.map(([key, label, min, step]) => (
            <label key={key} className="flex items-center justify-between gap-3 px-4 py-1.5 sm:px-5">
              <span className="text-sm font-medium text-slate-700 sm:text-base">{label}</span>
              <input
                type="number"
                min={min}
                step={step}
                inputMode="numeric"
                disabled={!canEdit}
                value={settings[key] as number}
                onChange={num(key)}
                className="tabular h-9 w-16 shrink-0 rounded-lg bg-white px-1 text-center text-base font-bold ring-1 ring-line focus:ring-2 focus:ring-brand-500"
              />
            </label>
          ))}
        </Card>
      </section>

      <section>
        <SectionTitle>Dias e horários de funcionamento</SectionTitle>
        <Card className="divide-y divide-line">
          {WEEKDAYS.map((name, d) => {
            const h = hours[d]
            return (
              <div key={name}>
                {/* A linha inteira marca ou desmarca o dia. */}
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setDay(d, h ? null : {})}
                  aria-pressed={!!h}
                  className="flex min-h-12 w-full items-center gap-3 px-4 text-left sm:px-5"
                >
                  <span
                    className={clsx(
                      'grid size-7 shrink-0 place-items-center rounded-full',
                      h ? 'bg-brand-600 text-white' : 'ring-2 ring-slate-300',
                    )}
                  >
                    {h && <Check className="size-5" strokeWidth={3} />}
                  </span>
                  <span className={clsx('flex-1 text-base font-semibold', !h && 'text-slate-400')}>{name}</span>
                  {h && (
                    <span className="tabular text-sm text-muted">
                      {h.opens} às {h.closes}
                    </span>
                  )}
                </button>
                {h && (
                  <div className="grid grid-cols-4 gap-x-1.5 px-3 pb-3 sm:gap-x-3 sm:px-5">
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
        </Card>
      </section>

      <section>
        <SectionTitle>Feriados e dias fechados</SectionTitle>
        <Card className="flex flex-col gap-3 p-4 sm:p-5">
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
        </Card>
      </section>

      {canEdit && (
        <BottomBar>
          <Button size="lg" loading={save.isPending} onClick={submit}>
            Salvar regras
          </Button>
        </BottomBar>
      )}
    </div>
  )
}
