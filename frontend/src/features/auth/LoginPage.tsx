import { Droplets, LogIn } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { Button } from '@/shared/ui/Button'
import { Field, Logo } from '@/shared/ui/primitives'
import { homeFor } from '@/app/routes'
import { useLogin, useMe } from './useMe'

export function LoginPage() {
  const { data: me } = useMe()
  const login = useLogin()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  if (me) return <Navigate to={homeFor(me)} replace />

  const submit = (e: FormEvent) => {
    e.preventDefault()
    login.mutate({ email, password })
  }

  return (
    <div className="grid min-h-full lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-aqua-500 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Logo light />
        <div className="relative z-10 max-w-md">
          <h1 className="text-4xl leading-tight font-extrabold">Do pátio ao caixa, sem papel e sem confusão.</h1>
          <p className="mt-4 text-lg text-white/85">
            Entrada com fotos, aviso de carro pronto no WhatsApp e o faturamento do dia na palma da mão.
          </p>
        </div>
        <p className="relative z-10 text-sm text-white/70">WashFlow · gestão simples para lava-rápidos</p>
        <Droplets className="absolute -right-16 -bottom-16 size-[420px] text-white/10" strokeWidth={1} />
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm animate-pop">
          <div className="mb-10 lg:hidden">
            <Logo />
          </div>
          <h2 className="text-3xl font-extrabold tracking-tight">Entrar</h2>
          <p className="mt-2 text-muted">Use o login do lava-rápido ou o seu login pessoal.</p>
          <div className="mt-8 flex flex-col gap-4">
            <Field label="E-mail" type="email" autoComplete="username" required big value={email} onChange={(e) => setEmail(e.target.value)} />
            <Field
              label="Senha"
              type="password"
              autoComplete="current-password"
              required
              big
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {login.error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{login.error.message}</p>}
            <Button type="submit" size="lg" block loading={login.isPending} icon={<LogIn className="size-5" />}>
              Entrar
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
