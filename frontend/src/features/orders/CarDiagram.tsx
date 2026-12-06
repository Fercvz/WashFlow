import type { MouseEvent } from 'react'

export type DamageMark = { x: number; y: number; description: string; id?: string }

/** Desenho do carro visto de cima. Um toque marca o ponto do dano (coordenadas de 0 a 1). */
export function CarDiagram({
  marks,
  onTap,
  onMarkTap,
}: {
  marks: DamageMark[]
  onTap?: (x: number, y: number) => void
  onMarkTap?: (index: number) => void
}) {
  const handle = (e: MouseEvent<SVGSVGElement>) => {
    if (!onTap) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - rect.left) / rect.width
    const y = (e.clientY - rect.top) / rect.height
    onTap(Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)))
  }
  return (
    <svg
      viewBox="0 0 240 420"
      onClick={handle}
      className="h-full max-h-[420px] w-full cursor-crosshair touch-manipulation select-none"
      role="img"
      aria-label="Desenho do carro visto de cima"
    >
      <defs>
        <linearGradient id="body" x1="0" x2="1">
          <stop offset="0" stopColor="#e2e8f0" />
          <stop offset="0.5" stopColor="#f8fafc" />
          <stop offset="1" stopColor="#e2e8f0" />
        </linearGradient>
      </defs>
      <text x="120" y="14" textAnchor="middle" fontSize="11" fill="#94a3b8" fontWeight="600">FRENTE</text>
      <rect x="22" y="72" width="22" height="58" rx="8" fill="#334155" />
      <rect x="196" y="72" width="22" height="58" rx="8" fill="#334155" />
      <rect x="22" y="290" width="22" height="58" rx="8" fill="#334155" />
      <rect x="196" y="290" width="22" height="58" rx="8" fill="#334155" />
      <path
        d="M70 24 Q120 14 170 24 Q204 34 206 80 L210 330 Q210 392 170 400 Q120 408 70 400 Q30 392 30 330 L34 80 Q36 34 70 24 Z"
        fill="url(#body)"
        stroke="#64748b"
        strokeWidth="2.5"
      />
      <path d="M64 118 Q120 98 176 118 L168 168 Q120 158 72 168 Z" fill="#bfdbfe" stroke="#64748b" strokeWidth="2" />
      <rect x="74" y="176" width="92" height="104" rx="14" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="1.5" />
      <path d="M72 290 Q120 282 168 290 L174 330 Q120 342 66 330 Z" fill="#bfdbfe" stroke="#64748b" strokeWidth="2" />
      <line x1="40" y1="200" x2="40" y2="250" stroke="#94a3b8" strokeWidth="2" />
      <line x1="200" y1="200" x2="200" y2="250" stroke="#94a3b8" strokeWidth="2" />
      <text x="120" y="414" textAnchor="middle" fontSize="11" fill="#94a3b8" fontWeight="600">TRASEIRA</text>
      {marks.map((m, i) => (
        <g
          key={m.id ?? i}
          onClick={(e) => {
            e.stopPropagation()
            onMarkTap?.(i)
          }}
          className="cursor-pointer"
        >
          <circle cx={m.x * 240} cy={m.y * 420} r="15" fill="#dc2626" fillOpacity="0.18" />
          <circle cx={m.x * 240} cy={m.y * 420} r="10" fill="#dc2626" stroke="white" strokeWidth="2" />
          <text x={m.x * 240} y={m.y * 420 + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="white">
            {i + 1}
          </text>
        </g>
      ))}
    </svg>
  )
}
