import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type S } from '@/api/client'

export type Appointment = S['AppointmentOut']
export type SchedulingConfig = S['SchedulingConfigOut']
export type PublicShop = S['PublicShopOut']
export type PublicAppointment = S['PublicAppointmentOut']
export type AppointmentStatus = S['AppointmentStatus']

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  requested: 'Aguardando resposta',
  confirmed: 'Confirmado',
  rejected: 'Recusado',
  expired: 'Expirou',
  cancelled: 'Cancelado',
  arrived: 'Chegou',
  no_show: 'Não compareceu',
}

export const WEEKDAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']

export const akeys = {
  pending: ['appointments', 'pending'] as const,
  list: (day: string, days: number) => ['appointments', 'list', day, days] as const,
  config: ['scheduling', 'config'] as const,
  one: (id: string) => ['appointments', id] as const,
}

/** Data local AAAA-MM-DD (sem passar pelo UTC). */
export function isoDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() + n)
  return isoDay(d)
}

export const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })

export const usePendingAppointments = () =>
  useQuery({
    queryKey: akeys.pending,
    queryFn: () => unwrap(api.GET('/api/appointments/pending')),
    refetchInterval: 20_000,
  })

export const useAppointments = (day: string, days = 1) =>
  useQuery({
    queryKey: akeys.list(day, days),
    queryFn: () => unwrap(api.GET('/api/appointments', { params: { query: { day, days } } })),
    refetchInterval: 30_000,
  })

export const useAppointment = (id: string | null) =>
  useQuery({
    queryKey: akeys.one(id ?? ''),
    queryFn: () => unwrap(api.GET('/api/appointments/{appointment_id}', { params: { path: { appointment_id: id ?? '' } } })),
    enabled: !!id,
  })

export const useSchedulingConfig = () =>
  useQuery({ queryKey: akeys.config, queryFn: () => unwrap(api.GET('/api/scheduling/config')) })

const path = (id: string) => ({ params: { path: { appointment_id: id } } })

export function useAppointmentActions() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: ['appointments'] })
  return {
    confirm: useMutation({
      mutationFn: ({ id, actor }: { id: string; actor?: string | null }) =>
        unwrap(api.POST('/api/appointments/{appointment_id}/confirm', { ...path(id), body: { acting_employee_id: actor ?? null } })),
      onSuccess: refresh,
    }),
    reject: useMutation({
      mutationFn: ({ id, reason, suggestion }: { id: string; reason: string | null; suggestion: string | null }) =>
        unwrap(api.POST('/api/appointments/{appointment_id}/reject', { ...path(id), body: { reason, suggestion } })),
      onSuccess: refresh,
    }),
    noShow: useMutation({
      mutationFn: ({ id }: { id: string }) => unwrap(api.POST('/api/appointments/{appointment_id}/no-show', { ...path(id), body: {} })),
      onSuccess: refresh,
    }),
    cancel: useMutation({
      mutationFn: ({ id }: { id: string }) => unwrap(api.POST('/api/appointments/{appointment_id}/cancel', { ...path(id), body: {} })),
      onSuccess: refresh,
    }),
    create: useMutation({
      mutationFn: (body: S['AppointmentIn']) => unwrap(api.POST('/api/appointments', { body })),
      onSuccess: refresh,
    }),
    message: (id: string, kind: 'confirmed' | 'reminder') =>
      unwrap(api.GET('/api/appointments/{appointment_id}/message', { ...path(id), params: { ...path(id).params, query: { kind } } })),
  }
}

export function useSaveConfig() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: S['SchedulingConfigIn']) => unwrap(api.PUT('/api/scheduling/config', { body })),
    onSuccess: (data) => qc.setQueryData(akeys.config, data),
  })
}

export function useClosedDays() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: akeys.config })
  return {
    add: useMutation({
      mutationFn: (body: S['ClosedDayIn']) => unwrap(api.POST('/api/scheduling/closed-days', { body })),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        unwrap(api.DELETE('/api/scheduling/closed-days/{closed_id}', { params: { path: { closed_id: id } } })),
      onSuccess: refresh,
    }),
  }
}

/** Bipe curto pelo alto-falante do aparelho (sem arquivo de áudio). */
export function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const tones = [880, 1175, 880]
    tones.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = freq
      osc.connect(gain)
      gain.connect(ctx.destination)
      const t = ctx.currentTime + i * 0.22
      gain.gain.setValueAtTime(0.25, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2)
      osc.start(t)
      osc.stop(t + 0.2)
    })
    setTimeout(() => ctx.close(), 1200)
  } catch {
    // sem som disponível: o aviso visual continua
  }
}

/** Horário de funcionamento agrupado: dias seguidos com o mesmo horário viram uma linha
 *  ("Seg a Sex · 08:00 às 18:00"). Dias sem horário ficam de fora. */
export function groupHours(hours: { weekday: number; opens: string; closes: string }[]): string[] {
  const short = (d: number) => (WEEKDAYS[d] ?? '').slice(0, 3)
  const range = (h: { opens: string; closes: string }) => `${h.opens.slice(0, 5)} às ${h.closes.slice(0, 5)}`
  const sorted = [...hours].sort((a, b) => a.weekday - b.weekday)
  const lines: { first: number; last: number; text: string }[] = []
  for (const h of sorted) {
    const prev = lines[lines.length - 1]
    if (prev && prev.text === range(h) && prev.last === h.weekday - 1) prev.last = h.weekday
    else lines.push({ first: h.weekday, last: h.weekday, text: range(h) })
  }
  return lines.map((l) => {
    const days = l.first === l.last ? short(l.first) : `${short(l.first)} a ${short(l.last)}`
    return `${days} · ${l.text}`
  })
}

/** Agendamentos que ainda valem (contam no calendário). */
export const isActive = (a: Pick<Appointment, 'status'>) => !['rejected', 'expired', 'cancelled'].includes(a.status)

/** Agrupa por dia (data local), na ordem do horário. */
export function groupByDay<T extends { starts_at: string }>(list: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>()
  for (const a of [...list].sort((x, y) => x.starts_at.localeCompare(y.starts_at))) {
    const day = isoDay(new Date(a.starts_at))
    groups.set(day, [...(groups.get(day) ?? []), a])
  }
  return [...groups.entries()]
}

/** Dias do mês para o calendário, começando no domingo (null = casa vazia antes do dia 1). */
export function monthGrid(month: string): (string | null)[] {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const first = new Date(y, m - 1, 1)
  const days = new Date(y, m, 0).getDate()
  return [
    ...Array<null>(first.getDay()).fill(null),
    ...Array.from({ length: days }, (_, i) => isoDay(new Date(y, m - 1, i + 1))),
  ]
}

export const monthStart = (day: string) => `${day.slice(0, 7)}-01`

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return isoDay(new Date(y, m - 1 + n, 1))
}

/** "Dezembro de 2026" (só a primeira letra maiúscula). */
export function monthLabel(month: string): string {
  const t = new Date(`${month.slice(0, 7)}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}
