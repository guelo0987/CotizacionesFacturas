import type { AppState, Cuota, MovimientoCapital, TipoMovimientoCapital } from '../types';
import { redondearDinero } from './validacion';

/**
 * «Mi Caja»: el capital que el dueño metió al negocio y lo que ha ganado.
 *
 *   capital propio = aportes + ganancias reinvertidas − retiros de capital
 *   en la calle    = capital que los clientes todavía deben de sus préstamos
 *   disponible     = capital propio − en la calle
 *   ganancia neta  = intereses + mora + facturas cobrados − gastos
 *   ROI real       = ganancia neta ÷ capital propio
 *
 * Lo que devuelve un cliente se reparte así: primero el interés de la cuota
 * y lo que pase de ahí, al capital. El capital que vuelve sale de «en la
 * calle» y queda otra vez disponible; el interés va a la ganancia.
 *
 * La ganancia es dinero aparte del capital hasta que el dueño la reinvierte
 * (pasa a capital) o la retira.
 */

export type DatosCaja = Pick<AppState, 'prestamos' | 'facturas' | 'gastos' | 'movimientosCapital'>;

export interface ResumenCaja {
  /** Ya se anotó algún movimiento de capital: sin eso no hay base para el ROI. */
  tieneCapital: boolean;
  aportes: number;
  reinversiones: number;
  retirosCapital: number;
  retirosGanancia: number;
  capitalPropio: number;
  enCalle: number;
  disponible: number;
  ganancia: {
    intereses: number;
    mora: number;
    facturas: number;
    gastos: number;
    neta: number;
  };
  /** Ganancia que queda para retirar o reinvertir. */
  gananciasDisponibles: number;
  /** Porcentaje con un decimal; `null` sin capital propio. */
  roi: number | null;
}

const num = (v: unknown) => Number(v) || 0;

/** Interés de la cuota que ya se cobró: lo pagado va primero al interés. */
export function interesCobradoDe(cuota: Cuota): number {
  return Math.min(Math.max(num(cuota.monto_pagado), 0), Math.max(num(cuota.interes), 0));
}

/** Capital de la cuota que el cliente todavía debe. */
export function capitalPorCobrarDe(cuota: Cuota): number {
  const alCapital = Math.max(0, num(cuota.monto_pagado) - Math.max(num(cuota.interes), 0));
  return Math.max(0, num(cuota.capital) - alCapital);
}

export function calcularCaja(datos: DatosCaja): ResumenCaja {
  const sumaTipo = (tipo: TipoMovimientoCapital) =>
    redondearDinero(datos.movimientosCapital.filter((m) => m.tipo === tipo).reduce((a, m) => a + num(m.monto), 0));

  const aportes = sumaTipo('aporte');
  const reinversiones = sumaTipo('reinversion');
  const retirosCapital = sumaTipo('retiro_capital');
  const retirosGanancia = sumaTipo('retiro_ganancia');
  const capitalPropio = redondearDinero(aportes + reinversiones - retirosCapital);

  let enCalle = 0;
  let intereses = 0;
  let mora = 0;
  for (const prestamo of datos.prestamos) {
    for (const cuota of prestamo.cuotas ?? []) {
      enCalle += capitalPorCobrarDe(cuota);
      intereses += interesCobradoDe(cuota);
      mora += Math.max(num(cuota.mora_pagada), 0);
    }
  }

  const facturas = datos.facturas
    .filter((f) => f.estado !== 'anulada')
    .reduce((a, f) => a + Math.max(num(f.monto_pagado), 0), 0);
  const gastos = datos.gastos.reduce((a, g) => a + num(g.monto), 0);
  const neta = redondearDinero(intereses + mora + facturas - gastos);

  return {
    tieneCapital: datos.movimientosCapital.length > 0,
    aportes,
    reinversiones,
    retirosCapital,
    retirosGanancia,
    capitalPropio,
    enCalle: redondearDinero(enCalle),
    disponible: redondearDinero(capitalPropio - enCalle),
    ganancia: {
      intereses: redondearDinero(intereses),
      mora: redondearDinero(mora),
      facturas: redondearDinero(facturas),
      gastos: redondearDinero(gastos),
      neta,
    },
    gananciasDisponibles: redondearDinero(neta - retirosGanancia - reinversiones),
    roi: capitalPropio > 0 ? Math.round((neta / capitalPropio) * 1000) / 10 : null,
  };
}

export const MOVIMIENTOS_CAPITAL: Record<
  TipoMovimientoCapital,
  { titulo: string; boton: string; signo: 1 | -1; ayuda: string }
> = {
  aporte: {
    titulo: 'Aporte de capital',
    boton: 'Aportar capital',
    signo: 1,
    ayuda: 'Dinero de tu bolsillo que metes al negocio para prestar.',
  },
  reinversion: {
    titulo: 'Ganancia reinvertida',
    boton: 'Reinvertir ganancias',
    signo: 1,
    ayuda: 'Parte de la ganancia que se queda en el negocio como capital para prestar.',
  },
  retiro_ganancia: {
    titulo: 'Retiro de ganancias',
    boton: 'Retirar ganancias',
    signo: -1,
    ayuda: 'Ganancia que sacas del negocio para ti.',
  },
  retiro_capital: {
    titulo: 'Retiro de capital',
    boton: 'Retirar capital',
    signo: -1,
    ayuda: 'Capital que sacas del negocio. Sólo se puede sacar lo que no está prestado.',
  },
};

/** Lo más que se puede anotar en un movimiento; `null` si no hay tope. */
export function topeMovimiento(tipo: TipoMovimientoCapital, resumen: ResumenCaja): number | null {
  if (tipo === 'aporte') return null;
  if (tipo === 'retiro_capital') return Math.max(0, Math.min(resumen.disponible, resumen.capitalPropio));
  return Math.max(0, resumen.gananciasDisponibles);
}

/** Por qué no se puede anotar el movimiento, o `null` si se puede. */
export function errorMovimiento(
  tipo: TipoMovimientoCapital,
  monto: number | null,
  resumen: ResumenCaja,
  formato: (valor: number) => string
): string | null {
  if (!monto || monto <= 0) return 'Escribe el monto.';
  const tope = topeMovimiento(tipo, resumen);
  if (tope === null || redondearDinero(monto) <= tope) return null;

  if (tipo === 'retiro_capital') {
    return tope <= 0
      ? 'No tienes capital disponible para retirar: lo que hay está prestado.'
      : `Sólo puedes retirar ${formato(tope)}: el resto de tu capital está prestado.`;
  }
  const accion = tipo === 'reinversion' ? 'reinvertir' : 'retirar';
  return tope <= 0
    ? `No tienes ganancias disponibles para ${accion}.`
    : `Sólo tienes ${formato(tope)} de ganancias para ${accion}.`;
}

/** Del más reciente al más antiguo. */
export function ordenarMovimientos(movimientos: MovimientoCapital[]): MovimientoCapital[] {
  return [...movimientos].sort(
    (a, b) => b.fecha.localeCompare(a.fecha) || b.created_at.localeCompare(a.created_at)
  );
}
