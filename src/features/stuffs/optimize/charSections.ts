// Classement des caractéristiques pour l'UI du builder de stuff.
//
// On n'utilise PAS `categoryId` de DofusDB : ses catégories mélangent des
// choses incompatibles (cat 1 = Niveau, États, Scale, Boufmouth %s, …).
// À la place, on assigne manuellement chaque charId à une section logique
// orientée "comment je joue avec cet item". Les charIds non mappés tombent
// dans une section "Divers" en bas.
//
// Pour ajouter une carac : trouver son charId via `db.characteristics`, puis
// l'ajouter dans la section adéquate ci-dessous.

export interface SectionDef {
  id: string
  label: string
  order: number
  charIds: number[]
}

export const SECTIONS: readonly SectionDef[] = [
  {
    id: 'combat',
    label: 'Combat',
    order: 0,
    charIds: [1, 23, 19], // PA, PM, Portée
  },
  {
    id: 'main-stats',
    label: 'Stats principales',
    order: 1,
    charIds: [10, 13, 14, 15, 11, 12, 25, 26], // Force, Chance, Agi, Intel, Vita, Sasa, Puissance, Invo
  },
  {
    id: 'critical',
    label: 'Critique',
    order: 2,
    charIds: [18, 86, 87], // CC%, Crit flat, Crit fixe (rés)
  },
  {
    id: 'dmg-elem-flat',
    label: 'Dommages élémentaires',
    order: 3,
    charIds: [88, 89, 90, 91, 92], // Terre, Feu, Eau, Air, Neutre (flat)
  },
  {
    id: 'dmg-misc',
    label: 'Dommages génériques',
    order: 4,
    charIds: [16, 31, 50, 84, 102, 75, 69, 70], // Dommages, Maîtrise arme, Renvoi, Poussée, Érosions, Pièges
  },
  {
    id: 'dmg-pct',
    label: 'Dommages %',
    order: 5,
    charIds: [120, 121, 122, 142, 123, 141, 124, 125, 158], // Distance, Armes, Sorts, Mêlée, Poussée%
  },
  {
    id: 'res-pct',
    label: 'Résistances %',
    order: 6,
    charIds: [33, 34, 35, 36, 37], // Terre/Feu/Eau/Air/Neutre %
  },
  {
    id: 'res-flat',
    label: 'Résistances fixes',
    order: 7,
    charIds: [54, 55, 56, 57, 58, 85], // Terre/Feu/Eau/Air/Neutre fixe + Poussée fixe
  },
  {
    id: 'mobility',
    label: 'Mobilité & Esquive',
    order: 8,
    charIds: [
      27, 28,           // Esquive PA, Esquive PM
      78, 79,           // Fuite, Tacle
      82, 83,           // Retrait PA, Retrait PM
      138, 139,         // Esquive PA/PM %
      132, 133,         // Tacle/Fuite %
      136, 137,         // Retrait PA/PM %
      134, 135,         // PA% / PM%
    ],
  },
  {
    id: 'utility',
    label: 'Utilitaire',
    order: 9,
    charIds: [40, 44, 48, 49, 96, 143], // Pods, Init, Prosp, Soins, Bouclier, Mult soins
  },
  {
    id: 'boost-stats',
    label: 'Boost stats % (rare)',
    order: 10,
    charIds: [126, 127, 128, 129, 130, 131], // Agi/Force/Chance/Intel/Vita/Sasa %
  },
] as const

/** Map inverse charId → section. Construite une fois. */
const SECTION_BY_CHAR = (() => {
  const m = new Map<number, SectionDef>()
  for (const sec of SECTIONS) {
    for (const c of sec.charIds) m.set(c, sec)
  }
  return m
})()

/** Renvoie la section d'une carac, ou null si non classée. */
export function getSectionForChar(charId: number): SectionDef | null {
  return SECTION_BY_CHAR.get(charId) ?? null
}
