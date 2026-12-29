import clsx from 'clsx'
import { useLayoutEffect, useRef, useState } from 'react'
import type { Order } from '@/api/client'
import { PlateBadge } from '@/shared/ui/primitives'
import { fitName, NAME_SIZE } from './fitName'

const GAP = 16

/** Placa, modelo e cor. O nome do carro fica sempre inteiro em uma linha: a letra se ajusta à tela. */
export function VehicleHeader({ order: o }: { order: Pick<Order, 'plate' | 'vehicle_model' | 'vehicle_color'> }) {
  const row = useRef<HTMLDivElement>(null)
  const plate = useRef<HTMLDivElement>(null)
  const ruler = useRef<HTMLSpanElement>(null)
  const [fit, setFit] = useState({ size: NAME_SIZE, stacked: false })

  useLayoutEffect(() => {
    const measure = () => {
      if (!row.current || !plate.current || !ruler.current) return
      const next = fitName(ruler.current.offsetWidth, row.current.clientWidth, plate.current.offsetWidth + GAP)
      setFit((f) => (f.size === next.size && f.stacked === next.stacked ? f : next))
    }
    measure()
    // A letra do app pode chegar depois da tela: mede de novo.
    void document.fonts?.ready.then(measure)
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    if (row.current) watch.observe(row.current)
    return () => watch.disconnect()
  }, [o.plate, o.vehicle_model])

  return (
    <div className="py-4">
      <div ref={row} className={clsx('relative flex overflow-hidden p-0.5', fit.stacked ? 'flex-col items-start gap-3' : 'items-center gap-4')}>
        <span ref={ruler} aria-hidden="true" className="invisible absolute font-bold whitespace-nowrap" style={{ fontSize: NAME_SIZE }}>
          {o.vehicle_model}
        </span>
        <div ref={plate} className="flex shrink-0">
          <PlateBadge plate={o.plate} size="card" />
        </div>
        <div className="min-w-0">
          <p className="leading-snug font-bold whitespace-nowrap" style={{ fontSize: fit.size }}>
            {o.vehicle_model}
          </p>
          {o.vehicle_color && <p className="text-muted">{o.vehicle_color}</p>}
        </div>
      </div>
    </div>
  )
}
