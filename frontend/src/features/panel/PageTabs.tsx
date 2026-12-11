import { useSearchParams } from 'react-router-dom'
import { currentTab, type SubTab } from './nav'

/** Sub-opção da página guardada no endereço (?aba=), para o menu do celular abrir direto nela. */
export function usePageTab<T extends SubTab>(tabs: readonly T[]) {
  const [params, setParams] = useSearchParams()
  const tab = currentTab(tabs, params.get('aba'))
  const setTab = (key: T['key']) => {
    const next = tabs.find((t) => t.key === key)
    setParams(next && next !== tabs[0] ? { aba: next.slug } : {})
  }
  return [tab.key as T['key'], setTab, tab] as const
}

/**
 * Título da página. O nome da área já aparece no topo, ao lado do ☰; aqui fica só a
 * sub-opção aberta (ex.: "Serviços e preços"). As sub-opções são trocadas pelo menu.
 */
export function PageHeader<T extends SubTab>({ title, tabs, current }: { title: string; tabs?: readonly T[]; current?: T['key'] }) {
  const active = tabs?.find((t) => t.key === current)
  return <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">{active?.label ?? title}</h1>
}
