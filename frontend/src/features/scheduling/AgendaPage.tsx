import clsx from 'clsx'
import { CalendarPlus, ChevronLeft, ChevronRight, Copy, MessageCircle, Plus, Trash2, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { newKey } from '@/api/client'
import { isOwner, useMe } from '@/features/auth/useMe'
import { openWhatsApp, useCatalog } from '@/features/orders/api'
import { maskPhone } from '@/features/tablet/entry/draft'
import { clock, dateBR, money } from '@/lib/format'
import { cleanPlate, formatPlate } from '@/lib/plate'
import { Button } from '@/shared/ui/Button'
import { Card, EmptyState, Field, PageLoader, SectionTitle } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { RejectSheet, RequestCard, StatusBadge, TodayCard } from './AppointmentCards'
import {
  addDays,
  dayLabel,
  isoDay,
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

/** Agenda do lava-rápido (painel): pedidos, o dia e as regras de agendamento. */
export function AgendaPage() {
  const { data: me } = useMe()
  const [tab, setTab] = useState<'agenda' | 'rules'>('agenda')
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-3xl font-extrabold tracking-tight">Agenda</h1>
      <div className="mt-5 flex gap-2">
        {(
          [
            ['agenda', 'Agendamentos'],
            ['rules', 'Regras'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={clsx('h-10 rounded-xl px-4 text-sm font-semibold', tab === key ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-line')}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-6">{tab === 'agenda' ? <AgendaTab /> : <RulesTab canEdit={isOwner(me)} />}</div>
    </div>
  )
}

function AgendaTab() {
  const [day, setDay] = useState(() => isoDay(new Date()))
  const [rejecting, setRejecting] = useState<Appointment | null>(null)
  const [creating, setCreating] = useState(false)
  const pending = usePendingAppointments()
  const list = useAppointments(day)
  const actions = useAppointmentActions()
  const toast = useToast()

  const reminder = async (a: Appointment) => {
    try {
      openWhatsApp((await actions.message(a.id, 'reminder')).whatsapp_url)
    } catch (e) {
      toast.error((e as Error).message)
    }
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

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setDay(addDays(day, -1))} icon={<ChevronLeft className="size-5" />} aria-label="Dia anterior" />
          <p className="min-w-48 flex-1 text-center text-lg font-bold capitalize">{dayLabel(day)}</p>
          <Button variant="secondary" onClick={() => setDay(addDays(day, 1))} icon={<ChevronRight className="size-5" />} aria-label="Próximo dia" />
          <Button onClick={() => setCreating(true)} icon={<Plus className="size-5" />}>
            Novo agendamento
          </Button>
        </div>
        {list.isLoading ? (
          <PageLoader />
        ) : !list.data?.length ? (
          <Card>
            <EmptyState icon={<CalendarPlus className="size-7" />} title="Nenhum agendamento neste dia" />
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {list.data.map((a) =>
              a.status === 'confirmed' ? (
                <div key={a.id} className="flex flex-col gap-2">
                  <TodayCard a={a} entryPath="/patio/entrada" />
                  <div className="flex flex-wrap gap-2 px-1">
                    <Button size="md" variant="ghost" onClick={() => reminder(a)} icon={<MessageCircle className="size-5" />}>
                      Lembrete no WhatsApp
                    </Button>
                    <Button
                      size="md"
                      variant="ghost"
                      onClick={() => actions.cancel.mutate({ id: a.id }, { onError: (e) => toast.error(e.message) })}
                      icon={<XCircle className="size-5" />}
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              ) : (
                <Card key={a.id} className="flex items-center gap-4 p-4">
                  <span className="tabular text-xl font-extrabold">{clock(a.starts_at)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{a.customer_name}</p>
                    <p className="truncate text-sm text-muted">
                      {a.items.map((i) => i.description).join(', ')} · {money(a.total_cents)}
                    </p>
                  </div>
                  <StatusBadge status={a.status} />
                </Card>
              ),
            )}
          </div>
        )}
      </section>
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
  const [closedDay, setClosedDay] = useState({ day: '', reason: '' })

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

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-4 p-5">
        <label className="flex cursor-pointer items-center gap-3 text-lg font-semibold">
          <input
            type="checkbox"
            className="size-6 accent-brand-600"
            disabled={!canEdit}
            checked={settings.online_enabled}
            onChange={(e) => setSettings({ ...settings, online_enabled: e.target.checked })}
          />
          Clientes podem agendar pela página do lava-rápido
        </label>
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm">
          <span className="font-semibold">Página para divulgar:</span>
          <span className="min-w-0 flex-1 truncate">{config.data.public_url}</span>
          <Button
            size="md"
            variant="ghost"
            icon={<Copy className="size-4" />}
            onClick={() => navigator.clipboard.writeText(config.data.public_url).then(() => toast.success('Endereço copiado.'))}
          >
            Copiar
          </Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Carros ao mesmo tempo" type="number" min={1} disabled={!canEdit} value={settings.cars_per_slot} onChange={num('cars_per_slot')} />
          <Field label="Intervalo entre horários (min)" type="number" min={10} step={5} disabled={!canEdit} value={settings.slot_minutes} onChange={num('slot_minutes')} />
          <Field label="Antecedência mínima (h de funcionamento)" type="number" min={0} disabled={!canEdit} value={settings.min_notice_hours} onChange={num('min_notice_hours')} />
          <Field label="Cliente cancela até (h antes)" type="number" min={0} disabled={!canEdit} value={settings.cancel_hours} onChange={num('cancel_hours')} />
        </div>
      </Card>

      <Card className="divide-y divide-line">
        {WEEKDAYS.map((name, d) => {
          const h = hours[d]
          return (
            <div key={name} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <label className="flex w-32 items-center gap-2 font-semibold">
                <input type="checkbox" className="size-5 accent-brand-600" disabled={!canEdit} checked={!!h} onChange={(e) => setDay(d, e.target.checked ? {} : null)} />
                {name}
              </label>
              {h ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <input type="time" disabled={!canEdit} className="h-11 rounded-lg px-2 ring-1 ring-line" value={h.opens} onChange={(e) => setDay(d, { opens: e.target.value })} />
                  às
                  <input type="time" disabled={!canEdit} className="h-11 rounded-lg px-2 ring-1 ring-line" value={h.closes} onChange={(e) => setDay(d, { closes: e.target.value })} />
                  <span className="ml-2 text-muted">pausa</span>
                  <input type="time" disabled={!canEdit} className="h-11 rounded-lg px-2 ring-1 ring-line" value={h.break_start ?? ''} onChange={(e) => setDay(d, { break_start: e.target.value || null })} />
                  às
                  <input type="time" disabled={!canEdit} className="h-11 rounded-lg px-2 ring-1 ring-line" value={h.break_end ?? ''} onChange={(e) => setDay(d, { break_end: e.target.value || null })} />
                </div>
              ) : (
                <span className="text-muted">Fechado</span>
              )}
            </div>
          )
        })}
      </Card>
      {canEdit && (
        <Button size="lg" loading={save.isPending} onClick={submit} className="self-start">
          Salvar regras
        </Button>
      )}

      <section>
        <SectionTitle>Feriados e dias fechados</SectionTitle>
        <Card className="flex flex-col gap-3 p-5">
          {canEdit && (
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Dia" type="date" value={closedDay.day} onChange={(e) => setClosedDay({ ...closedDay, day: e.target.value })} />
              <Field label="Motivo" className="min-w-48 flex-1" value={closedDay.reason} onChange={(e) => setClosedDay({ ...closedDay, reason: e.target.value })} />
              <Button
                disabled={!closedDay.day}
                onClick={() =>
                  closed.add.mutate(
                    { day: closedDay.day, reason: closedDay.reason || null },
                    { onSuccess: () => setClosedDay({ day: '', reason: '' }), onError: (e) => toast.error(e.message) },
                  )
                }
              >
                Adicionar
              </Button>
            </div>
          )}
          {config.data.closed_days.length === 0 && <p className="text-muted">Nenhum dia fechado marcado.</p>}
          {config.data.closed_days.map((c) => (
            <div key={c.id} className="flex items-center gap-3">
              <span className="font-semibold">{dateBR(c.day)}</span>
              <span className="flex-1 text-muted">{c.reason}</span>
              {canEdit && (
                <button className="grid size-11 place-items-center rounded-xl text-red-600 hover:bg-red-50" aria-label="Remover" onClick={() => closed.remove.mutate(c.id)}>
                  <Trash2 className="size-5" />
                </button>
              )}
            </div>
          ))}
        </Card>
      </section>
    </div>
  )
}
