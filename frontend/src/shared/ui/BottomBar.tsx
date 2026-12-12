import type { ReactNode } from 'react'

/**
 * Faixa fixa no rodapé com o botão principal da tela (ex.: "+ Novo serviço"), na largura toda:
 * fácil de alcançar com o polegar usando o celular com uma mão. A página precisa de espaço
 * embaixo (o painel já deixa).
 */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:px-5">
      <div className="mx-auto flex max-w-3xl gap-3 [&>*]:min-w-0 [&>*]:flex-1 [&>*]:px-3">{children}</div>
    </div>
  )
}
