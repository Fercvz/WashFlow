import { describe, expect, it } from 'vitest'
import { applyFilters, applySort, matches, nextSort, type FilterColumn } from './tableFilters'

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
