import { describe, expect, it } from 'vitest'
import { fileNameFrom } from '@/features/orders/OrderDetail'
import { activeSection, currentTab, navFor, SETTINGS_TABS, tabHref } from '@/features/panel/nav'
import { matchesSearch } from './search'
import { searchOptions, VEHICLE_MODELS } from './entry/vehicleCatalog'

const car = { plate: 'ABC-1234', vehicle_model: 'Toyota - Corolla', vehicle_color: 'Prata', customer_name: 'José Antônio' }

describe('busca do pátio', () => {
  it('acha por placa com ou sem traço, carro, cor e cliente sem acento', () => {
    expect(matchesSearch(car, 'abc1')).toBe(true)
    expect(matchesSearch(car, 'ABC-12')).toBe(true)
    expect(matchesSearch(car, 'corolla')).toBe(true)
    expect(matchesSearch(car, 'antonio prata')).toBe(true)
    expect(matchesSearch(car, '')).toBe(true)
    expect(matchesSearch(car, 'onix')).toBe(false)
  })
})

describe('lista de modelos', () => {
  it('ficou maior e sem repetição', () => {
    expect(VEHICLE_MODELS.length).toBeGreaterThan(600)
    expect(new Set(VEHICLE_MODELS).size).toBe(VEHICLE_MODELS.length)
    expect(searchOptions(VEHICLE_MODELS, 'tera')[0]).toBe('Volkswagen - Tera')
  })
})

describe('menu do painel no celular', () => {
  it('atendente não vê Indicadores nem as abas só do dono', () => {
    const nav = navFor(false)
    expect(nav.some((n) => n.label === 'Indicadores')).toBe(false)
    expect(nav.find((n) => n.label === 'Clube')?.tabs?.some((t) => t.label === 'Campanhas')).toBe(false)
    expect(navFor(true).find((n) => n.label === 'Clube')?.tabs?.at(-1)?.label).toBe('Campanhas')
    expect(nav.find((n) => n.label === 'Ajustes')?.tabs?.map((t) => t.label)).toEqual(['Funcionários'])
  })
  it('a primeira sub-opção abre sem ?aba e as outras com', () => {
    const club = navFor(true).find((n) => n.label === 'Clube')!
    expect(tabHref(club, club.tabs![0]!)).toBe('/painel/clube')
    expect(tabHref(club, club.tabs![1]!)).toBe('/painel/clube?aba=pacotes')
  })
  it('acha a área aberta e a sub-opção pelo endereço', () => {
    const nav = navFor(true)
    expect(activeSection(nav, '/painel')?.label).toBe('Hoje')
    expect(activeSection(nav, '/painel/clientes/123')?.label).toBe('Clientes')
    expect(activeSection(nav, '/painel/os/abc')?.label).toBe('Ordens')
    expect(activeSection(nav, '/painel/clube/assinatura/abc')?.label).toBe('Clube')
    expect(currentTab(SETTINGS_TABS, 'logins').label).toBe('Logins')
    expect(currentTab(SETTINGS_TABS, 'nao-existe').label).toBe('Serviços e preços')
  })
})

describe('nome do PDF', () => {
  it('usa o nome que o servidor mandou', () => {
    expect(fileNameFrom('inline; filename="UBZ7E33 10-12-2026.pdf"', 'x.pdf')).toBe('UBZ7E33 10-12-2026.pdf')
    expect(fileNameFrom(null, 'OS 4.pdf')).toBe('OS 4.pdf')
  })
})
