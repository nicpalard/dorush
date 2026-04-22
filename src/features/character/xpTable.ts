// Table d'XP personnage Dofus (lvl 1 → 200).
// Source : https://www.dofustool.com/xp-personnage/
//
// CUMULATIVE_XP[level] = XP TOTALE nécessaire pour ATTEINDRE ce niveau.
// Donc CUMULATIVE_XP[1] = 0 (on commence lvl 1 avec 0 xp)
//      CUMULATIVE_XP[200] = 5 555 424 000 (xp requis pour taper le lvl max)
//
// L'index 0 n'est pas utilisé mais mis à 0 pour simplifier l'indexation.
// NE PAS toucher à ces valeurs sans re-vérifier sur DofusTool : le router
// et toutes les estimations XP reposent dessus.

export const MAX_LEVEL = 200

/** xp total pour atteindre le niveau N (indexé par niveau, pas par index 0-based). */
export const CUMULATIVE_XP: readonly number[] = [
  0, // [0] placeholder, inutilisé
  0,             // 1
  110,           // 2
  650,           // 3
  1_500,         // 4
  2_800,         // 5
  4_800,         // 6
  7_300,         // 7
  10_500,        // 8
  14_500,        // 9
  19_200,        // 10
  25_200,        // 11
  32_600,        // 12
  41_000,        // 13
  50_500,        // 14
  61_000,        // 15
  75_000,        // 16
  91_000,        // 17
  115_000,       // 18
  142_000,       // 19
  171_000,       // 20
  202_000,       // 21
  235_000,       // 22
  270_000,       // 23
  310_000,       // 24
  353_000,       // 25
  398_500,       // 26
  448_000,       // 27
  503_000,       // 28
  561_000,       // 29
  621_600,       // 30
  687_000,       // 31
  755_000,       // 32
  829_000,       // 33
  910_000,       // 34
  1_000_000,     // 35
  1_100_000,     // 36
  1_240_000,     // 37
  1_400_000,     // 38
  1_580_000,     // 39
  1_780_000,     // 40
  2_000_000,     // 41
  2_250_000,     // 42
  2_530_000,     // 43
  2_850_000,     // 44
  3_200_000,     // 45
  3_570_000,     // 46
  3_960_000,     // 47
  4_400_000,     // 48
  4_860_000,     // 49
  5_350_000,     // 50
  5_860_000,     // 51
  6_390_000,     // 52
  6_950_000,     // 53
  7_530_000,     // 54
  8_130_000,     // 55
  8_765_100,     // 56
  9_420_000,     // 57
  10_150_000,    // 58
  10_894_000,    // 59
  11_655_000,    // 60
  12_450_000,    // 61
  13_280_000,    // 62
  14_130_000,    // 63
  15_170_000,    // 64
  16_251_000,    // 65
  17_377_000,    // 66
  18_553_000,    // 67
  19_778_000,    // 68
  21_055_000,    // 69
  22_385_000,    // 70
  23_529_000,    // 71
  25_209_000,    // 72
  26_707_000,    // 73
  28_264_000,    // 74
  29_882_000,    // 75
  31_563_000,    // 76
  33_307_000,    // 77
  35_118_000,    // 78
  36_997_000,    // 79
  38_945_000,    // 80
  40_965_000,    // 81
  43_059_000,    // 82
  45_229_000,    // 83
  47_476_000,    // 84
  49_803_000,    // 85
  52_211_000,    // 86
  54_704_000,    // 87
  57_284_000,    // 88
  59_952_000,    // 89
  62_712_000,    // 90
  65_565_000,    // 91
  68_514_000,    // 92
  71_561_000,    // 93
  74_710_000,    // 94
  77_963_000,    // 95
  81_323_000,    // 96
  84_792_000,    // 97
  88_374_000,    // 98
  92_071_000,    // 99
  95_886_000,    // 100
  99_823_000,    // 101
  103_885_000,   // 102
  108_075_000,   // 103
  112_396_000,   // 104
  116_853_000,   // 105
  121_447_000,   // 106
  126_184_000,   // 107
  131_066_000,   // 108
  136_098_000,   // 109
  141_283_000,   // 110
  146_626_000,   // 111
  152_130_000,   // 112
  157_800_000,   // 113
  163_640_000,   // 114
  169_655_000,   // 115
  175_848_000,   // 116
  182_225_000,   // 117
  188_791_000,   // 118
  195_550_000,   // 119
  202_507_000,   // 120
  209_667_000,   // 121
  217_037_000,   // 122
  224_620_000,   // 123
  232_424_000,   // 124
  240_452_000,   // 125
  248_712_000,   // 126
  257_209_000,   // 127
  265_949_000,   // 128
  274_939_000,   // 129
  284_186_000,   // 130
  293_694_000,   // 131
  303_473_000,   // 132
  313_527_000,   // 133
  323_866_000,   // 134
  334_495_000,   // 135
  345_423_000,   // 136
  356_657_000,   // 137
  368_206_000,   // 138
  380_076_000,   // 139
  392_278_000,   // 140
  404_818_000,   // 141
  417_706_000,   // 142
  430_952_000,   // 143
  444_564_000,   // 144
  458_551_000,   // 145
  472_924_000,   // 146
  487_693_000,   // 147
  502_867_000,   // 148
  518_458_000,   // 149
  534_476_000,   // 150
  551_000_000,   // 151
  567_839_000,   // 152
  585_206_000,   // 153
  603_047_000,   // 154
  621_374_000,   // 155
  640_199_000,   // 156
  659_536_000,   // 157
  679_398_000,   // 158
  699_798_000,   // 159
  720_751_000,   // 160
  742_272_000,   // 161
  764_374_000,   // 162
  787_074_000,   // 163
  810_387_000,   // 164
  834_329_000,   // 165
  858_917_000,   // 166
  884_167_000,   // 167
  910_098_000,   // 168
  936_727_000,   // 169
  964_073_000,   // 170
  992_154_000,   // 171
  1_020_991_000, // 172
  1_050_603_000, // 173
  1_081_010_000, // 174
  1_112_235_000, // 175
  1_144_298_000, // 176
  1_177_222_000, // 177
  1_211_030_000, // 178
  1_245_745_000, // 179
  1_281_393_000, // 180
  1_317_997_000, // 181
  1_355_584_000, // 182
  1_404_179_000, // 183
  1_463_811_000, // 184
  1_534_506_000, // 185
  1_616_294_000, // 186
  1_709_205_000, // 187
  1_813_267_000, // 188
  1_928_513_000, // 189
  2_054_975_000, // 190
  2_192_686_000, // 191
  2_341_679_000, // 192
  2_501_990_000, // 193
  2_673_655_000, // 194
  2_856_710_000, // 195
  3_051_194_000, // 196
  3_257_146_000, // 197
  3_474_606_000, // 198
  3_703_616_000, // 199
  5_555_424_000, // 200
] as const

