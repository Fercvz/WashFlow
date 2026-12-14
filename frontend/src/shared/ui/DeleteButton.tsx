import { Trash2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button } from './Button'

/**
 * Excluir com dois toques, sem janela de "Tem certeza?": o primeiro toque pede o segundo
 * (por alguns segundos), o segundo exclui.
 */
export function DeleteButton({
  label = 'Excluir',
  armedLabel = 'Toque de novo para excluir',
  onConfirm,
  loading,
  size = 'lg',
  icon,
  block,
}: {
  label?: string
  armedLabel?: string
  onConfirm: () => void
  loading?: boolean
  size?: 'md' | 'lg'
  icon?: ReactNode
  block?: boolean
}) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <Button
      size={size}
      block={block}
      variant="danger"
      className={armed ? '!bg-red-600 !text-white' : undefined}
      loading={loading}
      icon={icon ?? <Trash2 className="size-5" />}
      onClick={() => (armed ? onConfirm() : setArmed(true))}
    >
      {armed ? armedLabel : label}
    </Button>
  )
}
