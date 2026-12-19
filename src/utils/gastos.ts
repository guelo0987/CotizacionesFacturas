import type { CategoriaGasto, Gasto } from '../types';
import { redondearDinero } from './validacion';
import { formatDate } from './sanitizer';

/** Día AAAA-MM-DD movido `dias` días (cuadre.ts tiene otro igual, pero importa este archivo). */
function moverDia(dia: string, dias: number): string {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

export const CATEGORIAS_GASTO: Record<CategoriaGasto, string> = {
  transporte: 'Transporte y gasolina',
  materiales: 'Materiales',
  comida: 'Comida',
  telefono: 'Teléfono e internet',
  sueldos: 'Sueldos y comisiones',
  alquiler: 'Alquiler',
  servicios: 'Luz, agua y servicios',
  otro: 'Otro gasto',
};

export type PeriodoGasto = 'hoy' | 'semana' | 'mes' | 'personalizado';

export interface RangoFechas {
  desde: string;
  hasta: string;
}

/** Días que abarca cada periodo, contando hoy. */
export function rangoPeriodo(periodo: PeriodoGasto, hoy: string, personalizado?: Partial<RangoFechas>): RangoFechas {
  switch (periodo) {
    case 'hoy':
      return { desde: hoy, hasta: hoy };
    case 'semana':
      return { desde: moverDia(hoy, -6), hasta: hoy };
    case 'mes':
      return { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy };
    case 'personalizado': {
      const desde = personalizado?.desde || hoy;
      const hasta = personalizado?.hasta || hoy;
      return desde <= hasta ? { desde, hasta } : { desde: hasta, hasta: desde };
    }
  }
}

export function etiquetaPeriodo(periodo: PeriodoGasto, rango: RangoFechas): string {
  if (periodo === 'hoy') return 'Hoy';
  if (periodo === 'semana') return 'Últimos 7 días';
  if (periodo === 'mes') return 'Este mes';
  return rango.desde === rango.hasta
    ? formatDate(rango.desde)
    : `Del ${formatDate(rango.desde)} al ${formatDate(rango.hasta)}`;
}

/** Gastos dentro del rango, del más reciente al más antiguo. */
export function gastosEnRango(gastos: Gasto[], rango: RangoFechas): Gasto[] {
  return gastos
    .filter((g) => g.fecha >= rango.desde && g.fecha <= rango.hasta)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.created_at.localeCompare(a.created_at));
}

export interface ResumenGastos {
  /** Total del periodo elegido. */
  periodo: number;
  /** Todo lo registrado, de cualquier fecha. */
  total: number;
  cantidad: number;
  porCategoria: { categoria: CategoriaGasto; total: number; porcentaje: number }[];
}

export function resumirGastos(gastos: Gasto[], rango: RangoFechas): ResumenGastos {
  const delPeriodo = gastosEnRango(gastos, rango);
  const periodo = redondearDinero(delPeriodo.reduce((a, g) => a + (Number(g.monto) || 0), 0));

  const porCategoria = new Map<CategoriaGasto, number>();
  for (const g of delPeriodo) {
    porCategoria.set(g.categoria, (porCategoria.get(g.categoria) ?? 0) + (Number(g.monto) || 0));
  }

  return {
    periodo,
    total: redondearDinero(gastos.reduce((a, g) => a + (Number(g.monto) || 0), 0)),
    cantidad: delPeriodo.length,
    porCategoria: [...porCategoria.entries()]
      .map(([categoria, total]) => ({
        categoria,
        total: redondearDinero(total),
        porcentaje: periodo > 0 ? Math.round((total / periodo) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total),
  };
}

/** Título del renglón: lo que se escribió o, si no, la categoría. */
export function tituloGasto(gasto: Pick<Gasto, 'descripcion' | 'categoria'>): string {
  return gasto.descripcion?.trim() || CATEGORIAS_GASTO[gasto.categoria] || 'Gasto';
}
