import { describe, expect, it } from 'vitest'
import { orderStatusKind } from '@/features/orders/OrderDetail'
import { matchesOrderSearch, serviceOptions } from './OrdersPage'

describe('lista de ordens', () => {
  const os = { plate: 'UBZ7E33', customer_name: 'Fernando Zanoni', number: 3 }
  it('busca por placa, cliente ou número', () => {
    expect(matchesOrderSearch(os, 'ubz-7e')).toBe(true)
    expect(matchesOrderSearch(os, 'zanoni')).toBe(true)
    expect(matchesOrderSearch(os, '3')).toBe(true)
    expect(matchesOrderSearch(os, 'OS #3')).toBe(true)
    expect(matchesOrderSearch(os, 'abc')).toBe(false)
    expect(matchesOrderSearch(os, '')).toBe(true)
  })
  it('filtro de serviços junta o cadastro com o que já foi feito, sem repetir', () => {
    expect(serviceOptions([{ services: ['Lavagem', 'Tapete'] }], ['Polimento', 'Lavagem'])).toEqual(['Lavagem', 'Polimento', 'Tapete'])
  })
  it('cada situação tem uma cor só', () => {
    expect(orderStatusKind({ status: 'queued', payment_status: 'pending' })).toEqual(['waiting', 'Na fila'])
    expect(orderStatusKind({ status: 'in_progress', payment_status: 'pending' })).toEqual(['progress', 'Em andamento'])
    expect(orderStatusKind({ status: 'ready', payment_status: 'pending' })).toEqual(['ready', 'Pronta'])
    expect(orderStatusKind({ status: 'delivered', payment_status: 'receivable' })).toEqual(['receivable', 'Pagamento pendente'])
    expect(orderStatusKind({ status: 'delivered', payment_status: 'paid' })).toEqual(['done', 'Finalizada'])
    expect(orderStatusKind({ status: 'cancelled', payment_status: 'pending' })).toEqual(['cancelled', 'Cancelada'])
  })
})
