/** Horário de retirada: quando o cliente vem buscar o carro. Contas puras, no fuso do aparelho. */

const MIN = 60_000

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()
const hhmm = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

/**
 * Horários de um toque, só de hoje: os 4 primeiros de meia em meia hora, depois de hora em hora.
 * Começa pelo menos 20 minutos à frente, porque antes disso nenhum carro fica pronto.
 */
export function pickupSlots(now: Date, max = 11): Date[] {
  const half = 30 * MIN
  let at = new Date(Math.ceil((now.getTime() + 20 * MIN) / half) * half)
  const out: Date[] = []
  while (out.length < max && sameDay(at, now)) {
    if (out.length < 4 || at.getMinutes() === 0) out.push(at)
    at = new Date(at.getTime() + half)
  }
  return out
}

/** "15:30" hoje, "amanhã 10:00", ou "02/01 10:00". */
export function pickupLabel(iso: string, now = new Date()): string {
  const at = new Date(iso)
  if (sameDay(at, now)) return hhmm(at)
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  if (sameDay(at, tomorrow)) return `amanhã ${hhmm(at)}`
  return `${at.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${hhmm(at)}`
}

/** Quanto falta para a retirada. `soon`: falta meia hora ou menos (ou já passou). */
export function pickupLeft(iso: string, now = new Date()): { text: string; soon: boolean } {
  const minutes = Math.round((new Date(iso).getTime() - now.getTime()) / MIN)
  const abs = Math.abs(minutes)
  const span = abs < 60 ? `${abs} min` : `${Math.floor(abs / 60)}h${abs % 60 ? String(abs % 60).padStart(2, '0') : ''}`
  if (minutes < 0) return { text: abs < 24 * 60 ? `passou ${span}` : 'já passou', soon: true }
  if (minutes === 0) return { text: 'agora', soon: true }
  return { text: minutes < 24 * 60 ? `em ${span}` : '', soon: minutes <= 30 }
}

/** A hora de retirada só interessa enquanto o carro está no pátio. */
export const showsPickup = (o: { pickup_at: string | null; status: string }) => !!o.pickup_at && o.status !== 'delivered' && o.status !== 'cancelled'

const pad = (n: number) => String(n).padStart(2, '0')
export const dayInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const timeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** Dia e hora digitados → ISO em UTC; vazio enquanto faltar um dos dois. */
export function fromInputs(day: string, time: string): string | null {
  if (!day || !time) return null
  const at = new Date(`${day}T${time}:00`)
  return Number.isNaN(at.getTime()) ? null : at.toISOString()
}
