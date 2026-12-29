import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api/client'
import { ToastProvider } from '@/shared/ui/Toast'
import { useQuickActions } from './useQuickActions'
import { useWhatsApp } from './useWhatsApp'

const LINK = 'https://wa.me/5543999990000?text=oi'

function Ready({ link }: { link?: string }) {
  const quick = useQuickActions()
  return <button onClick={() => quick.markReady({ id: 'os1', number: 7, plate: 'ABC1D23', total_cents: 3000, version: 1 }, link)}>Pronto</button>
}

function setup(whatsapp_url: string, link?: string) {
  vi.spyOn(api, 'POST').mockResolvedValue({
    data: { order: { id: 'os1', version: 2 }, whatsapp_url, message: 'oi' },
    response: new Response(null, { status: 200 }),
  } as never)
  const open = vi.spyOn(window, 'open').mockReturnValue(null) // navegador bloqueou
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <Ready link={link} />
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
    expect(open).toHaveBeenCalledWith(LINK, '_blank')
  })

  it('mensagem já carregada: abre o WhatsApp no próprio toque, uma vez só', async () => {
    const open = setup(LINK, LINK)
    expect(open).toHaveBeenCalledTimes(1) // antes de o servidor responder
    await screen.findByText('OS 7 pronta.')
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('cliente sem dados, com a mensagem carregada: não abre nada', async () => {
    const open = setup('', '')
    await screen.findByText('OS 7 pronta.')
    expect(open).not.toHaveBeenCalled()
  })

  it('cliente sem telefone: não oferece o WhatsApp', async () => {
    const open = setup('')
    await screen.findByText('OS 7 pronta.')
    expect(screen.queryByRole('button', { name: /Avisar no WhatsApp/ })).toBeNull()
    expect(open).not.toHaveBeenCalled()
  })
})

function Resend() {
  const send = useWhatsApp()
  return <button onClick={() => send(LINK)}>Reenviar aviso</button>
}

describe('mensagem que abre depois de esperar o servidor', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })
  const click = (result: Window | null) => {
    const open = vi.spyOn(window, 'open').mockReturnValue(result)
    render(
      <ToastProvider>
        <Resend />
      </ToastProvider>,
    )
    fireEvent.click(screen.getByText('Reenviar aviso'))
    return open
  }

  it('bloqueada pelo navegador: aparece o botão para abrir no toque', () => {
    const open = click(null)
    fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp/ }))
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('abriu: não mostra aviso e corta o vínculo com a janela', () => {
    const win = { opener: window } as unknown as Window
    click(win)
    expect(win.opener).toBeNull()
    expect(screen.queryByRole('button', { name: /Abrir WhatsApp/ })).toBeNull()
  })
})
