import { describe, expect, it } from 'vitest'
import { applyFilters, applySort, datePreset, filterLabel, matches, nextSort, type FilterColumn } from './tableFilters'

type Row = { name: string; plate: string; total: number; at: string | null; status: string }
const rows: Row[] = [
  { name: 'José Álvares', plate: 'ABC-1D23', total: 70, at: '2026-12-01T15:00:00Z', status: 'paid' },
  { name: 'Ana Souza', plate: 'QWE-4R56', total: 130, at: '2026-12-05T15:00:00Z', status: 'receivable' },
  { name: 'Bruno Lima', plate: 'RST-4D56', total: 0, at: null, status: 'paid' },
]
const cols: FilterColumn<Row>[] = [
  { key: 'name', value: (r) => r.name, filter: { kind: 'text' } },
  { key: 'plate', value: (r) => r.plate, filter: { kind: 'text' } },
  { key: 'total', value: (r) => r.total, filter: { kind: 'numberRange' } },
  { key: 'at', value: (r) => r.at, filter: { kind: 'dateRange' } },
  { key: 'status', value: (r) => r.status, filter: { kind: 'select', options: [] } },
  { key: 'remote', value: (r) => r.at, filter: { kind: 'dateRange' }, remote: true },
]

describe('filtros das tabelas', () => {
  it('texto ignora acento, maiúscula e traço da placa', () => {
    expect(applyFilters(rows, cols, { name: 'jose alv' }).map((r) => r.name)).toEqual(['José Álvares'])
    expect(applyFilters(rows, cols, { plate: 'abc1d' }).map((r) => r.name)).toEqual(['José Álvares'])
  })
  it('intervalo de datas inclui os dois dias e tira quem não tem data', () => {
    expect(applyFilters(rows, cols, { at: { from: '2026-12-01', to: '2026-12-05' } })).toHaveLength(2)
    expect(applyFilters(rows, cols, { at: { from: '2026-12-02' } }).map((r) => r.name)).toEqual(['Ana Souza'])
    expect(applyFilters(rows, cols, { at: { to: '2026-12-01' } }).map((r) => r.name)).toEqual(['José Álvares'])
  })
  it('intervalo de valores aceita vírgula e só um dos lados', () => {
    expect(applyFilters(rows, cols, { total: { from: '70,00' } }).map((r) => r.name)).toEqual(['José Álvares', 'Ana Souza'])
    expect(applyFilters(rows, cols, { total: { to: '69,99' } }).map((r) => r.name)).toEqual(['Bruno Lima'])
  })
  it('lista de opções e vários filtros juntos', () => {
    expect(applyFilters(rows, cols, { status: 'paid', total: { from: '1' } }).map((r) => r.name)).toEqual(['José Álvares'])
  })
  it('filtro vazio não tira ninguém; filtro do servidor não é refeito aqui', () => {
    expect(applyFilters(rows, cols, { name: '  ', at: {} })).toHaveLength(3)
    expect(applyFilters(rows, cols, { remote: { from: '2030-01-01' } })).toHaveLength(3)
    expect(matches({ kind: 'text' }, null, 'x')).toBe(false)
  })
})

describe('filtro de várias opções', () => {
  const orders = [{ s: ['Lavagem + cera'] }, { s: ['Lavagem'] }, { s: ['Polimento', 'Lavagem'] }]
  const col: FilterColumn<(typeof orders)[number]>[] = [
    { key: 's', value: (r) => r.s.join(' + '), list: (r) => r.s, filter: { kind: 'multi', options: [], all: 'Todos' } },
  ]
  it('mostra quem tem qualquer um dos escolhidos, pelo nome exato', () => {
    expect(applyFilters(orders, col, { s: ['Lavagem'] })).toEqual([orders[1], orders[2]])
    expect(applyFilters(orders, col, { s: ['Lavagem + cera', 'Polimento'] })).toEqual([orders[0], orders[2]])
  })
  it('sem escolha não filtra; a faixa resume quando são muitos', () => {
    expect(applyFilters(orders, col, { s: [] })).toHaveLength(3)
    expect(filterLabel('Serviços', col[0]!.filter!, [])).toBeNull()
    expect(filterLabel('Serviços', col[0]!.filter!, ['A'])).toBe('Serviços: A')
    expect(filterLabel('Serviços', col[0]!.filter!, ['A', 'B', 'C'])).toBe('Serviços: 3 escolhidos')
  })
})

describe('ordenação das tabelas', () => {
  it('clique no título: crescente, decrescente e volta ao normal', () => {
    expect(nextSort(null, 'total')).toEqual({ key: 'total', dir: 'asc' })
    expect(nextSort({ key: 'total', dir: 'asc' }, 'total')).toEqual({ key: 'total', dir: 'desc' })
    expect(nextSort({ key: 'total', dir: 'desc' }, 'total')).toBeNull()
    expect(nextSort({ key: 'total', dir: 'desc' }, 'name')).toEqual({ key: 'name', dir: 'asc' })
  })
  it('ordena números e nomes; vazios ficam no fim', () => {
    expect(applySort(rows, cols, { key: 'total', dir: 'desc' }).map((r) => r.total)).toEqual([130, 70, 0])
    expect(applySort(rows, cols, { key: 'name', dir: 'asc' }).map((r) => r.name)).toEqual(['Ana Souza', 'Bruno Lima', 'José Álvares'])
    expect(applySort(rows, cols, { key: 'at', dir: 'desc' }).map((r) => r.name)).toEqual(['Ana Souza', 'José Álvares', 'Bruno Lima'])
  })
})

describe('filterLabel e datePreset', () => {
  it('escreve o filtro de um jeito curto', () => {
    expect(filterLabel('Cliente', { kind: 'text' }, ' ana ')).toBe('Cliente: ana')
    expect(filterLabel('Situação', { kind: 'select', options: [{ value: 'queued', label: 'Na fila' }] }, 'queued')).toBe('Situação: Na fila')
    expect(filterLabel('Entrada', { kind: 'dateRange' }, { from: '2026-12-01', to: '2026-12-15' })).toBe('Entrada: de 01/12 a 15/12')
    expect(filterLabel('Entrada', { kind: 'dateRange' }, { from: '2026-12-15', to: '2026-12-15' })).toBe('Entrada: 15/12')
    expect(filterLabel('Valor', { kind: 'numberRange' }, { to: '50' })).toBe('Valor: até 50')
    expect(filterLabel('Cliente', { kind: 'text' }, '')).toBeNull()
  })
  it('monta hoje e os últimos dias', () => {
    const now = new Date(2026, 11, 15, 10)
    expect(datePreset(1, now)).toEqual({ from: '2026-12-15', to: '2026-12-15' })
    expect(datePreset(7, now)).toEqual({ from: '2026-12-09', to: '2026-12-15' })
  })
})
