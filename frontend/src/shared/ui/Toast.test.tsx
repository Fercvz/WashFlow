import { act, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ToastProvider, useToast } from './Toast'

let api: ReturnType<typeof useToast>
function Grab() {
  api = useToast()
  return null
}

describe('avisos', () => {
  it('aviso novo da mesma OS substitui o "Desfazer" antigo', () => {
    render(
      <ToastProvider>
        <Grab />
      </ToastProvider>,
    )
    act(() => api.success('OS 1 pronta.', () => {}, undefined, 'order:1'))
    act(() => api.success('OS 2 pronta.', () => {}, undefined, 'order:2'))
    act(() => api.success('OS 1 paga no Pix.', () => {}, undefined, 'order:1'))
    expect(screen.queryByText('OS 1 pronta.')).toBeNull()
    expect(screen.getByText('OS 2 pronta.')).toBeTruthy()
    expect(screen.getByText('OS 1 paga no Pix.')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Desfazer/ })).toHaveLength(2)
  })
})
