import { describe, expect, it } from 'vitest'
import { vehicleGroup } from './BookingPage'

describe('vehicleGroup', () => {
  it('junta os tipos do lava-rápido em Moto, Carro, Caminhonete e Outro', () => {
    expect(vehicleGroup('Moto')).toBe('moto')
    expect(vehicleGroup('Pequeno (hatch)')).toBe('carro')
    expect(vehicleGroup('Médio (sedã)')).toBe('carro')
    expect(vehicleGroup('Grande (SUV/caminhonete)')).toBe('caminhonete')
    expect(vehicleGroup('Extra (van)')).toBe('outro')
    expect(vehicleGroup('Carro')).toBe('carro')
    expect(vehicleGroup('Caminhonete')).toBe('caminhonete')
    expect(vehicleGroup('Moto até 300cc')).toBe('moto')
    expect(vehicleGroup('Moto bigtrail')).toBe('moto')
    expect(vehicleGroup('Bicicleta')).toBe('bicicleta')
    expect(vehicleGroup('Barco')).toBe('outro')
  })
})
