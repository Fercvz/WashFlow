import { fireEvent, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { CheckList } from './CheckList'

const items = [
  { id: 'a', label: 'Lavagem simples' },
  { id: 'b', label: 'Lavagem completa' },
]

describe('lista de escolha', () => {
  it('marca sempre em bolinha, com várias escolhas ou só uma', () => {
    for (const single of [false, true]) {
      const { container, unmount } = render(<CheckList title="Serviços" items={items} selected={['b']} onToggle={() => {}} single={single} />)
      const marks = container.querySelectorAll('li button > span:first-child')
      expect(marks).toHaveLength(2)
      marks.forEach((m) => expect(m.className).toContain('rounded-full'))
      unmount()
    }
  })

  it('um toque marca o item e o título recolhe a lista', () => {
    const onToggle = vi.fn()
    render(<CheckList title="Serviços" items={items} selected={['b']} onToggle={onToggle} />)
    expect(screen.getByRole('checkbox', { name: 'Lavagem completa' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lavagem simples' }))
    expect(onToggle).toHaveBeenCalledWith('a')
    fireEvent.click(screen.getByRole('button', { name: /Serviços/ }))
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByText('Lavagem completa')).toBeInTheDocument() // resumo do que está marcado
  })
})

describe('caixas de marcar do app', () => {
  it('o estilo global deixa todas redondas', () => {
    const css = readFileSync(`${process.cwd()}/src/index.css`, 'utf8')
    expect(css).toMatch(/input\[type='checkbox'\]\s*{[^}]*border-radius:\s*9999px/)
    expect(css).toMatch(/input\[type='checkbox'\]:checked/)
  })
})
