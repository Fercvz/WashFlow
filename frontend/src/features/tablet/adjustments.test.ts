import { describe, expect, it } from 'vitest'
import { audienceFilters } from '@/features/recurring/CampaignsTab'
import { pointIn } from '@/features/orders/CarDiagram'
import { shortName } from '@/lib/format'
import { hasRealService, offeredFor, toggleService } from './entry/draft'
import { searchOptions, VEHICLE_COLORS, VEHICLE_MODELS } from './entry/vehicleCatalog'

const services = [
  { id: 'simples', category: 'Lavagem' },
  { id: 'completa', category: 'Lavagem' },
  { id: 'cera', category: 'Acabamento' },
  { id: 'polimento', category: 'acabamento' },
  { id: 'motor', category: 'Outros' },
  { id: 'banco', category: 'Outros' },
]

describe('serviços na entrada', () => {
  it('lavagem e acabamento: um só de cada, o novo troca o anterior', () => {
    let s = toggleService([], 'simples', services)
    s = toggleService(s, 'completa', services)
    expect(s).toEqual(['completa'])
    s = toggleService(s, 'cera', services)
    s = toggleService(s, 'polimento', services)
    expect(s).toEqual(['completa', 'polimento'])
  })
  it('outras categorias somam, e tocar de novo desmarca', () => {
    let s = toggleService(['completa'], 'motor', services)
    s = toggleService(s, 'banco', services)
    expect(s).toEqual(['completa', 'motor', 'banco'])
    expect(toggleService(s, 'completa', services)).toEqual(['motor', 'banco'])
  })
  it('lavagem de motor na categoria Lavagem soma com a lavagem escolhida', () => {
    const list = [...services, { id: 'lav-motor', category: 'Lavagem', name: 'Lavagem de motor' }]
    let s = toggleService(['simples'], 'lav-motor', list)
    expect(s).toEqual(['simples', 'lav-motor'])
    s = toggleService(s, 'completa', list)
    expect(s).toEqual(['lav-motor', 'completa'])
  })
  it('a taxa soma com a lavagem, mas não vai sozinha', () => {
    const list = [...services, { id: 'barro', category: 'Lavagem', name: 'Taxa de barro', is_fee: true }]
    let s = toggleService([], 'barro', list)
    expect(hasRealService(s, list)).toBe(false)
    s = toggleService(s, 'simples', list)
    s = toggleService(s, 'completa', list)
    expect(s).toEqual(['barro', 'completa'])
    expect(hasRealService(s, list)).toBe(true)
  })
  it('trocar o tipo do veículo tira o que ele não oferece', () => {
    const list: { id: string; prices: Record<string, number> }[] = [
      { id: 'ducha', prices: { carro: 5000 } },
      { id: 'lavagem-moto', prices: { moto: 4000 } },
    ]
    expect(offeredFor(['ducha', 'lavagem-moto'], list, 'moto')).toEqual(['lavagem-moto'])
  })
  it('a taxa fica depois da lavagem, mesmo marcada antes', () => {
    const list = [
      { id: 'ducha', prices: { carro: 5000 } },
      { id: 'barro', is_fee: true, prices: { carro: 2000 } },
    ]
    expect(offeredFor(['barro', 'ducha'], list, 'carro')).toEqual(['ducha', 'barro'])
  })
})

describe('busca de marca, modelo e cor', () => {
  it('formato "Marca - Modelo" e acha por pedaço, sem acento e em qualquer ordem', () => {
    expect(VEHICLE_MODELS).toContain('Renault - Kwid')
    expect(searchOptions(VEHICLE_MODELS, 'kwid')[0]).toBe('Renault - Kwid')
    expect(searchOptions(VEHICLE_MODELS, 'ren kw')).toContain('Renault - Kwid')
    expect(searchOptions(VEHICLE_MODELS, 'hb 20')[0]).toBe('Hyundai - HB20')
    expect(searchOptions(VEHICLE_MODELS, 'citroen c3')).toContain('Citroën - C3')
    expect(searchOptions(VEHICLE_COLORS, 'pra')).toEqual(['Prata'])
    expect(searchOptions(VEHICLE_MODELS, 'zzzz')).toEqual([])
  })
  it('motos aparecem com o nome da marca, sem sufixo', () => {
    expect(VEHICLE_MODELS).toContain('Honda - CG 160')
    expect(VEHICLE_MODELS.some((m) => m.includes('_'))).toBe(false)
  })
})

describe('marcação de dano no desenho', () => {
  it('o ponto fica onde o dedo tocou, dentro da área do desenho', () => {
    expect(pointIn(120, 210, 240, 420)).toEqual({ x: 0.5, y: 0.5 })
    expect(pointIn(-10, 500, 240, 420)).toEqual({ x: 0, y: 1 })
  })
})

describe('card do pátio', () => {
  it('nome e sobrenome do cliente', () => {
    expect(shortName('Ana Paula de Souza')).toBe('Ana Souza')
    expect(shortName('Carla Mendes')).toBe('Carla Mendes')
    expect(shortName('  Fernando  ')).toBe('Fernando')
  })
})

describe('campanha por público', () => {
  const v = { days: '60', birthday: '7', washes: '5', spent: '300,00', from: '2026-11-01', to: '2026-11-30', missing: '2' }
  it('só o filtro do público escolhido vai para a busca', () => {
    expect(audienceFilters('all', v)).toEqual({
      min_washes: null,
      min_spent_cents: null,
      inactive_days: null,
      birthday_within_days: null,
      visited_from: null,
      visited_to: null,
      club: null,
      loyalty_missing_max: null,
      service_message: false,
    })
    expect(audienceFilters('inactive', v).inactive_days).toBe(60)
    expect(audienceFilters('spent', v)).toMatchObject({ min_spent_cents: 30000, inactive_days: null })
    expect(audienceFilters('visit', v)).toMatchObject({ visited_from: '2026-11-01', visited_to: '2026-11-30', min_washes: null })
  })
  it('públicos do clube: oferta só para quem aceita, cobrança e lembrete para todos', () => {
    expect(audienceFilters('none', v)).toMatchObject({ club: 'none', service_message: false })
    expect(audienceFilters('no_package', v)).toMatchObject({ club: 'no_package', service_message: false })
    expect(audienceFilters('debtor', v)).toMatchObject({ club: 'debtor', service_message: true })
    expect(audienceFilters('near', v)).toMatchObject({ club: null, loyalty_missing_max: 2, service_message: true })
  })
})
