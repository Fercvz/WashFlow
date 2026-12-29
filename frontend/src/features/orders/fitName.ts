/** Tamanho normal do nome do carro na OS, em px. */
export const NAME_SIZE = 18
/** Menor letra ao lado da placa; abaixo disso o nome desce e ocupa a largura toda. */
const MIN_BESIDE = 14

/**
 * Letra para o nome caber inteiro em uma linha. `natural`: largura do nome no tamanho normal;
 * `row`: largura do bloco; `taken`: o que a placa ocupa.
 */
export function fitName(natural: number, row: number, taken: number): { size: number; stacked: boolean } {
  // 6 px de folga: bordas da placa e arredondamento da medida.
  const sizeIn = (room: number) => (natural > 0 ? Math.min(NAME_SIZE, Math.floor((NAME_SIZE * (room - 6) * 2) / natural) / 2) : NAME_SIZE)
  const beside = sizeIn(row - taken)
  return beside >= MIN_BESIDE ? { size: beside, stacked: false } : { size: sizeIn(row), stacked: true }
}
