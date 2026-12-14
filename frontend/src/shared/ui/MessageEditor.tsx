import { Plus } from 'lucide-react'
import { useRef } from 'react'

export type MessageField = { key: string; label: string }

const TOKEN = /\{([a-zà-ú\- ]+)\}/g

/** Igual ao servidor: troca {campo} pelo valor e tira a linha cujo campo está vazio. */
export function renderPreview(body: string, values: Record<string, string | undefined>): string {
  return body
    .split('\n')
    .filter((line) => [...line.matchAll(TOKEN)].every((m) => values[m[1]!]))
    .map((line) => line.replace(TOKEN, (_, k: string) => values[k] ?? ''))
    .join('\n')
    .trim()
}

/** Exemplo de cada campo, para a prévia mostrar como o cliente vai ler. */
export const SAMPLE_VALUES: Record<string, string> = {
  nome: 'Ana',
  modelo: 'Onix',
  placa: 'ABC1D23',
  valor: 'R$ 60,00',
  link: 'https://washflow.app/c/…',
  serviço: 'Polimento',
  observação: 'Risco leve na porta.',
  avaliação: 'https://g.page/…',
  instagram: '@seulavarapido',
  data: '20/12',
  hora: '09:00',
  serviços: 'Lavagem completa',
  motivo: 'Agenda cheia.',
  sugestão: 'sábado às 10:00',
  agendar: 'https://washflow.app/c/…',
  plano: 'Lavagem ilimitada',
  vencimento: '10/12',
  dias: '35',
  prêmio: 'Lavagem completa',
  lavagens: '4',
  planos: 'Lavagem ilimitada',
  devendo: 'R$ 89,90',
  restam: '2 lavagens',
  pacote: 'Combo 5 lavagens',
  saldo: '3 lavagens',
  validade: '30/01/2027',
  faltam: '2 lavagens',
  assinaturas: '• Lavagem ilimitada: R$ 129,90/mês',
  pacotes: '• Combo 5 lavagens (Médio): R$ 220,00',
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** {nome} → [Nome do cliente]: a equipe nunca vê chaves. */
export function toFriendly(body: string, fields: MessageField[]): string {
  return body.replace(TOKEN, (all, k: string) => {
    const f = fields.find((x) => x.key === k)
    return f ? `[${f.label}]` : all
  })
}

/** [Nome do cliente] → {nome}, para salvar no formato do servidor. */
export function fromFriendly(text: string, fields: MessageField[]): string {
  return fields.reduce((acc, f) => acc.replace(new RegExp(`\\[${escape(f.label)}\\]`, 'g'), `{${f.key}}`), text)
}

/**
 * Texto da mensagem sem precisar digitar chaves: a equipe toca no dado ("Nome do cliente")
 * e ele entra onde está o cursor. Embaixo, a prévia mostra como o cliente vai receber.
 */
export function MessageEditor({
  value,
  onChange,
  fields,
  shopName,
  rows = 5,
}: {
  value: string
  onChange: (v: string) => void
  fields: MessageField[]
  shopName?: string
  rows?: number
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const shown = toFriendly(value, fields)
  const insert = (f: MessageField) => {
    const el = ref.current
    const token = `[${f.label}]`
    const start = el?.selectionStart ?? shown.length
    const end = el?.selectionEnd ?? shown.length
    const before = shown.slice(0, start)
    const space = before && !/\s$/.test(before) ? ' ' : ''
    onChange(fromFriendly(`${before}${space}${token}${shown.slice(end)}`, fields))
    requestAnimationFrame(() => {
      if (!el) return
      const pos = start + space.length + token.length
      el.focus()
      el.setSelectionRange(pos, pos)
    })
  }
  return (
    <div className="flex flex-col gap-3">
      <textarea
        ref={ref}
        value={shown}
        onChange={(e) => onChange(fromFriendly(e.target.value, fields))}
        rows={rows}
        aria-label="Mensagem"
        className="w-full rounded-xl bg-white px-4 py-3 text-base ring-1 ring-line focus:ring-2 focus:ring-brand-500 focus:outline-none"
      />
      {fields.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-slate-700">Toque para colocar na mensagem</span>
          <div className="flex flex-wrap gap-1.5">
            {fields.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => insert(f)}
                className="flex h-10 items-center gap-1 rounded-full bg-brand-50 px-3 text-sm font-semibold text-brand-800 ring-1 ring-brand-200 active:bg-brand-100"
              >
                <Plus className="size-4" /> {f.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <MessagePreview body={value} shopName={shopName} />
    </div>
  )
}

/** Como o cliente recebe, com dados de exemplo (balão do WhatsApp). */
export function MessagePreview({ body, shopName }: { body: string; shopName?: string }) {
  const preview = renderPreview(body, { ...SAMPLE_VALUES, 'lava-rápido': shopName || 'Seu lava-rápido' })
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-slate-700">Como o cliente recebe</span>
      <p className="rounded-2xl rounded-tl-sm bg-[#e7fbe0] px-4 py-3 text-[15px] whitespace-pre-line text-slate-800 ring-1 ring-emerald-100">{preview || '…'}</p>
    </div>
  )
}
