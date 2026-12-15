import type { SVGProps } from 'react'

/** Carro com jatos de água caindo em cima: "em lavagem". Mesmo traço dos ícones do lucide. */
export function CarWashIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M8 2v3" />
      <path d="M12 1.5v3.5" />
      <path d="M16 2v3" />
      <path d="M19 20h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 13.6 16 13 16 13s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 15v4c0 .6.4 1 1 1h2" />
      <circle cx="7" cy="20" r="2" />
      <path d="M9 20h6" />
      <circle cx="17" cy="20" r="2" />
    </svg>
  )
}

/** Moto vista de lado (o lucide só tem bicicleta). Mesmo traço dos ícones do lucide. */
export function MotorcycleIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="5" cy="16" r="3" />
      <circle cx="19" cy="16" r="3" />
      <path d="M8 16h5l3-5" />
      <path d="M5 16l3-5h6" />
      <path d="M14 6h2.5l2.5 10" />
      <path d="M9 11V9h3" />
    </svg>
  )
}
