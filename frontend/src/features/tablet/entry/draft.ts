import type { ItemIn, Order, VehicleCard } from '@/api/client'
import type { DamageMark } from '@/features/orders/CarDiagram'
import { centsToInput, parseMoney } from '@/lib/format'
import { isValidPlate } from '@/lib/plate'
import type { Gender } from '@/shared/ui/ChoicePills'

export type PhotoDraft = { blob: Blob; preview: string; angle: string; fileName: string; isVideo: boolean }

/** "Outros": serviço fora do catálogo, com nome e valor digitados. Nulo = não marcado. */
export type OtherService = { name: string; price: string }

export type Draft = {
  plate: string
  noPlate: boolean
  card: VehicleCard | null
  walkIn: boolean // lavagem única: entra sem os dados do cliente
  vehicle: { vehicle_type_id: string; model: string; color: string }
  customer: {
    name: string
    whatsapp: string
    email: string
    cpf: string
    birth_date: string
    accepts_marketing: boolean
    gender?: Gender
  }
  services: string[]
  other: OtherService | null
  products: Record<string, number>
  photos: PhotoDraft[]
  damages: DamageMark[]
  belongings: string
  key_tag: string
  notes: string
  referral: string
  pickupAt: string | null // quando o cliente vem retirar (opcional)
}

export const emptyDraft = (): Draft => ({
  plate: '',
  noPlate: false,
  card: null,
  walkIn: false,
  vehicle: { vehicle_type_id: '', model: '', color: '' },
  customer: { name: '', whatsapp: '', email: '', cpf: '', birth_date: '', accepts_marketing: true },
  services: [],
  other: null,
  products: {},
  photos: [],
  damages: [],
  belongings: '',
  key_tag: '',
  notes: '',
  referral: '',
  pickupAt: null,
})

const digits = (s: string) => s.replace(/\D/g, '')

export function cpfValid(raw: string): boolean {
  const cpf = digits(raw)
  if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false
  for (const size of [9, 10]) {
    let total = 0
    for (let i = 0; i < size; i++) total += Number(cpf[i]) * (size + 1 - i)
    if (((total * 10) % 11) % 10 !== Number(cpf[size])) return false
  }
  return true
}

/** Escolhe (ou desmarca) o carro. O carro que veio como avulso continua avulso, sem perguntar nada. */
export const withCard = (d: Draft, card: VehicleCard | null): Draft => ({ ...d, card, walkIn: card?.walk_in ?? false })

/** Vai cadastrar o cliente agora: carro novo, ou carro que só tinha vindo como avulso. */
export const registering = (d: Draft) => !d.walkIn && (!d.card || d.card.walk_in)

/** O que ainda falta para seguir do passo da placa (mensagens curtas para o tablet). */
export function plateStepMissing(d: Draft): string[] {
  if (d.card?.open_order_number) return ['Este carro já está no pátio']
  if (d.card) return registering(d) ? customerMissing(d.customer) : []
  const miss: string[] = []
  if (!d.noPlate && !isValidPlate(d.plate)) miss.push('placa')
  if (!d.vehicle.vehicle_type_id) miss.push('tipo')
  if (!d.vehicle.model.trim()) miss.push('modelo')
  if (!d.vehicle.color.trim()) miss.push('cor')
  return registering(d) ? [...miss, ...customerMissing(d.customer)] : miss
}

/** Aviso embaixo do campo opcional que ficou pela metade ou errado (vazio = tudo certo). */
export const emailIssue = (raw: string) => (raw.trim() && !/^\S+@\S+\.\S+$/.test(raw.trim()) ? 'Complete ou deixe em branco' : '')
export const cpfIssue = (raw: string) =>
  !raw.trim() || cpfValid(raw) ? '' : digits(raw).length < 11 ? 'Complete ou deixe em branco' : 'CPF inválido. Confira os números'

/** Nome e WhatsApp são obrigatórios. E-mail e CPF podem ficar em branco, mas não errados. */
export function customerMissing(c: Pick<Draft['customer'], 'name' | 'whatsapp' | 'email' | 'cpf'>): string[] {
  const miss: string[] = []
  if (c.name.trim().length < 2) miss.push('nome')
  if (![10, 11, 12, 13].includes(digits(c.whatsapp).length)) miss.push('WhatsApp')
  if (emailIssue(c.email)) miss.push('corrigir o e-mail')
  if (cpfIssue(c.cpf)) miss.push('corrigir o CPF')
  return miss
}

