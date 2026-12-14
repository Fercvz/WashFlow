import clsx from 'clsx'
import { Gift, Package, Repeat } from 'lucide-react'
import { hasPackage, hasSubscription, inLoyalty, packagesOf, subsOf, type ClubRow } from './club'

/** Cor de cada parte do clube (as mesmas em todas as telas). */
export const CLUB_TONES = {
  subscription: 'bg-violet-100 text-violet-700',
  package: 'bg-cyan-100 text-cyan-800',
  loyalty: 'bg-rose-100 text-rose-700',
} as const

export const CLUB_ICONS = { subscription: Repeat, package: Package, loyalty: Gift } as const

export function ClubIcon({ kind, className }: { kind: keyof typeof CLUB_TONES; className?: string }) {
  const Icon = CLUB_ICONS[kind]
  return (
    <span className={clsx('grid size-7 shrink-0 place-items-center rounded-full', CLUB_TONES[kind], className)}>
      <Icon className="size-4" strokeWidth={2.5} />
    </span>
  )
}

/** Ícones de assinatura, pacote e fidelidade no cartão do cliente: bater o olho e saber. */
export function ClubIcons({ row }: { row: ClubRow }) {
  const subs = subsOf(row)
  const pkgs = packagesOf(row)
  const items: { kind: keyof typeof CLUB_TONES; title: string }[] = []
  if (hasSubscription(row)) items.push({ kind: 'subscription', title: `Assinatura: ${subs.map((s) => s.plan_name).join(', ')}` })
  if (hasPackage(row)) items.push({ kind: 'package', title: `Pacote: ${pkgs.map((p) => `${p.name} (restam ${p.balance})`).join(', ')}` })
  if (inLoyalty(row))
    items.push({
      kind: 'loyalty',
      title: row.club?.rewards_available ? 'Lavagem grátis liberada' : `Fidelidade: faltam ${row.club?.loyalty_missing ?? '?'}`,
    })
  if (!items.length) return null
  return (
    <span className="flex shrink-0 items-center gap-1">
      {items.map((i) => (
        <span key={i.kind} title={i.title} aria-label={i.title} role="img">
          <ClubIcon kind={i.kind} />
        </span>
      ))}
    </span>
  )
}
