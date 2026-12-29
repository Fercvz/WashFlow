import { centsToInput, parseMoney } from '@/lib/format'
import type { Presence, Wage, WageIn } from './api'

export type WageForm = {
  presence: Presence | null
  amount: string
  extra: string
  /** O valor extra soma na diária (gorjeta, bônus) ou desconta (vale). */
  extraKind: 'add' | 'subtract'
  note: string
  paid: 'yes' | 'no' | ''
}

export const wageForm = (w: Wage | null): WageForm => ({
  presence: w?.presence ?? null,
  amount: w?.amount_cents ? centsToInput(w.amount_cents) : '',
  extra: w?.extra_cents ? centsToInput(Math.abs(w.extra_cents)) : '',
  extraKind: w && w.extra_cents < 0 ? 'subtract' : 'add',
  note: w?.extra_note ?? '',
  // Sem valor não há o que pagar: a escolha fica em branco até ter um.
  paid: w && w.total_cents > 0 ? (w.paid ? 'yes' : 'no') : '',
})

export function wageTotal(f: WageForm): number {
  const extra = parseMoney(f.extra) ?? 0
  return (parseMoney(f.amount) ?? 0) + (f.extraKind === 'subtract' ? -extra : extra)
}

/** O que falta preencher, em palavras; vazio = pode salvar. */
export function wageMissing(f: WageForm): string | null {
  if (!f.presence) return 'Escolha se veio trabalhar.'
  if (wageTotal(f) < 0) return 'O desconto não pode ser maior que a diária.'
  if (wageTotal(f) > 0 && !f.paid) return 'Escolha se já pagou.'
  return null
}

export function wageBody(f: WageForm): WageIn {
  const extra = parseMoney(f.extra) ?? 0
  return {
    presence: f.presence ?? 'full',
    amount_cents: parseMoney(f.amount) ?? 0,
    extra_cents: extra && f.extraKind === 'subtract' ? -extra : extra,
    extra_note: extra ? f.note.trim() || null : null,
    paid: wageTotal(f) > 0 && f.paid === 'yes',
  }
}

/** Um lançamento salvo de volta para o formato de envio (para o "Desfazer"). */
export const wageAsBody = (w: Wage): WageIn => ({
  presence: w.presence,
  amount_cents: w.amount_cents,
  extra_cents: w.extra_cents,
  extra_note: w.extra_note,
  paid: w.paid,
})

/** Dia vizinho no formato aaaa-mm-dd. */
export function shiftDay(iso: string, days: number): string {
  const d = new Date(iso + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** "3 dias · 1 meio dia · 1 falta" */
export function daysText(p: { full_days: number; half_days: number; absences: number }): string {
  const part = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : null)
  return [
    part(p.full_days, 'dia inteiro', 'dias inteiros'),
    part(p.half_days, 'meio dia', 'meios dias'),
    part(p.absences, 'falta', 'faltas'),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Lançamentos agrupados por dia, na ordem em que vieram (do mais novo para o mais antigo). */
export function byDay(wages: Wage[]): { day: string; total: number; wages: Wage[] }[] {
  const groups: { day: string; total: number; wages: Wage[] }[] = []
  for (const w of wages) {
    const last = groups.at(-1)
    if (last?.day === w.work_date) {
      last.wages.push(w)
      last.total += w.total_cents
    } else groups.push({ day: w.work_date, total: w.total_cents, wages: [w] })
  }
  return groups
}
