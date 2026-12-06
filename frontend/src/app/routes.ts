import type { Me } from '@/api/client'

/** Para onde cada perfil vai depois do login. */
export const homeFor = (me: Me) => (me.role === 'tablet' ? '/patio' : '/painel')
