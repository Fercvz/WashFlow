import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api/client'
import { ToastProvider } from '@/shared/ui/Toast'
import { useQuickActions } from './useQuickActions'

const LINK = 'https://wa.me/5543999990000?text=oi'

function Ready() {
  const quick = useQuickActions()
  return <button onClick={() => quick.markReady({ id: 'os1', number: 7, plate: 'ABC1D23', total_cents: 3000, version: 1 })}>Pronto</button>
}

function setup(whatsapp_url: string) {
  vi.spyOn(api, 'POST').mockResolvedValue({
    data: { order: { id: 'os1', version: 2 }, whatsapp_url, message: 'oi' },
    response: new Response(null, { status: 200 }),
  } as never)
  const open = vi.spyOn(window, 'open').mockReturnValue(null) // navegador bloqueou
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <Ready />
      </ToastProvider>
    </QueryClientProvider>,
  )
  fireEvent.click(screen.getByText('Pronto'))
  return open
}

describe('aviso de carro pronto', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('com telefone, o aviso traz o botão que abre o WhatsApp no toque', async () => {
    const open = setup(LINK)
    const button = await screen.findByRole('button', { name: /Avisar no WhatsApp/ })
    expect(screen.getByRole('button', { name: /Desfazer/ })).toBeTruthy()
    open.mockClear()
    fireEvent.click(button)
    expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener')
  })

  it('cliente sem telefone: não oferece o WhatsApp', async () => {
    const open = setup('')
    await screen.findByText('OS 7 pronta.')
    expect(screen.queryByRole('button', { name: /Avisar no WhatsApp/ })).toBeNull()
    expect(open).not.toHaveBeenCalled()
  })
})
