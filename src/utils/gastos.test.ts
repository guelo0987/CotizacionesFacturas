import { describe, expect, it } from 'vitest';
import { etiquetaPeriodo, gastosEnRango, rangoPeriodo, resumirGastos, tituloGasto } from './gastos';
import type { Gasto } from '../types';

const g = (
  id: string,
  fecha: string,
  monto: number,
  categoria: Gasto['categoria'] = 'otro',
  descripcion = ''
): Gasto => ({ id, fecha, monto, categoria, descripcion, metodo: 'efectivo', created_at: `${fecha}T12:00:00Z` });

const HOY = '2026-12-19';
const gastos = [
  g('a', '2026-12-19', 500, 'transporte'),
  g('b', '2026-12-15', 8000, 'materiales', 'Tubos PVC'),
  g('c', '2026-12-13', 300, 'transporte'),
  g('d', '2026-12-01', 200, 'comida'),
  g('e', '2026-11-30', 1000, 'alquiler'),
];

describe('periodos de gastos', () => {
  it('hoy, últimos 7 días y este mes', () => {
    expect(rangoPeriodo('hoy', HOY)).toEqual({ desde: HOY, hasta: HOY });
    expect(rangoPeriodo('semana', HOY)).toEqual({ desde: '2026-12-13', hasta: HOY });
    expect(rangoPeriodo('mes', HOY)).toEqual({ desde: '2026-12-01', hasta: HOY });
    expect(rangoPeriodo('semana', '2026-03-03')).toEqual({ desde: '2026-02-25', hasta: '2026-03-03' });
  });

  it('el personalizado se ordena solo', () => {
    expect(rangoPeriodo('personalizado', HOY, { desde: '2026-12-10', hasta: '2026-11-01' })).toEqual({
      desde: '2026-11-01',
      hasta: '2026-12-10',
    });
    expect(etiquetaPeriodo('personalizado', { desde: '2026-11-01', hasta: '2026-12-10' })).toBe(
      'Del 01/11/2026 al 10/12/2026'
    );
  });
});

describe('resumen de gastos', () => {
  it('suma el periodo, el total y reparte por categoría', () => {
    const r = resumirGastos(gastos, rangoPeriodo('mes', HOY));
    expect(r.periodo).toBe(9000);
    expect(r.total).toBe(10000);
    expect(r.cantidad).toBe(4);
    expect(r.porCategoria).toEqual([
      { categoria: 'materiales', total: 8000, porcentaje: 89 },
      { categoria: 'transporte', total: 800, porcentaje: 9 },
      { categoria: 'comida', total: 200, porcentaje: 2 },
    ]);
  });

  it('lista del más reciente al más antiguo', () => {
    expect(gastosEnRango(gastos, rangoPeriodo('semana', HOY)).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });

  it('el título es lo escrito o la categoría', () => {
    expect(tituloGasto(gastos[1])).toBe('Tubos PVC');
    expect(tituloGasto(gastos[4])).toBe('Alquiler');
  });
});
