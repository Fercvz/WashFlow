/**
 * Marcas e modelos mais comuns no Brasil, para a busca da entrada ("Renault - Kwid").
 * Modelo fora da lista: o atendente digita e usa o texto como está.
 */
const MODELS: Record<string, string[]> = {
  Chevrolet: [
    'Onix', 'Onix Plus', 'Prisma', 'Cruze', 'Cruze Sport6', 'Tracker', 'Spin', 'S10', 'Montana', 'Equinox', 'Trailblazer',
    'Celta', 'Corsa', 'Corsa Sedan', 'Corsa Wagon', 'Classic', 'Cobalt', 'Agile', 'Astra', 'Astra Sedan', 'Vectra', 'Vectra GT',
    'Meriva', 'Zafira', 'Captiva', 'Blazer', 'Camaro', 'Sonic', 'Malibu', 'Omega', 'Kadett', 'Ipanema', 'Monza', 'Chevette',
    'Opala', 'Caravan', 'Montana Sport', 'S10 Cabine Dupla', 'Silverado', 'D20', 'Bolt', 'Spark EUV', 'Blazer EV', 'Equinox EV',
  ],
  Volkswagen: [
    'Gol', 'Polo', 'Polo Track', 'Virtus', 'T-Cross', 'Nivus', 'Taos', 'Tera', 'Tiguan', 'Tiguan Allspace', 'Saveiro', 'Amarok',
    'Voyage', 'Fox', 'CrossFox', 'SpaceFox', 'SpaceCross', 'Up!', 'Jetta', 'Jetta GLI', 'Golf', 'Golf GTI', 'Golf Variant',
    'Fusca', 'Parati', 'Santana', 'Quantum', 'Kombi', 'Bora', 'Passat', 'Passat Variant', 'Polo Sedan', 'Gol G4', 'Gol Bola',
    'Logus', 'Pointer', 'Apollo', 'Brasília', 'Variant', 'Touareg', 'ID.4', 'ID.Buzz', 'Crafter', 'Delivery',
  ],
  Fiat: [
    'Mobi', 'Argo', 'Cronos', 'Pulse', 'Fastback', 'Strada', 'Toro', 'Uno', 'Uno Mille', 'Palio', 'Palio Weekend', 'Siena',
    'Grand Siena', 'Punto', 'Linea', 'Idea', 'Doblò', 'Fiorino', 'Weekend', 'Bravo', 'Freemont', 'Titano', '500', '500e',
    'Stilo', 'Marea', 'Brava', 'Tempra', 'Tipo', 'Premio', 'Elba', '147', 'Strada Adventure', 'Toro Ultra', 'Ducato', 'Scudo',
  ],
  Renault: [
    'Kwid', 'Sandero', 'Stepway', 'Logan', 'Duster', 'Oroch', 'Captur', 'Kardian', 'Boreal', 'Clio', 'Clio Sedan', 'Symbol',
    'Fluence', 'Mégane', 'Mégane Grand Tour', 'Scénic', 'Grand Scénic', 'Kangoo', 'Master', 'Koleos', 'Twingo', 'Zoe',
    'Kwid E-Tech', 'Mégane E-Tech',
  ],
  Hyundai: [
    'HB20', 'HB20S', 'HB20X', 'Creta', 'Tucson', 'ix35', 'Santa Fe', 'Azera', 'Elantra', 'Sonata', 'i30', 'i30 CW', 'Veloster',
    'Vera Cruz', 'HR', 'Kona', 'Ioniq 5', 'Palisade', 'Accent', 'Tiburon',
  ],
  Toyota: [
    'Corolla', 'Corolla Cross', 'Corolla Fielder', 'Yaris', 'Yaris Sedan', 'Yaris Cross', 'Etios', 'Etios Sedan', 'Hilux',
    'Hilux SW4', 'SW4', 'RAV4', 'Camry', 'Prius', 'Bandeirante', 'Land Cruiser', 'Land Cruiser Prado', 'GR Corolla', 'GR86',
    'bZ4X',
  ],
  Honda: ['Civic', 'Civic Si', 'Civic Type R', 'City', 'City Hatchback', 'Fit', 'HR-V', 'WR-V', 'CR-V', 'ZR-V', 'Accord', 'Odyssey'],
  Jeep: ['Renegade', 'Compass', 'Commander', 'Wrangler', 'Grand Cherokee', 'Cherokee', 'Gladiator', 'Avenger'],
  Nissan: ['Kicks', 'Versa', 'March', 'Sentra', 'Frontier', 'Livina', 'Grand Livina', 'Tiida', 'X-Trail', 'Pathfinder', 'Leaf', 'Murano'],
  Ford: [
    'Ka', 'Ka Sedan', 'Ka+', 'Fiesta', 'Fiesta Sedan', 'Focus', 'Focus Sedan', 'EcoSport', 'Ranger', 'Territory', 'Bronco Sport',
    'Bronco', 'Maverick', 'Fusion', 'Edge', 'Mustang', 'Mustang Mach-E', 'Escort', 'Verona', 'Del Rey', 'Corcel', 'Belina',
    'Pampa', 'Courier', 'F-150', 'F-250', 'F-1000', 'Transit', 'Explorer',
  ],
  Peugeot: ['208', '2008', '3008', '5008', '206', '207', '207 SW', '207 Sedan', '307', '308', '408', 'Hoggar', 'Partner', 'Expert', 'Boxer', 'e-208', 'e-2008'],
  Citroën: ['C3', 'C3 Aircross', 'C3 Picasso', 'C4 Cactus', 'C4 Lounge', 'C4 Pallas', 'C4 Picasso', 'C4 Hatch', 'Basalt', 'Aircross', 'Xsara', 'Xsara Picasso', 'C5', 'DS3', 'DS4', 'DS5', 'Jumpy', 'Jumper', 'Berlingo'],
  Mitsubishi: ['L200 Triton', 'L200 Triton Sport', 'Pajero', 'Pajero Sport', 'Pajero TR4', 'Pajero Full', 'ASX', 'Outlander', 'Outlander Sport', 'Eclipse Cross', 'Lancer', 'Lancer Evolution'],
  Kia: ['Sportage', 'Cerato', 'Picanto', 'Sorento', 'Soul', 'Stonic', 'Niro', 'Carnival', 'Optima', 'Rio', 'Seltos', 'EV5', 'EV6', 'EV9', 'Bongo'],
  BYD: ['Dolphin', 'Dolphin Mini', 'Dolphin Plus', 'Seal', 'Seal U', 'Song Plus', 'Song Pro', 'Yuan Plus', 'Yuan Pro', 'King', 'Shark', 'Han', 'Tan', 'Sealion 7'],
  'Caoa Chery': ['Tiggo 2', 'Tiggo 3X', 'Tiggo 5X', 'Tiggo 7', 'Tiggo 8', 'Arrizo 5', 'Arrizo 6', 'QQ', 'Celer', 'Face', 'iCar'],
  GWM: ['Haval H6', 'Haval H2', 'Haval Jolion', 'Ora 03', 'Poer', 'Tank 300'],
  'Mercedes-Benz': ['Classe A', 'Classe A Sedan', 'Classe B', 'Classe C', 'Classe E', 'Classe S', 'CLA', 'GLA', 'GLB', 'GLC', 'GLC Coupé', 'GLE', 'GLS', 'Classe G', 'EQA', 'EQB', 'EQE', 'EQS', 'Sprinter', 'Vito', 'Classe V', 'AMG GT'],
  BMW: ['Série 1', 'Série 2', 'Série 3', 'Série 4', 'Série 5', 'Série 7', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'Z4', 'M2', 'M3', 'M4', 'i3', 'i4', 'iX', 'iX1', 'iX3'],
  Audi: ['A1', 'A3', 'A3 Sedan', 'A4', 'A5', 'A6', 'A7', 'A8', 'Q2', 'Q3', 'Q3 Sportback', 'Q5', 'Q7', 'Q8', 'TT', 'RS3', 'RS6', 'e-tron', 'Q4 e-tron', 'Q8 e-tron', 'e-tron GT'],
  Volvo: ['XC40', 'XC60', 'XC90', 'EX30', 'EX40', 'EC40', 'C40', 'S60', 'S90', 'V40', 'V60'],
  'Land Rover': ['Evoque', 'Discovery Sport', 'Discovery', 'Defender', 'Range Rover', 'Range Rover Sport', 'Velar', 'Freelander'],
  Suzuki: ['Jimny', 'Jimny Sierra', 'Vitara', 'Grand Vitara', 'S-Cross', 'Swift', 'SX4'],
  RAM: ['Rampage', '1500', '2500', '3500', 'Classic'],
  Porsche: ['Macan', 'Cayenne', '911', 'Panamera', 'Taycan', 'Boxster', 'Cayman', '718'],
  Lexus: ['NX', 'RX', 'UX', 'ES', 'IS', 'LS'],
  JAC: ['T40', 'T50', 'T60', 'T80', 'J3', 'J5', 'E-JS1', 'E-JS4', 'iEV'],
  Iveco: ['Daily'],
  Chery: ['Tiggo', 'Celer', 'Face', 'QQ', 'Cielo'],
  Dodge: ['Journey', 'Durango', 'Ram', 'Challenger', 'Charger', 'Dakota'],
  Chrysler: ['PT Cruiser', 'Town & Country', '300C', 'Grand Caravan'],
  Mini: ['Cooper', 'Cooper S', 'Countryman', 'Clubman', 'Cabrio', 'Aceman'],
  Subaru: ['Forester', 'XV', 'Outback', 'Impreza', 'WRX', 'Legacy'],
  'Alfa Romeo': ['Giulia', 'Stelvio', '147', '156', '164'],
  Jaguar: ['F-Pace', 'E-Pace', 'I-Pace', 'XE', 'XF', 'F-Type'],
  Troller: ['T4', 'Pantanal'],
  Lifan: ['X60', 'X80', '320', '530'],
  Geely: ['EX5', 'Emgrand', 'GC2'],
  Zeekr: ['001', 'X', '7X'],
  Leapmotor: ['C10', 'B10', 'T03'],
  GAC: ['GS4', 'Aion Y', 'Aion V', 'Hyptec HT'],
  Omoda: ['Omoda 5', 'Omoda E5'],
  Jaecoo: ['Jaecoo 7'],
  Neta: ['Neta Aya', 'Neta X'],
  Smart: ['Fortwo', '#1'],
  SsangYong: ['Korando', 'Tivoli', 'Rexton', 'Actyon', 'Kyron'],
  Effa: ['M100', 'Ulc'],
  Changan: ['Uni-T', 'CS35'],
  Mahindra: ['Scorpio', 'Pik-up'],
  Foton: ['Tunland', 'Aumark'],
  Agrale: ['Marruá'],
  Ferrari: ['Roma', 'Purosangue', '296', 'SF90'],
  Lamborghini: ['Urus', 'Huracán', 'Revuelto'],
  Maserati: ['Ghibli', 'Levante', 'Grecale', 'MC20'],
  Tesla: ['Model 3', 'Model Y', 'Model S', 'Model X'],
  // Motos
  Honda_Motos: [
    'CG 160', 'CG 160 Fan', 'CG 160 Titan', 'CG 160 Start', 'CG 150', 'CG 125', 'Biz 125', 'Biz 110i', 'Pop 110i', 'NXR 160 Bros',
    'XRE 190', 'XRE 300', 'XRE 300 Sahara', 'CB 300F Twister', 'CB 250F Twister', 'CB 300R', 'CB 500F', 'CB 500X', 'CB 650R',
    'NC 750X', 'PCX 160', 'Elite 125', 'ADV 160', 'X-ADV', 'Africa Twin', 'CBR 650R', 'CBR 1000RR', 'Hornet', 'Lead 110',
  ],
  Yamaha: [
    'Factor 150', 'Factor 125', 'Fazer 250', 'FZ25', 'FZ15', 'Lander 250', 'Ténéré 250', 'Crosser 150', 'NMax 160', 'XMax 250',
    'MT-03', 'MT-07', 'MT-09', 'R3', 'R15', 'Neo 125', 'Fluo 125', 'YBR 125', 'XJ6', 'Ténéré 700', 'TMax',
  ],
  Suzuki_Motos: ['Burgman', 'Burgman 125', 'V-Strom 650', 'V-Strom 800', 'GSX-S750', 'GSX-S1000', 'Hayabusa', 'Intruder 125', 'Yes 125'],
  Kawasaki: ['Ninja 300', 'Ninja 400', 'Ninja 650', 'Ninja ZX-6R', 'Ninja ZX-10R', 'Z300', 'Z400', 'Z650', 'Z900', 'Versys 300', 'Versys 650', 'Versys 1000', 'Vulcan S'],
  'BMW Motorrad': ['G 310 R', 'G 310 GS', 'F 750 GS', 'F 800 GS', 'F 850 GS', 'F 900 R', 'R 1250 GS', 'R 1300 GS', 'S 1000 RR', 'C 400 X'],
  Triumph: ['Tiger 660', 'Tiger 900', 'Tiger 1200', 'Street Triple', 'Speed Triple', 'Trident 660', 'Bonneville', 'Speed 400', 'Scrambler 400'],
  'Harley-Davidson': ['Iron 883', 'Fat Boy', 'Street Glide', 'Road Glide', 'Sportster S', 'Pan America', 'Fat Bob', 'Heritage Classic'],
  Ducati: ['Monster', 'Multistrada', 'Scrambler', 'Panigale V2', 'Panigale V4', 'Diavel', 'DesertX'],
  'Royal Enfield': ['Meteor 350', 'Classic 350', 'Hunter 350', 'Himalayan', 'Interceptor 650', 'Continental GT 650', 'Scram 411'],
  Shineray: ['Jet 50', 'Phoenix 50', 'XY 150', 'SHI 175', 'Worker 125'],
  Haojue: ['DK 150', 'DR 160', 'NK 150', 'Lindy 125', 'Master Ride 150'],
  Dafra: ['Apache 200', 'NH 190', 'Citycom 300', 'Cruisym 150', 'Next 300'],
  KTM: ['Duke 200', 'Duke 390', 'Duke 790', 'Adventure 390', 'Adventure 890', 'RC 390'],
  Voltz: ['EVS', 'EV1'],
}

const brandName = (key: string) => key.replace(/_Motos$/, '')

/** "Marca - Modelo", na ordem: marcas mais vendidas primeiro. */
export const VEHICLE_MODELS: string[] = [
  ...new Set(Object.entries(MODELS).flatMap(([brand, models]) => models.map((m) => `${brandName(brand)} - ${m}`))),
]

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
