import { useCatalog } from '@/features/orders/api'
import { CheckList } from '@/shared/ui/CheckList'
import { ChoicePills, type Gender } from '@/shared/ui/ChoicePills'

export type AudienceValue = { gender: Gender; vehicle_type_ids: string[] }

const WHO = [
  { value: '' as Gender, label: 'Todos' },
  { value: 'F' as Gender, label: 'Mulheres' },
  { value: 'M' as Gender, label: 'Homens' },
]

/** Público de uma promoção ou campanha: sexo do cliente e tipos de veículo (vazio = todos). */
export function AudiencePicker({ value, onChange }: { value: AudienceValue; onChange: (v: AudienceValue) => void }) {
  const catalog = useCatalog()
  const types = (catalog.data?.vehicle_types ?? []).filter((t) => t.active)
  const ids = value.vehicle_type_ids
  return (
    <div className="flex flex-col gap-3">
      <ChoicePills row label="Para quem" options={WHO} value={value.gender} onChange={(gender) => onChange({ ...value, gender })} />
      <CheckList
        title={ids.length ? 'Tipos de veículo' : 'Tipos de veículo: todos'}
        defaultOpen={ids.length > 0}
        items={types.map((t) => ({ id: t.id, label: t.name }))}
        selected={ids}
        onToggle={(id) => onChange({ ...value, vehicle_type_ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] })}
      />
      {value.gender && <p className="text-sm text-muted">Vale só para quem tem o sexo marcado no cadastro.</p>}
    </div>
  )
}

/** Texto curto do público, para a lista. Vazio quando é para todos. */
export function audienceText(gender: string | null | undefined, typeIds: string[] | undefined, typeName: (id: string) => string | undefined) {
  const parts: string[] = []
  if (gender === 'F') parts.push('Mulheres')
  if (gender === 'M') parts.push('Homens')
  const names = (typeIds ?? []).map(typeName).filter(Boolean)
  if (names.length) parts.push(names.join(', '))
  return parts.join(' · ')
}
