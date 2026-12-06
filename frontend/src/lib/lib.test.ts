import { describe, expect, it } from 'vitest'
import { cpfValid, maskCpf, maskPhone, plateStepMissing, emptyDraft } from '@/features/tablet/entry/draft'
import { money, parseMoney, timeAgo } from './format'
import { expectedAt, formatPlate, isValidPlate, plateKey } from './plate'

describe('placa', () => {
  it('aceita formato antigo e Mercosul', () => {
    expect(isValidPlate('abc-1234')).toBe(true)
    expect(isValidPlate('BRA2E19')).toBe(true)
    expect(isValidPlate('AB12345')).toBe(false)
  })
  it('placa antiga e convertida têm a mesma chave', () => {
    expect(plateKey('ABC1234')).toBe('ABC1C34')
    expect(plateKey('ABC1C34')).toBe('ABC1C34')
    expect(formatPlate('abc1234')).toBe('ABC-1234')
  })
  it('teclado destaca letras ou números conforme a posição', () => {
    expect(expectedAt(0)).toBe('letter')
    expect(expectedAt(3)).toBe('digit')
    expect(expectedAt(4)).toBe('any')
    expect(expectedAt(6)).toBe('digit')
  })
})

describe('dinheiro', () => {
  it('formata e lê valores em reais', () => {
    expect(money(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56')
    expect(parseMoney('70')).toBe(7000)
    expect(parseMoney('1.234,5')).toBe(123450)
    expect(parseMoney('')).toBeNull()
  })
  it('mostra tempo decorrido em português', () => {
    const now = Date.parse('2026-12-06T12:00:00Z')
    expect(timeAgo('2026-12-06T11:15:00Z', now)).toBe('há 45 min')
    expect(timeAgo('2026-12-06T09:30:00Z', now)).toBe('há 2h30')
  })
})

describe('cadastro na entrada', () => {
  it('valida CPF e aplica máscaras', () => {
    expect(cpfValid('529.982.247-25')).toBe(true)
    expect(cpfValid('111.111.111-11')).toBe(false)
    expect(maskCpf('52998224725')).toBe('529.982.247-25')
    expect(maskPhone('43991234501')).toBe('(43) 99123-4501')
  })
  it('lista o que falta para seguir', () => {
    const d = { ...emptyDraft(), plate: 'ABC1234' }
    expect(plateStepMissing(d)).toEqual(['tipo', 'modelo', 'cor', 'nome', 'WhatsApp', 'e-mail', 'CPF', 'aniversário'])
  })
})