/**
 * XP total requis pour atteindre `level`. Clamp [1, MAX_LEVEL].
 * Ex : xpForLevel(60) === 11 655 000
 */
export function xpForLevel(level: number): number {
  const l = clampLevel(level)
  return CUMULATIVE_XP[l]
}

/**
 * XP à gagner pour passer de `level` à `level + 1`.
 * Retourne 0 si on est déjà au MAX_LEVEL.
 */
export function xpDeltaToNext(level: number): number {
  const l = clampLevel(level)
  if (l >= MAX_LEVEL) return 0
  return CUMULATIVE_XP[l + 1] - CUMULATIVE_XP[l]
}

/**
 * Trouve le niveau correspondant à un total d'XP cumulé.
 * Ex : levelFromXp(12_000_000) === 60  (11 655 000 ≤ 12M < 12 450 000)
 *      levelFromXp(0) === 1
 *      levelFromXp(99e12) === 200 (clamp)
 *
 * Recherche dichotomique, O(log n).
 */
export function levelFromXp(totalXp: number): number {
  if (!Number.isFinite(totalXp) || totalXp <= 0) return 1
  if (totalXp >= CUMULATIVE_XP[MAX_LEVEL]) return MAX_LEVEL

  let lo = 1
  let hi = MAX_LEVEL
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1
    if (CUMULATIVE_XP[mid] <= totalXp) lo = mid
    else hi = mid - 1
  }
  return lo
}

/**
 * Détail de la progression d'un perso ayant `totalXp` d'XP cumulée.
 * Pratique pour une progress bar ou un écran "niveau actuel".
 *
 * - `level`         : niveau courant
 * - `xpIntoLevel`   : xp engrangé DANS le niveau courant (0 si pile au palier)
 * - `xpForLevel`    : xp total requis pour passer au niveau suivant (delta)
 * - `xpToNext`      : xp restant à gagner avant le prochain niveau (0 si lvl 200)
 * - `ratio`         : progression dans le niveau courant, entre 0 et 1
 */
export interface XpProgress {
  level: number
  xpIntoLevel: number
  xpForLevel: number
  xpToNext: number
  ratio: number
}

export function xpProgress(totalXp: number): XpProgress {
  const level = levelFromXp(totalXp)
  const base = CUMULATIVE_XP[level]
  const xpIntoLevel = Math.max(0, totalXp - base)

  if (level >= MAX_LEVEL) {
    return { level, xpIntoLevel: 0, xpForLevel: 0, xpToNext: 0, ratio: 1 }
  }

  const deltaForLevel = CUMULATIVE_XP[level + 1] - base
  const xpToNext = Math.max(0, deltaForLevel - xpIntoLevel)
  const ratio = deltaForLevel > 0 ? xpIntoLevel / deltaForLevel : 0

  return { level, xpIntoLevel, xpForLevel: deltaForLevel, xpToNext, ratio }
}

/**
 * XP à gagner pour aller du niveau `fromLevel` au niveau `toLevel`.
 * Les valeurs sont clampées, et `from > to` renvoie 0.
 */
export function xpBetweenLevels(fromLevel: number, toLevel: number): number {
  const from = clampLevel(fromLevel)
  const to = clampLevel(toLevel)
  if (to <= from) return 0
  return CUMULATIVE_XP[to] - CUMULATIVE_XP[from]
}

function clampLevel(n: number): number {
  if (!Number.isFinite(n)) return 1
  return Math.max(1, Math.min(MAX_LEVEL, Math.floor(n)))
}
