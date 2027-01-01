/** IBAN: normalización, formato y dígito de control ISO 7064 MOD 97-10. */

export function normalizarIBAN(raw: string): string {
  return raw.toUpperCase().replace(/\s+/g, '');
}

export function formatearIBAN(raw: string): string {
  const iban = normalizarIBAN(raw);
  return iban.replace(/(.{4})/g, '$1 ').trim();
}

export function esIBANValido(raw: string): boolean {
  const iban = normalizarIBAN(raw);
  if (iban.length < 15 || iban.length > 34) return false;
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]+$/.test(iban)) return false;

  const reordenado = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const ch of reordenado) {
    if (ch >= '0' && ch <= '9') {
      remainder = (remainder * 10 + (ch.charCodeAt(0) - 48)) % 97;
    } else if (ch >= 'A' && ch <= 'Z') {
      const valor = ch.charCodeAt(0) - 55;
      remainder = (remainder * 100 + valor) % 97;
    } else {
      return false;
    }
  }
  return remainder === 1;
}

const IBAN_EN_TEXTO = /\b([A-Z]{2}[0-9]{2}(?:\s?[0-9A-Z]{4}){2,7})\b/;

/** Busca un IBAN en las primeras líneas de un extracto bancario. */
export function extraerIBAN(lineas: string[]): string | null {
  for (const linea of lineas.slice(0, 10)) {
    const texto = linea.toUpperCase();
    const match = texto.match(IBAN_EN_TEXTO);
    if (match) return normalizarIBAN(match[1]);
  }
  return null;
}
