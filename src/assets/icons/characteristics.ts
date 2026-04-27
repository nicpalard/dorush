// Mapping des caractéristiques DofusDB (table /characteristics) vers les icônes PNG locales.
// Les IDs sont ceux retournés par l'endpoint /characteristics.

import pv from '../img/pv.png'
import pa from '../img/pa.png'
import pm from '../img/pm.png'
import po from '../img/po.png'
import pod from '../img/pod.png'
import pp from '../img/pp.png'
import sagesse from '../img/sagesse.png'
import puissance from '../img/puissance.png'
import dommages from '../img/dommages.png'
import critique from '../img/critique.png'
import initiative from '../img/initiative.png'
import esquivePA from '../img/esquivePA.png'
import esquivePM from '../img/esquivePM.png'
import retraitPA from '../img/retraitPA.png'
import retraitPM from '../img/retraitPM.png'
import tacle from '../img/tacle.png'
import fuite from '../img/fuite.png'
import soin from '../img/soin.png'
import dmgArme from '../img/dmgArme.png'
import dmgMelee from '../img/dmgMelee.png'
import dmgCritique from '../img/dmgCritique.png'
import dmgDistance from '../img/dmgDistance.png'
import dmgSort from '../img/dmgSort.png'
import dmgPoussee from '../img/dmgPoussee.png'
import ajouterEtat from '../img/ajouterEtat.png'
import dispellable from '../img/dispellable.png'
import turn from '../img/turn.png'
import air from '../img/air.png'
import eau from '../img/eau.png'
import feu from '../img/feu.png'
import terre from '../img/terre.png'
import neutre from '../img/neutre.png'
import invo from '../img/invo.png'
import resAir from '../img/resAir.png'
import resEau from '../img/resEau.png'
import resFeu from '../img/resFeu.png'
import resNeutre from '../img/resNeutre.png'
import resTerre from '../img/resTerre.png'
import resCrit from '../img/resCrit.png'
import resPoussee from '../img/resPoussee.png'
import doPiege from '../img/doPiege.png'
import puiPiege from '../img/puiPiege.png'

/**
 * Mapping par ID de caractéristique DofusDB (endpoint /characteristics).
 * IDs confirmés par fetch direct.
 *
 * En Dofus, chaque élément est lié à une caractéristique primaire :
 *   Force → Terre, Intelligence → Feu, Chance → Eau, Agilité → Air.
 * On partage donc les icônes : Force utilise terre.png, les dégâts Feu aussi
 * utilisent feu.png, etc.
 */
export const CHARACTERISTIC_ICONS: Record<number, string> = {
  0: pv,             // Points de vie
  1: pa,             // PA
  10: terre,         // Force → Terre
  11: pv,            // Vitalité
  12: sagesse,       // Sagesse
  13: eau,           // Chance → Eau
  14: air,           // Agilité → Air
  15: feu,           // Intelligence → Feu
  16: dommages,      // Dommages (flat)
  18: critique,      // Critique (coups critiques)
  19: po,            // Portée
  23: pm,            // PM
  25: puissance,     // Puissance
  26: invo,          // Invocations (pas d'icône dédiée)
  27: esquivePA,     // Esquive PA
  28: esquivePM,     // Esquive PM
  32: dmgMelee,      // Bonus dégâts physiques

  // Dommages / résistances par type d'attaque
  84: dmgPoussee,    // Poussée (flat)
  85: resPoussee,    // Poussée réduction
  86: dmgCritique,   // Dommages critiques (flat)
  87: resCrit,       // Critiques (fixe, réduction)
  98: dmgSort,       // Dommages sorts %
  120: dmgDistance,  // Distance % (bonus)
  121: dmgDistance,  // Distance % (reçus)
  122: dmgArme,      // Armes % (bonus)
  123: dmgSort,      // Sorts % (bonus)
  124: dmgMelee,     // Mêlée % (reçus)
  125: dmgMelee,     // Mêlée % (bonus)
  141: dmgSort,      // Sorts % (reçus)
  142: dmgArme,      // Armes % (reçus)
  158: dmgPoussee,   // Poussée %

  // Résistances élémentaires (%) — icônes dédiées res*.
  33: resTerre,      // Résistance Terre (%)
  34: resFeu,        // Résistance Feu (%)
  35: resEau,        // Résistance Eau (%)
  36: resAir,        // Résistance Air (%)
  37: resNeutre,     // Résistance Neutre (%)

  // Résistance fixes — même mapping que les % (la sémantique "résistance"
  // est portée par l'icône, le format flat/% est une autre dimension).
  54: resTerre,
  55: resFeu,
  56: resEau,
  57: resAir,
  58: resNeutre,

  40: pod,           // Pods
  44: initiative,    // Initiative
  49: soin,          // Soins
  50: dmgArme,       // Dégâts reflétés (approx)

  // Marqueurs spécifiques (retraits/tacle/fuite/etc.) — IDs à confirmer
  69: puiPiege,   // Puissance Pièges %
  70: doPiege,    // Dommages Pièges (flat)
  78: fuite,
  79: tacle, 
  82: retraitPA,
  83: retraitPM,
  48: pp,

  // Dommage fixes
  88: terre,
  89: feu,
  90: eau,
  91: air,
  92: neutre,
}

/** Par mot-clef (keyword DofusDB) — utile si l'id manque mais le keyword est stable. */
export const CHARACTERISTIC_ICONS_BY_KEYWORD: Record<string, string> = {
  pv, hp: pv, life: pv, vitality: pv, vitalite: pv,
  pa, ap: pa,
  pm, mp: pm,
  po, range: po, portee: po,
  pod, pods: pod,
  pp, prospection: pp,
  sagesse, wisdom: sagesse,
  puissance, power: puissance,
  dommages, damage: dommages,
  critique, crit: critique,
  initiative,
  esquivepa: esquivePA, 'esquive-pa': esquivePA,
  esquivepm: esquivePM, 'esquive-pm': esquivePM,
  retraitpa: retraitPA, 'retrait-pa': retraitPA,
  retraitpm: retraitPM, 'retrait-pm': retraitPM,
  tacle,
  fuite, dodge: fuite,
  soin, heal: soin,
  ajouteretat: ajouterEtat,
  dispellable,
  turn,
  air, eau, feu, terre, neutre,

  // Résistances élémentaires + critique/poussée (keys par mot-clé)
  resair: resAir, 'res-air': resAir, resistanceair: resAir,
  reseau: resEau, 'res-eau': resEau, resistanceeau: resEau,
  resfeu: resFeu, 'res-feu': resFeu, resistancefeu: resFeu,
  resneutre: resNeutre, 'res-neutre': resNeutre, resistanceneutre: resNeutre,
  resterre: resTerre, 'res-terre': resTerre, resistanceterre: resTerre,
  rescrit: resCrit, 'res-crit': resCrit, resistancecritique: resCrit,
  respoussee: resPoussee, 'res-poussee': resPoussee, resistancepoussee: resPoussee,

  // Pièges
  dopiege: doPiege, 'do-piege': doPiege, dommagespieges: doPiege,
  puipiege: puiPiege, 'pui-piege': puiPiege, puissancepieges: puiPiege,
}

export function getCharacteristicIcon(id: number | undefined, keyword?: string): string | undefined {
  if (id != null && CHARACTERISTIC_ICONS[id]) return CHARACTERISTIC_ICONS[id]
  if (keyword) {
    const k = keyword.toLowerCase().replace(/\s+/g, '')
    if (CHARACTERISTIC_ICONS_BY_KEYWORD[k]) return CHARACTERISTIC_ICONS_BY_KEYWORD[k]
  }
  return undefined
}
