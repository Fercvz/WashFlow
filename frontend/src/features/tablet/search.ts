import type { OrderCard } from '@/api/client'

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

const compact = (s: string) => fold(s).replace(/[^a-z0-9]/g, '')

/**
 * Busca do pátio: placa (com ou sem traço), carro, cor ou nome do cliente. Cada palavra digitada
 * precisa aparecer em algum lugar, em qualquer ordem e sem acento.
 */
export function matchesSearch(order: Pick<OrderCard, 'plate' | 'vehicle_model' | 'vehicle_color' | 'customer_name'>, query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const text = fold([order.vehicle_model, order.vehicle_color, order.customer_name].join(' '))
  const plate = compact(order.plate ?? '')
  return words.every((w) => text.includes(w) || (compact(w).length > 0 && plate.includes(compact(w))))
}
