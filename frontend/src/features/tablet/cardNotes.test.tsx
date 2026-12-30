import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Order } from '@/api/client'
import { TimesCard } from '@/features/orders/TimesCard'
import { CarRow } from './TabletHome'

afterEach(cleanup)

const order = {
  id: 'os1', version: 1, number: 7, plate: 'ABC1D23', vehicle_model: 'Fiat - Uno', vehicle_color: 'Prata', customer_name: 'José',
  customer_whatsapp: '', status: 'queued', payment_status: 'pending', total_cents: 3000, services: ['Lavagem'], lines: [],
  notes: null, created_at: '2026-12-29T13:00:00Z', pickup_at: null, started_at: null, ready_at: null, delivered_at: null, cancelled_at: null,
} as unknown as Order

const row = (notes: string | null) =>
  render(<CarRow order={{ ...order, notes }} now={new Date()} busy={false} onOpen={vi.fn()} onStart={vi.fn()} onReady={vi.fn()} onPay={vi.fn()} />)

it('mostra a observação da entrada no card do pátio', () => {
  row('Atenção ao banco traseiro')
  expect(screen.getByText('Atenção ao banco traseiro')).toBeTruthy()
  expect(screen.getByLabelText('Observação')).toBeTruthy()
})

it('sem observação, o card não ganha espaço vazio', () => {
  row(null)
  row('  ')
  expect(screen.queryByLabelText('Observação')).toBeNull()
})

it('os tempos da OS têm só Na fila, Lavando e Pronto', () => {
  render(<TimesCard order={order} />)
  expect(screen.getAllByRole('listitem')).toHaveLength(3)
  expect(screen.queryByText('Entrada')).toBeNull()
  for (const label of [/^Na fila/, /^Lavando/, /^Pronto/]) expect(screen.getByText(label)).toBeTruthy()
})
