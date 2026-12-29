import { describe, expect, it } from 'vitest'
import { sidePoint, toSide } from './CarTopView'

describe('desenho do carro deitado', () => {
  const rect = { left: 10, top: 20, width: 294 } // metade do tamanho do desenho (588)

  it('o toque volta para o mesmo lugar em que o ponto aparece', () => {
    const mark = { x: 0.25, y: 0.8 }
    const { cx, cy } = toSide(mark)
    const p = sidePoint(rect, rect.left + (cx + 84) / 2, rect.top + cy / 2)
    expect(p.x).toBeCloseTo(mark.x)
    expect(p.y).toBeCloseTo(mark.y)
  })

  it('frente à esquerda; lado direito do carro em cima', () => {
    expect(toSide({ x: 1, y: 0 })).toEqual({ cx: 0, cy: 0 })
  })

  it('toque fora do carro fica na beirada', () => {
    expect(sidePoint(rect, rect.left, rect.top + 60)).toEqual({ x: 0.5, y: 0 })
  })
})
