/** Regras de placa espelhando o backend: antiga (ABC1234) e Mercosul (ABC1D23). */

const OLD = /^[A-Z]{3}[0-9]{4}$/
const MERCOSUL = /^[A-Z]{3}[0-9][A-Z][0-9]{2}$/

export const cleanPlate = (raw: string) => raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 7)

export const isValidPlate = (raw: string) => {
  const p = cleanPlate(raw)
  return OLD.test(p) || MERCOSUL.test(p)
}

/** Qual tipo de caractere a posição espera: as 3 primeiras são letras, a 4ª número,
 *  a 5ª número (antiga) ou letra (Mercosul), as duas últimas números. */
export function expectedAt(position: number): 'letter' | 'digit' | 'any' {
  if (position < 3) return 'letter'
  if (position === 4) return 'any'
  return 'digit'
}

export function formatPlate(raw: string): string {
  const p = cleanPlate(raw)
  return OLD.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : p
}

/** Forma Mercosul (mesma chave do backend): ABC1234 e ABC1C34 são o mesmo carro. */
export function plateKey(raw: string): string {
  const p = cleanPlate(raw)
  return OLD.test(p) ? p.slice(0, 4) + 'ABCDEFGHIJ'[Number(p[4])] + p.slice(5) : p
}
