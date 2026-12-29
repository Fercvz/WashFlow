import { describe, expect, it } from 'vitest'
import { fromFriendly, renderPreview, toFriendly } from '@/shared/ui/MessageEditor'
import { applyClub, clearChip, EMPTY_FILTER, filterChips, loyaltySaved, matchesFilter, weekdaysText, type ClubRow } from './club'

const row = (name: string, extra: Partial<ClubRow> = {}, club: Partial<NonNullable<ClubRow['club']>> = {}): ClubRow => ({
  id: name,
  name,
  whatsapp: '43999990000',
  vehicles: [],
  created_at: '2026-01-01T12:00:00Z',
  accepts_marketing: true,
  stats: { washes: 1, total_spent_cents: 1000, last_visit: '2026-12-10T12:00:00Z', receivable_cents: 0, overdue_cents: 0 },
  club: { subscriptions: [], packages: [], package_uses: 0, stamps: 0, rewards_available: 0, overdue_cents: 0, loyalty_missing: 5, ...club },
  ...extra,
})

const sub = { subscription_id: 's', plan_id: 'ouro', plan_name: 'Ouro', state: 'ok', used_in_cycle: 1, washes_per_cycle: 4, uses: 9, price_cents: 9990 }
const pkg = { package_id: 'k', package_plan_id: 'combo', name: 'Combo', quantity: 5, balance: 2, expires_on: null, expired: false }

const ana = row('Ana', {}, { subscriptions: [sub], stamps: 4, loyalty_missing: 1 })
const bia = row('Bia', { stats: { washes: 3, total_spent_cents: 9000, last_visit: '2026-09-01T12:00:00Z', receivable_cents: 3000, overdue_cents: 0 } }, { packages: [pkg] })
const caio = row('Caio')
const today = new Date('2026-12-14T12:00:00Z')

describe('filtros do clube', () => {
  it('assinatura, pacote, nenhum dos dois e fidelidade', () => {
    const f = (p: Partial<typeof EMPTY_FILTER>) => applyClub([ana, bia, caio], { ...EMPTY_FILTER, ...p }, { kind: 'all' }, today).map((r) => r.name)
    expect(f({ club: 'subscriber' })).toEqual(['Ana'])
    expect(f({ club: 'package' })).toEqual(['Bia'])
    expect(f({ club: 'none' })).toEqual(['Caio'])
    expect(f({ club: 'no_subscription' })).toEqual(['Bia', 'Caio'])
    expect(f({ subscriptionPlanId: 'ouro' })).toEqual(['Ana'])
    expect(f({ loyaltyMissingMax: 1 })).toEqual(['Ana'])
    expect(f({ debt: 'yes' })).toEqual(['Bia'])
    expect(f({ awayDays: 60 })).toEqual(['Bia'])
  })
  it('ordena por quem mais deve e por quem mais usou dentro da assinatura', () => {
    expect(applyClub([ana, bia, caio], { ...EMPTY_FILTER, sort: 'debt' }, { kind: 'all' }, today)[0]!.name).toBe('Bia')
    expect(applyClub([ana, bia], { ...EMPTY_FILTER, sort: 'most_used' }, { kind: 'subscription', id: 'ouro' }, today).map((r) => r.name)).toEqual(['Ana'])
  })
  it('a faixa mostra o que está aplicado e cada filtro sai sozinho', () => {
    const f = { ...EMPTY_FILTER, club: 'none' as const, debt: 'yes' as const }
    const names = { plan: () => 'Ouro', pkg: () => 'Combo' }
    expect(filterChips(f, names).map((c) => c.label)).toEqual(['Sem assinatura e sem pacote', 'Devendo'])
    expect(filterChips(clearChip(f, 'debt'), names)).toHaveLength(1)
    expect(matchesFilter(caio, EMPTY_FILTER, today)).toBe(true)
  })
})

describe('mensagem sem chaves', () => {
  const fields = [
    { key: 'nome', label: 'Nome do cliente' },
    { key: 'faltam', label: 'Lavagens que faltam' },
  ]
  it('a equipe vê o nome do campo e o servidor recebe a chave', () => {
    const body = 'Olá, {nome}! Faltam {faltam}.'
    expect(toFriendly(body, fields)).toBe('Olá, [Nome do cliente]! Faltam [Lavagens que faltam].')
    expect(fromFriendly(toFriendly(body, fields), fields)).toBe(body)
  })
  it('a prévia tira a linha sem valor', () => {
    expect(renderPreview('Oi, {nome}!\nRestam {restam}.', { nome: 'Ana' })).toBe('Oi, Ana!')
  })
})

describe('weekdaysText', () => {
  it('resume os dias da promoção', () => {
    expect(weekdaysText([0, 1, 2, 3, 4])).toBe('Seg a sex')
    expect(weekdaysText([5])).toBe('Sábado')
    expect(weekdaysText([3, 1])).toBe('Ter e qui')
    expect(weekdaysText([0, 2, 4])).toBe('Seg, qua e sex')
    expect(weekdaysText([0, 1, 2, 3, 4, 5, 6])).toBe('Todos os dias')
    expect(weekdaysText([5, 6])).toBe('Sáb e dom')
  })
})

describe('aviso ao salvar a fidelidade', () => {
  it('conta as lavagens que entraram nas cartelas', () => {
    expect(loyaltySaved()).toBe('Fidelidade salva.')
    expect(loyaltySaved(1)).toContain('1 lavagem já paga entrou')
    expect(loyaltySaved(7)).toContain('7 lavagens já pagas entraram')
  })
})
