import clsx from 'clsx'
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
 * Título da página com as sub-opções. No computador, botões lado a lado; no celular elas ficam
 * no menu (☰) e aqui aparece só o nome da sub-opção aberta.
 */
export function PageHeader<T extends SubTab>({
  title,
  tabs,
  current,
  onChange,
}: {
  title: string
  tabs?: readonly T[]
  current?: T['key']
  onChange?: (key: T['key']) => void
}) {
  const active = tabs?.find((t) => t.key === current)
  return (
    <>
      <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">{title}</h1>
      {tabs && tabs.length > 1 && (
        <>
          {active && <p className="mt-0.5 text-lg font-semibold text-brand-700 lg:hidden">{active.label}</p>}
          <div className="mt-5 hidden flex-wrap gap-2 lg:flex">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => onChange?.(t.key)}
                className={clsx(
                  'h-10 shrink-0 rounded-xl px-4 text-sm font-semibold',
                  t.key === current ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-line',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}
