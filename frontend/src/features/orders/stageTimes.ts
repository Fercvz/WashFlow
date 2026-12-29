import type { Order } from '@/api/client'
import type { StatusKind } from '@/shared/ui/StatusPill'

/** Quanto tempo o carro ficou em cada etapa. Contas puras. */

const MIN = 60_000

export type StageTime = {
  kind: Extract<StatusKind, 'waiting' | 'progress' | 'ready'>
  label: string
  /** Vazios enquanto o carro não chega (ou não sai) da etapa. */
  from: string | null
  to: string | null
  minutes: number | null
  /** O carro está nesta etapa agora: o tempo continua contando. */
  running: boolean
  /** Foi da fila direto para pronto, sem tocar em Iniciar: não há tempo de lavagem. */
  skipped: boolean
}

type Times = Pick<Order, 'status' | 'created_at' | 'started_at' | 'ready_at' | 'delivered_at' | 'cancelled_at'>

/** Minutos de relógio, para a duração bater com os horários mostrados (14:02 → 14:20 = 18). */
const minutesBetween = (from: string, to: string | number) =>
  Math.max(0, Math.floor(new Date(to).getTime() / MIN) - Math.floor(Date.parse(from) / MIN))

/**
 * Fila, lavagem e espera pelo cliente. Quando a OS volta uma etapa, a API apaga o horário do
 * toque errado, então a etapa anterior segue contando desde o começo dela.
 */
export function stageTimes(o: Times, now: number): StageTime[] {
  const skipped = !!o.started_at && o.started_at === o.ready_at
  const stage = (kind: StageTime['kind'], label: string, from: string | null, next: string | null): StageTime => {
    // Cancelada no meio de uma etapa: a conta para na hora do cancelamento.
    const to = from ? (next ?? o.cancelled_at) : null
    const running = !!from && !to
    return { kind, label, from, to, minutes: from ? minutesBetween(from, to ?? now) : null, running, skipped: false }
  }
  return [
    stage('waiting', 'Na fila', o.created_at, o.started_at),
    { ...stage('progress', 'Lavando', o.started_at, o.ready_at), skipped },
    stage('ready', 'Pronto, esperando o cliente', o.ready_at, o.delivered_at),
  ]
}

/** "menos de 1 min", "45 min", "2h05", "1 dia e 3h". */
export function durationLabel(minutes: number): string {
  if (minutes < 1) return 'menos de 1 min'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h${minutes % 60 ? String(minutes % 60).padStart(2, '0') : ''}`
  const days = Math.floor(hours / 24)
  return `${days} ${days === 1 ? 'dia' : 'dias'}${hours % 24 ? ` e ${hours % 24}h` : ''}`
}
