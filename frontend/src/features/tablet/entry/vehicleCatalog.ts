/**
 * Marcas e modelos mais comuns no Brasil, para a busca da entrada ("Renault - Kwid").
 * Modelo fora da lista: o atendente digita e usa o texto como está.
 */
const MODELS: Record<string, string[]> = {
  Chevrolet: ['Onix', 'Onix Plus', 'Prisma', 'Cruze', 'Tracker', 'Spin', 'S10', 'Montana', 'Equinox', 'Trailblazer', 'Celta', 'Corsa', 'Classic', 'Cobalt', 'Agile', 'Astra', 'Vectra', 'Meriva', 'Zafira', 'Captiva', 'Blazer', 'Camaro'],
  Volkswagen: ['Gol', 'Polo', 'Virtus', 'T-Cross', 'Nivus', 'Taos', 'Tiguan', 'Saveiro', 'Amarok', 'Voyage', 'Fox', 'CrossFox', 'SpaceFox', 'Up!', 'Jetta', 'Golf', 'Fusca', 'Parati', 'Santana', 'Kombi'],
  Fiat: ['Mobi', 'Argo', 'Cronos', 'Pulse', 'Fastback', 'Strada', 'Toro', 'Uno', 'Palio', 'Siena', 'Grand Siena', 'Punto', 'Linea', 'Idea', 'Doblò', 'Fiorino', 'Weekend', 'Bravo', 'Freemont', 'Titano', '500'],
  Renault: ['Kwid', 'Sandero', 'Stepway', 'Logan', 'Duster', 'Oroch', 'Captur', 'Kardian', 'Clio', 'Symbol', 'Fluence', 'Mégane', 'Master'],
  Hyundai: ['HB20', 'HB20S', 'Creta', 'Tucson', 'ix35', 'Santa Fe', 'Azera', 'Elantra', 'i30', 'HR'],
  Toyota: ['Corolla', 'Corolla Cross', 'Yaris', 'Yaris Sedan', 'Etios', 'Hilux', 'SW4', 'RAV4', 'Camry', 'Prius'],
  Honda: ['Civic', 'City', 'Fit', 'HR-V', 'WR-V', 'CR-V', 'ZR-V', 'Accord'],
  Jeep: ['Renegade', 'Compass', 'Commander', 'Wrangler', 'Grand Cherokee', 'Cherokee'],
  Nissan: ['Kicks', 'Versa', 'March', 'Sentra', 'Frontier', 'Livina', 'Tiida'],
  Ford: ['Ka', 'Ka Sedan', 'Fiesta', 'Focus', 'EcoSport', 'Ranger', 'Territory', 'Bronco Sport', 'Maverick', 'Fusion', 'Edge', 'Mustang'],
  Peugeot: ['208', '2008', '3008', '5008', '207', '307', '308', '408', 'Partner', 'Expert'],
  Citroën: ['C3', 'C3 Aircross', 'C4 Cactus', 'C4 Lounge', 'Basalt', 'Aircross', 'Xsara Picasso', 'Jumpy'],
  Mitsubishi: ['L200 Triton', 'Pajero', 'Pajero Sport', 'ASX', 'Outlander', 'Eclipse Cross', 'Lancer'],
  Kia: ['Sportage', 'Cerato', 'Picanto', 'Sorento', 'Soul', 'Stonic', 'Niro'],
  BYD: ['Dolphin', 'Dolphin Mini', 'Seal', 'Song Plus', 'Song Pro', 'Yuan Plus', 'King', 'Shark'],
  'Caoa Chery': ['Tiggo 3X', 'Tiggo 5X', 'Tiggo 7', 'Tiggo 8', 'Arrizo 5', 'Arrizo 6', 'QQ'],
  GWM: ['Haval H6', 'Haval H2', 'Ora 03', 'Poer'],
  'Mercedes-Benz': ['Classe A', 'Classe C', 'Classe E', 'GLA', 'GLC', 'GLE', 'Sprinter'],
  BMW: ['Série 1', 'Série 3', 'Série 5', 'X1', 'X3', 'X5', 'X6'],
  Audi: ['A3', 'A4', 'A5', 'Q3', 'Q5', 'Q7', 'Q8'],
  Volvo: ['XC40', 'XC60', 'XC90', 'EX30', 'C40'],
  'Land Rover': ['Evoque', 'Discovery Sport', 'Discovery', 'Defender', 'Range Rover Sport', 'Velar'],
  Suzuki: ['Jimny', 'Vitara', 'S-Cross', 'Swift'],
  RAM: ['Rampage', '1500', '2500', '3500'],
  Porsche: ['Macan', 'Cayenne', '911', 'Panamera', 'Taycan'],
  Lexus: ['NX', 'RX', 'UX', 'ES'],
  JAC: ['T40', 'T50', 'E-JS1', 'iEV'],
  Iveco: ['Daily'],
  // Motos
  Honda_Motos: ['CG 160', 'Biz 125', 'Pop 110i', 'NXR 160 Bros', 'XRE 300', 'CB 300F Twister', 'PCX 160', 'Elite 125', 'CB 500', 'Africa Twin'],
  Yamaha: ['Factor 150', 'Fazer 250', 'Lander 250', 'Crosser 150', 'NMax 160', 'XMax 250', 'MT-03', 'MT-07', 'R3', 'Neo 125'],
  Suzuki_Motos: ['Burgman', 'V-Strom 650', 'GSX-S750'],
  Kawasaki: ['Ninja 400', 'Z400', 'Z900', 'Versys 650'],
  'BMW Motorrad': ['G 310 GS', 'F 850 GS', 'R 1250 GS', 'S 1000 RR'],
  Triumph: ['Tiger 900', 'Street Triple', 'Trident 660'],
  'Harley-Davidson': ['Iron 883', 'Fat Boy', 'Street Glide'],
}

const brandName = (key: string) => key.replace(/_Motos$/, '')

/** "Marca - Modelo", na ordem: marcas mais vendidas primeiro. */
export const VEHICLE_MODELS: string[] = Object.entries(MODELS).flatMap(([brand, models]) =>
  models.map((m) => `${brandName(brand)} - ${m}`),
)

export const VEHICLE_COLORS = [
  'Branco',
  'Prata',
  'Preto',
  'Cinza',
  'Grafite',
  'Vermelho',
  'Azul',
  'Azul-marinho',
  'Bege',
  'Marrom',
  'Verde',
  'Amarelo',
  'Laranja',
  'Dourado',
  'Vinho',
  'Rosa',
  'Roxo',
]

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * Busca por pedaços de palavra, em qualquer ordem e sem acento: "kwid", "ren kw" e
 * "hb 20" acham o carro certo. Quem começa com o texto digitado vem primeiro.
 */
export function searchOptions(options: string[], query: string, limit = 30): string[] {
  const q = fold(query)
  if (!q) return options.slice(0, limit)
  const parts = q.split(' ')
  const compact = q.replace(/ /g, '')
  const scored: { o: string; score: number }[] = []
  for (const o of options) {
    const f = fold(o)
    const words = f.split(' ')
    const flat = f.replace(/ /g, '')
    const all = parts.every((p) => words.some((w) => w.startsWith(p)) || f.includes(p))
    if (!all && !flat.includes(compact)) continue
    const model = fold(o.split(' - ').pop() ?? o)
    const score = model.startsWith(q) || model.replace(/ /g, '').startsWith(compact) ? 0 : f.startsWith(q) ? 1 : 2
    scored.push({ o, score })
  }
  return scored
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((s) => s.o)
}
