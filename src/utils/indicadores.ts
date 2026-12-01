import type { AppState } from '../types';
import { redondearDinero } from './validacion';

/**
 * Indicadores clave del panel de inicio.
 *
 * - Tasa de recuperación: de lo que ya venció (cuotas con fecha de hoy o
 *   anterior), cuánto se ha cobrado. Mide qué tan al día pagan los clientes.
 * - Margen de ganancia: el interés de los préstamos sobre el capital prestado.
 * - Interés promedio: la tasa media de los préstamos.
 *
 * La cuota de capital de un préstamo a rédito no vence, así que no cuenta
 * como cuota en ninguno de los números.
 */
export interface Indicadores {
  recuperacion: {
    /** Porcentaje, o `null` si todavía no ha vencido nada. */
    tasa: number | null;
    cobrado: number;
    vencido: number;
  };
  margen: {
    tasa: number | null;
    interes: number;
    capital: number;
  };
  interesPromedio: {
    tasa: number | null;
    prestamos: number;
  };
  clientes: { total: number; activos: number; inactivos: number };
  prestamos: { total: number; activos: number; completados: number; vencidos: number };
  cuotas: { total: number; pagadas: number; pendientes: number; vencidas: number };
}

const porcentaje = (parte: number, total: number) =>
  total > 0 ? Math.round((parte / total) * 1000) / 10 : null;

export function calcularIndicadores(
  datos: Pick<AppState, 'clientes' | 'prestamos'>,
  hoy: string
): Indicadores {
  const prestamos = datos.prestamos;
  const cuotas = prestamos.flatMap((p) => (p.cuotas ?? []).filter((c) => !c.es_capital));

  // Lo que ya tocaba cobrar y cuánto de eso entró
  let vencido = 0;
  let cobrado = 0;
  for (const c of cuotas) {
    if ((c.fecha_vencimiento ?? '').split('T')[0] > hoy) continue;
    const monto = Number(c.monto) || 0;
    vencido += monto;
    cobrado += Math.min(monto, Number(c.monto_pagado) || 0);
  }

  const interes = prestamos.reduce((s, p) => s + (Number(p.interes_total) || 0), 0);
  const capital = prestamos.reduce((s, p) => s + (Number(p.monto_prestado) || 0), 0);
  const tasas = prestamos.map((p) => Number(p.tasa_interes) || 0);

  return {
    recuperacion: {
      tasa: porcentaje(cobrado, vencido),
      cobrado: redondearDinero(cobrado),
      vencido: redondearDinero(vencido),
    },
    margen: {
      tasa: porcentaje(interes, capital),
      interes: redondearDinero(interes),
      capital: redondearDinero(capital),
    },
    interesPromedio: {
      tasa: tasas.length ? Math.round((tasas.reduce((s, t) => s + t, 0) / tasas.length) * 10) / 10 : null,
      prestamos: tasas.length,
    },
    clientes: {
      total: datos.clientes.length,
      activos: datos.clientes.filter((c) => c.activo !== false).length,
      inactivos: datos.clientes.filter((c) => c.activo === false).length,
    },
    prestamos: {
      total: prestamos.length,
      activos: prestamos.filter((p) => p.estado !== 'saldado').length,
      completados: prestamos.filter((p) => p.estado === 'saldado').length,
      vencidos: prestamos.filter((p) => p.estado === 'atrasado').length,
    },
    cuotas: {
      total: cuotas.length,
      pagadas: cuotas.filter((c) => c.estado === 'pagada').length,
      pendientes: cuotas.filter((c) => c.estado === 'pendiente' || c.estado === 'parcial').length,
      vencidas: cuotas.filter((c) => c.estado === 'atrasada').length,
    },
  };
}
