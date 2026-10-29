// Lot 3: the vans a brand's runs use, with their load space in cm. No server-only imports (the forms read it).
// The width is the gap between the wheel arches (the narrowest point at floor level), so a plan never counts on room
// that is not there. Figures from the makers' spec sheets or dealer load guides, checked October 2026.

export type Cargo = { l: number; w: number; h: number };
export type Vehicle = { id: string; name: string; cargo: Cargo };

export const VEHICLES: Vehicle[] = [
  // vanreviewer.co.uk/renault/kangoo/dimensions (L1: 1.81 m long, 1.21 m high); arch gap about 1.22 m
  { id: 'kangoo', name: 'Renault Kangoo Van', cargo: { l: 181, w: 122, h: 121 } },
  // citroen.fr fiche technique Berlingo Van 2025, taille M (same body: Peugeot Partner, Fiat Doblo, Toyota Proace City)
  { id: 'berlingo', name: 'Citroën Berlingo, Peugeot Partner, Fiat Doblo (M)', cargo: { l: 182, w: 123, h: 120 } },
  // renault.ie Trafic spec sheet, L1H1
  { id: 'trafic', name: 'Renault Trafic L1H1', cargo: { l: 254, w: 127, h: 139 } },
  // professionnel.renault.ma Master dimensions; parkers.co.uk (arch gap 1380 mm, front-wheel drive)
  { id: 'master-l2h2', name: 'Renault Master L2H2 (10,8 m³)', cargo: { l: 303, w: 138, h: 189 } },
  { id: 'master-l3h2', name: 'Renault Master L3H2 (13 m³)', cargo: { l: 368, w: 138, h: 189 } },
  // peugeot.ma fiche technique Boxer; parkers.co.uk (same body: Citroën Jumper, Fiat Ducato)
  { id: 'boxer-l2h2', name: 'Peugeot Boxer, Citroën Jumper, Fiat Ducato L2H2 (11,5 m³)', cargo: { l: 312, w: 142, h: 193 } },
  { id: 'boxer-l3h2', name: 'Peugeot Boxer, Citroën Jumper, Fiat Ducato L3H2 (13 m³)', cargo: { l: 370, w: 142, h: 193 } },
  // vansdirect.co.uk Sprinter load guide, L2H2 rear-wheel drive
  { id: 'sprinter-l2h2', name: 'Mercedes Sprinter L2H2 (10,5 m³)', cargo: { l: 327, w: 135, h: 194 } },
  // parkers.co.uk / vanreviewer.co.uk, Daily 35S 4100 H2
  { id: 'daily-16', name: 'Iveco Daily 16 m³', cargo: { l: 468, w: 131, h: 190 } },
  // a usual box body on a 3.5 t truck (Isuzu NPR, Iveco Daily chassis cab): no wheel arches inside
  { id: 'box-20', name: 'Camion caisse 20 m³', cargo: { l: 430, w: 210, h: 220 } },
];

export const vehicleById = (id: string | null | undefined) => VEHICLES.find((v) => v.id === id) ?? null;

/** Load volume in m³, one decimal. */
export const volumeM3 = (c: Cargo) => Math.round((c.l * c.w * c.h) / 100_000) / 10;
