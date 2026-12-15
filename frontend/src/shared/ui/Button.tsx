import clsx from 'clsx'
import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'ready' | 'warning'
type Size = 'md' | 'lg' | 'xl'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white shadow-[0_6px_16px_-6px_rgb(27_89_237/0.6)] hover:bg-brand-700 active:bg-brand-800',
  secondary: 'bg-white text-ink ring-1 ring-line hover:bg-slate-50 active:bg-slate-100',
  ghost: 'text-brand-700 hover:bg-brand-50 active:bg-brand-100',
  danger: 'bg-white text-red-600 ring-1 ring-red-200 hover:bg-red-50 active:bg-red-100',
  success: 'bg-done text-white shadow-[0_6px_16px_-6px_rgb(22_163_74/0.6)] hover:brightness-110 active:brightness-95',
  /** Botão "Pronto": a cor do status pronto. */
  ready: 'bg-ready text-white shadow-[0_6px_16px_-6px_rgb(13_148_136/0.6)] hover:brightness-110 active:brightness-95',
  warning: 'bg-receivable text-white hover:brightness-110 active:brightness-95',
}

const SIZES: Record<Size, string> = {
  md: 'h-11 px-4 text-[15px] rounded-xl gap-2',
  lg: 'h-14 px-6 text-lg rounded-2xl gap-2.5',
  xl: 'h-[72px] px-8 text-xl rounded-2xl gap-3',
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
  icon?: ReactNode
  loading?: boolean
  block?: boolean
}

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  loading,
  block,
  className,
  children,
  disabled,
  ...rest
}: Props) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center font-semibold whitespace-nowrap transition-all duration-150 select-none',
        'active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
        VARIANTS[variant],
        SIZES[size],
        block && 'w-full',
        className,
      )}
    >
      {loading ? <Loader2 className="size-5 animate-spin" /> : icon}
      {children}
    </button>
  )
}
