const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export const money = (cents: number) => brl.format(cents / 100)

/** "70,00" → 7000 centavos. Aceita "70", "70,5", "1.234,56". */
export function parseMoney(text: string): number | null {
  const clean = text.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')
  if (!clean) return null
  const value = Number(clean)
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : null
}

export const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',')

export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000))
  if (minutes < 1) return 'agora'
  if (minutes < 60) return `há ${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours < 24) return rest ? `há ${hours}h${String(rest).padStart(2, '0')}` : `há ${hours}h`
  const days = Math.floor(hours / 24)
  return days === 1 ? 'ontem' : `há ${days} dias`
}

export const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** dd/mm/aaaa no fuso do aparelho. */
export const dayBR = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

export const dateBR = (iso: string) => new Date(iso + (iso.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('pt-BR')

export function phoneBR(digits: string): string {
  const d = digits.replace(/^55/, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return digits
}

export const cpfBR = (d: string) =>
  d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name

/** Nome e sobrenome ("Ana Paula Souza" → "Ana Souza"), para a equipe achar o cliente no pátio. */
export const shortName = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts.length <= 2 ? parts.join(' ') : `${parts[0]} ${parts[parts.length - 1]}`
}

export const PAYMENT_LABELS: Record<string, string> = {
  pix: 'Pix',
  debit: 'Débito',
  credit: 'Crédito',
  cash: 'Dinheiro',
  subscription: 'Assinatura',
  loyalty: 'Fidelidade',
  package: 'Pacote',
  later: 'Pagar depois',
}
