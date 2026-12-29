import { pointIn, type DamageMark } from './CarDiagram'

/**
 * Carro visto de cima, deitado: frente à esquerda. É o mesmo desenho do CarDiagram girado, então
 * os pontos guardados (x da esquerda para a direita, y da frente para a traseira) valem nos dois.
 */
const LONG = 420
const WIDE = 240
/** Folga dos lados para "Frente" e "Traseira". */
const SIDE = 84
const VW = LONG + SIDE * 2

/** Ponto guardado → posição neste desenho. */
export const toSide = (m: { x: number; y: number }) => ({ cx: m.y * LONG, cy: (1 - m.x) * WIDE })

/** Toque neste desenho → ponto guardado (0 a 1). */
export function sidePoint(rect: { left: number; top: number; width: number }, clientX: number, clientY: number) {
  const scale = rect.width / VW
  return pointIn(WIDE * scale - (clientY - rect.top), clientX - rect.left - SIDE * scale, WIDE * scale, LONG * scale)
}

export function CarTopView({
  marks,
  onTap,
  onMarkTap,
}: {
  marks: DamageMark[]
  onTap?: (x: number, y: number) => void
  /** Toque num ponto já marcado (na entrada, tira o ponto). */
  onMarkTap?: (index: number) => void
}) {
  return (
    <svg
      viewBox={`${-SIDE} 0 ${VW} ${WIDE}`}
      onClick={(e) => {
        if (!onTap) return
        const { x, y } = sidePoint(e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY)
        onTap(x, y)
      }}
      className={onTap ? 'block w-full cursor-crosshair touch-manipulation select-none' : 'block w-full select-none'}
      role="img"
      aria-label="Desenho do carro visto de cima"
    >
      <defs>
        <linearGradient id="car-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a9b6c9" />
          <stop offset="0.16" stopColor="#e3e9f2" />
          <stop offset="0.5" stopColor="#f3f6fa" />
          <stop offset="0.84" stopColor="#dbe3ee" />
          <stop offset="1" stopColor="#9fadc2" />
        </linearGradient>
        <linearGradient id="car-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b5478" />
          <stop offset="1" stopColor="#14233d" />
        </linearGradient>
      </defs>
      <g fontSize="22" fontWeight="600" fill="#64748b" textAnchor="middle">
        <text x="-36" y="127">Frente</text>
        <text x="456" y="127">Traseira</text>
      </g>
      {/* Sombra e retrovisores */}
      <rect x="22" y="38" width="384" height="180" rx="54" fill="#0f172a" opacity="0.08" />
      <path d="M136 38 Q138 16 160 14 Q166 16 162 26 L154 40 Z M136 202 Q138 224 160 226 Q166 224 162 214 L154 200 Z" fill="#8594ab" stroke="#5b6b84" strokeWidth="2" />
      {/* Carroceria */}
      <path
        d="M70 34 Q110 29 210 29 Q320 29 366 35 Q398 42 402 76 Q406 120 402 164 Q398 198 366 205 Q320 211 210 211 Q110 211 70 206 Q34 198 26 166 Q14 120 26 74 Q34 42 70 34 Z"
        fill="url(#car-body)"
        stroke="#7586a0"
        strokeWidth="2.5"
      />
      {/* Capô */}
      <path d="M40 70 Q80 52 124 56 M40 170 Q80 188 124 184" fill="none" stroke="#9aa8bd" strokeWidth="2" strokeLinecap="round" />
      <path d="M27 88 Q20 120 27 152" fill="none" stroke="#5b6b84" strokeWidth="4" strokeLinecap="round" />
      {/* Faróis e lanternas */}
      <path d="M36 76 Q42 46 74 40 Q66 62 36 76 Z M36 164 Q42 194 74 200 Q66 178 36 164 Z" fill="#e6f6fd" stroke="#7f92ab" strokeWidth="1.5" />
      <path d="M376 44 Q394 52 398 82 L388 78 Q384 60 372 52 Z M376 196 Q394 188 398 158 L388 162 Q384 180 372 188 Z" fill="#dc4a50" stroke="#b4373d" strokeWidth="1.5" />
      {/* Vidros */}
      <path d="M126 50 L186 66 Q178 120 186 174 L126 190 Q114 120 126 50 Z" fill="url(#car-glass)" />
      <path d="M320 66 L358 52 Q370 120 358 188 L320 174 Q326 120 320 66 Z" fill="url(#car-glass)" />
      <path d="M140 42 Q240 34 346 44 L318 57 Q250 53 188 58 Z M140 198 Q240 206 346 196 L318 183 Q250 187 188 182 Z" fill="#33496b" />
      <path d="M226 38 V56 M284 39 V56 M226 184 V202 M284 184 V201" stroke="#dbe3ee" strokeWidth="5" />
      <path d="M136 70 Q128 104 131 132" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="3" strokeLinecap="round" />
      {/* Teto */}
      <rect x="206" y="78" width="96" height="84" rx="14" fill="#e6ebf3" stroke="#b6c2d3" strokeWidth="2" />
      {marks.map((m, i) => {
        const { cx, cy } = toSide(m)
        return (
          <g
            key={m.id ?? i}
            onClick={
              onMarkTap &&
              ((e) => {
                e.stopPropagation()
                onMarkTap(i)
              })
            }
          >
            <circle cx={cx} cy={cy} r="25" fill="#dc2626" fillOpacity="0.2" />
            <circle cx={cx} cy={cy} r="17" fill="#dc2626" stroke="white" strokeWidth="3" />
            <text x={cx} y={cy + 7} textAnchor="middle" fontSize="20" fontWeight="700" fill="white">
              {i + 1}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
