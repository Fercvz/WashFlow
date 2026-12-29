import { describe, expect, it } from 'vitest'
import { fitName, NAME_SIZE } from './fitName'

describe('nome do carro em uma linha', () => {
  it('nome curto fica no tamanho normal, ao lado da placa', () => {
    expect(fitName(60, 326, 120)).toEqual({ size: NAME_SIZE, stacked: false })
  })
  it('nome médio diminui um pouco a letra', () => {
    const f = fitName(215, 326, 120)
    expect(f.stacked).toBe(false)
    expect(f.size).toBeLessThan(NAME_SIZE)
    expect((215 * f.size) / NAME_SIZE).toBeLessThanOrEqual(206)
  })
  it('nome comprido desce e usa a largura toda', () => {
    const f = fitName(400, 296, 120)
    expect(f.stacked).toBe(true)
    expect((400 * f.size) / NAME_SIZE).toBeLessThanOrEqual(296)
  })
})
