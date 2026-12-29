import { describe, expect, it } from 'vitest'
import { fromInputs, pickupLabel, pickupLeft, pickupSlots, showsPickup } from './pickup'

const at = (h: number, m = 0, day = 29) => new Date(2026, 11, day, h, m)
const times = (list: Date[]) => list.map((d) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`)

describe('horário de retirada', () => {
  it('oferece meia em meia hora no começo e depois de hora em hora', () => {
    expect(times(pickupSlots(at(9, 35)))).toEqual(['10:00', '10:30', '11:00', '11:30', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'])
  })

  it('não oferece um horário em cima da hora nem passa para amanhã', () => {
    expect(times(pickupSlots(at(9, 45)))[0]).toBe('10:30')
    expect(times(pickupSlots(at(22, 15)))).toEqual(['23:00', '23:30'])
    expect(pickupSlots(at(23, 50))).toEqual([])
  })

  it('mostra só a hora hoje e o dia quando é outro', () => {
    expect(pickupLabel(at(15, 30).toISOString(), at(9))).toBe('15:30')
    expect(pickupLabel(at(10, 0, 30).toISOString(), at(9))).toBe('amanhã 10:00')
    expect(pickupLabel(at(10, 0, 31).toISOString(), at(9))).toBe('31/12 10:00')
  })

  it('diz quanto falta e destaca a última meia hora', () => {
    expect(pickupLeft(at(11, 10).toISOString(), at(9))).toEqual({ text: 'em 2h10', soon: false })
    expect(pickupLeft(at(9, 30).toISOString(), at(9))).toEqual({ text: 'em 30 min', soon: true })
    expect(pickupLeft(at(8, 50).toISOString(), at(9))).toEqual({ text: 'passou 10 min', soon: true })
    expect(pickupLeft(at(10, 0, 31).toISOString(), at(9))).toEqual({ text: '', soon: false })
  })

  it('só vira horário com dia e hora preenchidos', () => {
    expect(fromInputs('2026-12-30', '')).toBeNull()
    expect(fromInputs('2026-12-29', '15:30')).toBe(at(15, 30).toISOString())
  })
})

describe('hora de retirada no cartão', () => {
  it('aparece só com hora marcada e com o carro ainda no pátio', () => {
    const pickup_at = '2026-12-29T18:00:00Z'
    expect(showsPickup({ pickup_at, status: 'queued' })).toBe(true)
    expect(showsPickup({ pickup_at, status: 'ready' })).toBe(true)
    expect(showsPickup({ pickup_at, status: 'delivered' })).toBe(false)
    expect(showsPickup({ pickup_at: null, status: 'queued' })).toBe(false)
  })
})
