import { DiccionarioItem } from '../types';

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Réplica exacta de `ClasificacionService.coincide` (Mac) y
 * `public.coincide_regla_diccionario` (Supabase):
 * - Genérica (`es_generica = true`): subcadena sin distinción de mayúsculas.
 * - Personalizada (`es_generica = false`): palabra completa en los extremos
 *   que sean letra/dígito (Unicode), evitando falsos positivos como "APART" en
 *   "APARTAHOTEL" y respetando patrones terminados en puntuación como "MUTUA DE PROP.".
 */
export function coincideRegla(
  texto: string,
  regla: Pick<DiccionarioItem, 'patron' | 'es_generica'>
): boolean {
  const patron = regla.patron ?? '';
  if (!texto || !patron.trim()) return false;

  if (regla.es_generica) {
    return texto.toLowerCase().includes(patron.toLowerCase());
  }

  const escapado = escaparRegex(patron);
  const empiezaConPalabra = /^[\p{L}\p{N}]/u.test(patron);
  const terminaConPalabra = /[\p{L}\p{N}]$/u.test(patron);
  const prefijo = empiezaConPalabra ? '(?<![\\p{L}\\p{N}])' : '';
  const sufijo = terminaConPalabra ? '(?![\\p{L}\\p{N}])' : '';

  try {
    return new RegExp(`${prefijo}${escapado}${sufijo}`, 'iu').test(texto);
  } catch {
    return texto.toLowerCase().includes(patron.toLowerCase());
  }
}

export function coincideAlgunaRegla(
  texto: string,
  reglas: Pick<DiccionarioItem, 'patron' | 'es_generica'>[]
): boolean {
  return reglas.some((r) => coincideRegla(texto, r));
}
