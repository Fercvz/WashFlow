import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, KeyRound, LogOut, Plus, Store } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { api, unwrap, type S } from '@/api/client'
import { dateBR } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Card, EmptyState, Field, Logo, PageLoader } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'

const meKey = ['admin', 'me']

/** Área do administrador do WashFlow: login com código do autenticador e novos lava-rápidos. */
export function AdminPage() {
  const me = useQuery({ queryKey: meKey, queryFn: () => unwrap(api.GET('/api/admin/me')), retry: false })
  if (me.isLoading) return <PageLoader />
  return (
    <div className="min-h-full bg-surface">
      <header className="flex h-16 items-center justify-between border-b border-line bg-white px-5">
        <div className="flex items-center gap-3">
          <Logo />
          <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">Admin</span>
        </div>
        {me.data && <LogoutButton />}
      </header>
      <main className="mx-auto max-w-4xl px-4 py-8">{me.data ? <Shops /> : <AdminLogin />}</main>
    </div>
  )
}

function LogoutButton() {
  const qc = useQueryClient()
  const logout = useMutation({
    mutationFn: () => unwrap(api.POST('/api/admin/logout')),
    onSuccess: () => qc.resetQueries({ queryKey: ['admin'] }),
  })
  return (
    <Button variant="ghost" onClick={() => logout.mutate()} icon={<LogOut className="size-5" />}>
      Sair
    </Button>
  )
}

function AdminLogin() {
  const qc = useQueryClient()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const login = useMutation({
    mutationFn: () => unwrap(api.POST('/api/admin/login', { body: { email, password, code } })),
    onSuccess: (me) => qc.setQueryData(meKey, me),
    onError: (e) => {
      setCode('')
      toast.error(e.message)
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    login.mutate()
  }
  return (
    <Card className="mx-auto max-w-md p-6">
      <h1 className="flex items-center gap-2 text-2xl font-extrabold">
        <KeyRound className="size-6 text-brand-600" /> Entrar como administrador
      </h1>
      <form onSubmit={submit} className="mt-5 flex flex-col gap-4">
        <Field label="E-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label="Senha" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Field
          label="Código do aplicativo autenticador"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="000000"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />
        <Button type="submit" size="lg" block loading={login.isPending} disabled={!email || !password || code.length !== 6}>
          Entrar
        </Button>
      </form>
    </Card>
  )
}

type Created = S['ShopCreated']

function Shops() {
  const list = useQuery({ queryKey: ['admin', 'tenants'], queryFn: () => unwrap(api.GET('/api/admin/tenants')) })
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<Created | null>(null)
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-extrabold">Lava-rápidos</h1>
        {!creating && (
          <Button icon={<Plus className="size-5" />} onClick={() => (setCreating(true), setCreated(null))}>
            Novo lava-rápido
          </Button>
        )}
      </div>
      {created && <CreatedCard shop={created} />}
      {creating && (
        <NewShop
          onCancel={() => setCreating(false)}
          onCreated={(c) => {
            setCreated(c)
            setCreating(false)
          }}
        />
      )}
      {list.isLoading ? (
        <PageLoader />
      ) : (list.data ?? []).length === 0 ? (
        <Card>
          <EmptyState icon={<Store className="size-7" />} title="Nenhum lava-rápido ainda" />
        </Card>
      ) : (
        <Card className="divide-y divide-line">
          {(list.data ?? []).map((t) => (
            <div key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
              <div className="min-w-0 flex-1">
                <p className="font-bold">{t.name}</p>
                <p className="text-sm text-muted">
                  /c/{t.slug} · {t.owner_email ?? 'sem dono'}
                </p>
              </div>
              <span className="text-sm text-muted">desde {dateBR(t.created_at)}</span>
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}

function CreatedCard({ shop }: { shop: Created }) {
  const toast = useToast()
  const text = `Seu WashFlow está pronto!\nEntrar: ${shop.login_url}\nE-mail: ${shop.owner_email}\nSenha inicial: ${shop.owner_password}\nTroque a senha em Ajustes › Logins no primeiro acesso.\nPágina de agendamento: ${shop.booking_url}`
  const copy = async () => {
    await navigator.clipboard.writeText(text)
    toast.success('Copiado.')
  }
  return (
    <Card className="flex flex-col gap-3 p-5 ring-2 ring-emerald-200">
      <p className="text-lg font-bold">{shop.name} criado</p>
      <p className="text-sm text-muted">A senha inicial aparece só agora. Envie ao dono por um canal seguro.</p>
      <pre className="overflow-x-auto rounded-xl bg-slate-50 p-4 text-sm whitespace-pre-wrap">{text}</pre>
      <Button variant="secondary" onClick={copy} icon={<Copy className="size-5" />}>
        Copiar mensagem
      </Button>
    </Card>
  )
}

function NewShop({ onCancel, onCreated }: { onCancel: () => void; onCreated: (c: Created) => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [f, setF] = useState({ name: '', owner_name: '', owner_email: '', whatsapp: '', address: '', starter_catalog: true, starter_hours: true })
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/admin/tenants', {
          body: { ...f, whatsapp: f.whatsapp || null, address: f.address || null, timezone: 'America/Sao_Paulo' },
        }),
      ),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ['admin', 'tenants'] })
      onCreated(c)
    },
    onError: (e) => toast.error(e.message),
  })
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome do lava-rápido" value={f.name} onChange={(e) => set({ name: e.target.value })} />
        <Field label="WhatsApp do lava-rápido" inputMode="tel" value={f.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} />
        <Field label="Nome do dono" value={f.owner_name} onChange={(e) => set({ owner_name: e.target.value })} />
        <Field label="E-mail do dono (login)" type="email" value={f.owner_email} onChange={(e) => set({ owner_email: e.target.value })} />
        <Field label="Endereço" className="sm:col-span-2" value={f.address} onChange={(e) => set({ address: e.target.value })} />
      </div>
      <label className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3">
        <input type="checkbox" className="size-6 accent-brand-600" checked={f.starter_catalog} onChange={(e) => set({ starter_catalog: e.target.checked })} />
        <span className="font-medium">Começar com serviços e preços comuns (o dono ajusta depois)</span>
      </label>
      <label className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3">
        <input type="checkbox" className="size-6 accent-brand-600" checked={f.starter_hours} onChange={(e) => set({ starter_hours: e.target.checked })} />
        <span className="font-medium">Horário padrão: seg a sex 8h às 18h, sábado 8h às 13h (agendamento online desligado)</span>
      </label>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button className="flex-1" loading={create.isPending} onClick={() => create.mutate()} disabled={!f.name || !f.owner_name || !f.owner_email}>
          Criar lava-rápido
        </Button>
      </div>
    </Card>
  )
}
