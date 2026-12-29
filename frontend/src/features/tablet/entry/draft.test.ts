import { describe, expect, it } from 'vitest'
import type { VehicleCard } from '@/api/client'
import { emptyDraft, plateStepMissing, registering, withCard, type Draft } from './draft'

const newCar = (): Draft => ({ ...emptyDraft(), plate: 'ABC1D23', vehicle: { vehicle_type_id: 't', model: 'Onix', color: 'Prata' } })
const card = (walk_in: boolean, open: number | null = null) =>
  ({ vehicle: { id: 'v', vehicle_type_id: 't' }, customer_name: 'X', walk_in, open_order_number: open }) as unknown as VehicleCard

describe('entrada sem os dados do cliente', () => {
  it('carro novo pede os dados, a não ser que seja lavagem única', () => {
    expect(plateStepMissing(newCar())).toEqual(['nome', 'WhatsApp', 'e-mail', 'CPF', 'aniversário'])
    expect(plateStepMissing({ ...newCar(), walkIn: true })).toEqual([])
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
