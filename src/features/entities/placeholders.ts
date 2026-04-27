// DofusDB embed parfois des placeholders de référence dans les champs texte
// des entités :
//   spell 24627.name = "{{spell,24626,1::Invoque la Lance Immortelle}}"
//   state 3360.name  = "{{spell,24629,1::Armé}}"
//
// Format : `{{<type>,<id>,<subId>::<fallback>}}` (ou `{{fallback}}` sans meta)
// Côté UI on veut afficher le fallback humain. On strippe au niveau du sync
// (pas à chaque rendu) pour que toute la DB locale soit propre.
//
// ⚠ NE PAS confondre avec les marqueurs de template DofusDB type
// `{{~1~2 à -}}` (= "à" / "to" / etc. à insérer si la valeur est une range)
// ou `{{~ps}}` (pluralisation), `{{~zs}}` (genre/agrément). Ceux-là sont
// utilisés par `renderEffectTemplate` au moment du rendu — il faut les
// laisser intacts. La fonction ci-dessous skippe les blocs commençant par
// `~` ou contenant `#`.

const REF_WITH_META_RE = /\{\{[^}]*?::([^}]*?)\}\}/g
const REF_BARE_RE = /\{\{([^}]*?)\}\}/g

function isTemplateMarker(content: string): boolean {
  // Marqueurs DofusDB de templates d'effets : `~1`, `~ps`, `~z*`, ou
  // contenant `#1`/`#2` (substitutions de valeurs).
  return /^~/.test(content) || /#\d/.test(content)
}

/**
 * Remplace chaque `{{meta::text}}` par `text`, et `{{text}}` par `text` —
 * sauf pour les marqueurs de template d'effets qui sont préservés.
 * No-op sur les strings propres.
 */
export function stripEntityPlaceholders(name: string | undefined): string | undefined {
  if (!name) return name
  if (!name.includes('{{')) return name
  return name
    .replace(REF_WITH_META_RE, (full, fallback) => {
      // Si le bloc contient des marqueurs de template, on le garde intact
      // (ne devrait pas arriver en pratique avec `::` mais défensif).
      if (isTemplateMarker(full)) return full
      return fallback
    })
    .replace(REF_BARE_RE, (full, content) => {
      if (isTemplateMarker(content)) return full
      return content
    })
}
