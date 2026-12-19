/** Calificación válida: de 1 a 5 con un decimal; vacía o ilegible es «sin calificar». */
export function normalizarCalificacion(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = Number(String(valor).replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  return Math.min(5, Math.max(1, Math.round(n * 10) / 10));
}

/** «4.5», «3», «4.3». */
export const textoCalificacion = (valor: number) => (Number.isInteger(valor) ? String(valor) : valor.toFixed(1));
