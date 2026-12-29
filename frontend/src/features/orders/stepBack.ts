import type { Order } from '@/api/client'

/** Tempo em que o tablet pode desfazer o pagamento (o mesmo UNDO_WINDOW_SECONDS da API). */
const UNDO_PAY_MS = 120_000

export type StepBack = { action: 'undoStart' | 'undoReady' | 'undoPay'; to: string }

/**
 * Para qual etapa a OS pode voltar: pronta → em andamento → na fila.
 * Finalizada volta para pronta no tablet só logo depois de finalizar; o dono e o
 * atendente têm "Corrigir pagamento", sem limite de tempo.
 */
export function stepBack(o: Pick<Order, 'status' | 'delivered_at' | 'deleted_at'>, staff: boolean, now: number): StepBack | null {
  if (o.deleted_at) return null
  if (o.status === 'in_progress') return { action: 'undoStart', to: 'a fila' }
  if (o.status === 'ready') return { action: 'undoReady', to: 'em andamento' }
  if (o.status === 'delivered' && !staff && o.delivered_at && now - Date.parse(o.delivered_at) < UNDO_PAY_MS) return { action: 'undoPay', to: 'pronta' }
  return null
}