export const vehicleTypeOf = (d: Draft) => d.card?.vehicle.vehicle_type_id ?? d.vehicle.vehicle_type_id

export function maskCpf(raw: string) {
  const d = digits(raw).slice(0, 11)
  return d
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2')
}

export function maskPhone(raw: string) {
  const d = digits(raw).slice(0, 11)
  if (d.length <= 2) return d
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`
}

/** Categorias em que o carro leva um serviço só (uma lavagem, um acabamento). */
const SINGLE_CHOICE = ['lavagem', 'acabamento']
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()

export const isSingleChoice = (category: string) => SINGLE_CHOICE.includes(norm(category))

type ServiceRef = { id: string; category: string; name?: string; is_fee?: boolean }

/** Valor digitado em "Outros", em centavos (0 enquanto não for um valor válido). */
export const otherCents = (o: OtherService | null) => {
  const cents = (o && parseMoney(o.price)) || 0
  return cents <= 9_999_999 ? cents : 0
}

/** O que falta preencher em "Outros" (vazio = pronto, ou não marcado). */
export function otherMissing(o: OtherService | null): string {
  if (!o) return ''
  const name = o.name.trim().length < 2
  const price = !otherCents(o)
  return name && price ? 'Escreva o serviço e o valor' : name ? 'Escreva o serviço' : price ? 'Coloque o valor' : ''
}

/** Serviços escolhidos como a API espera, com o "Outros" no fim. */
export const serviceItems = (ids: string[], other: OtherService | null): ItemIn[] => [
  ...ids.map((id) => ({ kind: 'service' as const, service_id: id, quantity: 1 })),
  ...(other ? [{ kind: 'service' as const, description: other.name.trim(), price_cents: otherCents(other), quantity: 1 }] : []),
]

/** O "Outros" que já está na OS, para alterar os serviços sem perdê-lo. */
export const otherOf = (items: Order['items']): OtherService | null => {
  const item = items.find((i) => i.kind === 'service' && !i.service_id)
  return item ? { name: item.description, price: centsToInput(item.unit_price_cents) } : null
}

/** Dá para seguir: um serviço de verdade (do catálogo ou "Outros") e o "Outros" sem nada faltando. */
export const servicesReady = (selected: string[], other: OtherService | null, services: ServiceRef[]) =>
  !otherMissing(other) && (!!other || hasRealService(selected, services))

/** A taxa (ex.: barro) só soma: a OS precisa de pelo menos um serviço de verdade. */
export const hasRealService = (selected: string[], services: ServiceRef[]) =>
  services.some((s) => !s.is_fee && selected.includes(s.id))

/**
 * Tira o que não é oferecido para o tipo do veículo (ex.: voltou e trocou carro por moto) e deixa
 * a taxa por último, para a lavagem aparecer primeiro no pátio.
 */
export const offeredFor = (
  selected: string[],
  services: { id: string; is_fee?: boolean; prices: Record<string, number> }[],
  typeId: string,
) => {
  const isFee = (id: string) => Number(!!services.find((s) => s.id === id)?.is_fee)
  return selected
    .filter((id) => services.find((s) => s.id === id)?.prices[typeId] != null)
    .sort((a, b) => isFee(a) - isFee(b))
}

/** Lavagem de motor fica na categoria Lavagem, mas é outra parte do carro: soma com a lavagem. */
const isExclusive = (s: ServiceRef) => !s.is_fee && isSingleChoice(s.category) && !norm(s.name ?? '').includes('motor')

/**
 * Marca ou desmarca um serviço. Em "Lavagem" e "Acabamento", escolher um troca o que estava
 * marcado na mesma categoria (menos a lavagem de motor, que soma); nas outras dá para somar vários.
 */
export function toggleService(selected: string[], id: string, services: ServiceRef[]): string[] {
  if (selected.includes(id)) return selected.filter((s) => s !== id)
  const service = services.find((s) => s.id === id)
  if (!service || !isExclusive(service)) return [...selected, id]
  const rivals = new Set(services.filter((s) => norm(s.category) === norm(service.category) && isExclusive(s)).map((s) => s.id))
  return [...selected.filter((s) => !rivals.has(s)), id]
}
