import { describe, expect, it } from 'vitest'
import type { Order, VehicleCard } from '@/api/client'
import { emptyDraft, otherMissing, othersOf, plateStepMissing, registering, serviceItems, servicesReady, withCard, type Draft } from './draft'

const newCar = (): Draft => ({ ...emptyDraft(), plate: 'ABC1D23', vehicle: { vehicle_type_id: 't', model: 'Onix', color: 'Prata' } })
const card = (walk_in: boolean, open: number | null = null) =>
  ({ vehicle: { id: 'v', vehicle_type_id: 't' }, customer_name: 'X', walk_in, open_order_number: open }) as unknown as VehicleCard

describe('entrada sem os dados do cliente', () => {
  it('carro novo pede os dados, a não ser que seja lavagem única', () => {
    expect(plateStepMissing(newCar())).toEqual(['nome', 'WhatsApp'])
    expect(plateStepMissing({ ...newCar(), walkIn: true })).toEqual([])
  })
  it('e-mail, CPF e aniversário são opcionais, mas não podem estar errados', () => {
    const customer = { ...emptyDraft().customer, name: 'Ana', whatsapp: '(43) 99123-4501' }
    expect(plateStepMissing({ ...newCar(), customer })).toEqual([])
    expect(plateStepMissing({ ...newCar(), customer: { ...customer, email: 'ana@', cpf: '111' } })).toEqual(['corrigir o e-mail', 'corrigir o CPF'])
  })
  it('o carro continua obrigatório na lavagem única', () => {
    expect(plateStepMissing({ ...emptyDraft(), walkIn: true })).toEqual(['placa', 'tipo', 'modelo', 'cor'])
  })
  it('carro avulso que volta segue direto, e pode ser cadastrado', () => {
    const back = withCard(newCar(), card(true))
    expect(plateStepMissing(back)).toEqual([])
    expect(registering(back)).toBe(false)
    const now = { ...back, walkIn: false }
    expect(registering(now)).toBe(true)
    expect(plateStepMissing(now)).toContain('nome')
  })
  it('carro de cliente cadastrado não vira avulso nem pede dados', () => {
    const known = withCard({ ...newCar(), walkIn: true }, card(false))
    expect(known.walkIn).toBe(false)
    expect(registering(known)).toBe(false)
    expect(plateStepMissing(known)).toEqual([])
    expect(plateStepMissing(withCard(newCar(), card(true, 7)))).toEqual(['Este carro já está no pátio'])
  })
})

describe('serviço "Outros"', () => {
  const list = [
    { id: 'wash', category: 'Lavagem' },
    { id: 'mud', category: 'Taxa', is_fee: true },
  ]
  const tapete = { name: ' Lavar tapete ', price: '35,50' }
  it('só segue com o nome e o valor preenchidos', () => {
    expect(otherMissing({ name: '', price: '' })).toBe('Escreva o serviço e o valor')
    expect(otherMissing({ name: 'Tapete', price: '0' })).toBe('Coloque o valor')
    expect(otherMissing({ name: 'Tapete', price: '100000' })).toBe('Coloque o valor')
    expect(servicesReady(['wash'], [{ name: 'Tapete', price: '' }], list)).toBe(false)
  })
  it('abre a OS sozinho, com lavagem ou com taxa', () => {
    expect(servicesReady([], [tapete], list)).toBe(true)
    expect(servicesReady(['mud'], [tapete], list)).toBe(true)
    expect(servicesReady(['wash'], [], list)).toBe(true)
    expect(servicesReady([], [], list)).toBe(false)
  })
  it('vai para a API em centavos e volta igual ao alterar a OS', () => {
    expect(serviceItems(['wash'], [tapete])).toEqual([
      { kind: 'service', service_id: 'wash', quantity: 1 },
      { kind: 'service', description: 'Lavar tapete', price_cents: 3550, quantity: 1 },
    ])
    const saved = [{ kind: 'service', service_id: null, description: 'Lavar tapete', unit_price_cents: 3550 }] as unknown as Order['items']
    expect(othersOf([...saved, ...saved])).toEqual([1, 2].map(() => ({ name: 'Lavar tapete', price: '35,50' })))
  })
})
