import { useRef, useState, type PointerEvent } from 'react'
import type { OrderCard } from '@/api/client'

export type Lane = 'in_progress' | 'ready' | 'delivered'

export type DragState = { order: OrderCard; from: Lane; x: number; y: number; over: Lane | null }

/** Para onde dá para arrastar um carro, e o que acontece. Retirado não volta pelo arraste. */
export function dropAction(from: Lane, to: Lane | null): 'ready' | 'pay' | 'back' | 'not_ready' | null {
  if (!to || to === from) return null
  if (from === 'in_progress' && to === 'ready') return 'ready'
  if (from === 'ready' && to === 'delivered') return 'pay'
  if (from === 'ready' && to === 'in_progress') return 'back'
  if (from === 'in_progress' && to === 'delivered') return 'not_ready'
  return null
}

/**
 * Arrastar com o dedo (ou o mouse) pela alça do cartão. Usa eventos de ponteiro em vez do
 * arrastar do navegador, que não funciona com toque na maioria dos tablets.
 */
export function useCardDrag(onDrop: (order: OrderCard, from: Lane, to: Lane | null) => void) {
  const lanes = useRef<Partial<Record<Lane, HTMLElement | null>>>({})
  const [drag, setDrag] = useState<DragState | null>(null)

  const laneAt = (x: number, y: number): Lane | null => {
    for (const [lane, el] of Object.entries(lanes.current) as [Lane, HTMLElement | null][]) {
      const r = el?.getBoundingClientRect()
      if (r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return lane
    }
    return null
  }

  const start = (order: OrderCard, from: Lane) => (e: PointerEvent<HTMLElement>) => {
    e.preventDefault()
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    setDrag({ order, from, x: e.clientX, y: e.clientY, over: from })
    const move = (ev: globalThis.PointerEvent) =>
      setDrag((d) => (d ? { ...d, x: ev.clientX, y: ev.clientY, over: laneAt(ev.clientX, ev.clientY) } : d))
    const end = (ev: globalThis.PointerEvent) => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', end)
      target.removeEventListener('pointercancel', cancel)
      setDrag(null)
      onDrop(order, from, laneAt(ev.clientX, ev.clientY))
    }
    const cancel = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', end)
      target.removeEventListener('pointercancel', cancel)
      setDrag(null)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', end)
    target.addEventListener('pointercancel', cancel)
  }

  const laneRef = (lane: Lane) => (el: HTMLElement | null) => {
    lanes.current[lane] = el
  }

  return { drag, start, laneRef }
}
