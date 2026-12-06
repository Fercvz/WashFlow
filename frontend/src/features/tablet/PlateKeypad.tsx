import clsx from 'clsx'
import { Delete } from 'lucide-react'
import { expectedAt } from '@/lib/plate'

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']
const DIGITS = '1234567890'

/** Teclado de placa com teclas grandes. Destaca letras ou números conforme a posição. */
export function PlateKeypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const want = value.length >= 7 ? 'none' : expectedAt(value.length)
  const press = (ch: string) => value.length < 7 && onChange(value + ch)
  const key = (ch: string, kind: 'letter' | 'digit') => {
    const dim = want !== 'any' && want !== kind
    return (
      <button
        key={ch}
        onClick={() => press(ch)}
        disabled={want === 'none'}
        className={clsx(
          'h-14 min-w-0 flex-1 rounded-xl text-xl font-bold transition active:scale-95 active:bg-brand-100',
          dim ? 'bg-slate-100 text-slate-400' : 'bg-white text-ink shadow-sm ring-1 ring-line',
          'disabled:opacity-40',
        )}
      >
        {ch}
      </button>
    )
  }
  return (
    <div className="flex flex-col gap-2 select-none">
      <div className="flex gap-2">{DIGITS.split('').map((d) => key(d, 'digit'))}</div>
      {ROWS.map((row, i) => (
        <div key={row} className="flex gap-2" style={{ paddingInline: `${i * 4}%` }}>
          {row.split('').map((l) => key(l, 'letter'))}
          {i === 2 && (
            <button
              onClick={() => onChange(value.slice(0, -1))}
              className="flex h-14 flex-[1.6] items-center justify-center rounded-xl bg-slate-200 text-slate-700 active:scale-95"
              aria-label="Apagar"
            >
              <Delete className="size-6" />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
