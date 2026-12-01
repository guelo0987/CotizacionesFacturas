import React from 'react';
import type { Indicadores } from '../utils/indicadores';
import { formatCurrency } from '../utils/sanitizer';
import { TrendingUp, Users } from 'lucide-react';

const pct = (valor: number | null) => (valor === null ? '—' : `${valor.toFixed(1)}%`);

/** Color de la tasa de recuperación: verde si casi todo lo vencido entró. */
function tonoRecuperacion(tasa: number | null): { pill: string; barra: string } {
  if (tasa === null) return { pill: 'border-slate-300 text-slate-600', barra: 'bg-slate-300' };
  if (tasa >= 90) return { pill: 'border-emerald-400 text-emerald-700 bg-emerald-50', barra: 'bg-emerald-500' };
  if (tasa >= 70) return { pill: 'border-amber-400 text-amber-800 bg-amber-50', barra: 'bg-amber-500' };
  return { pill: 'border-red-400 text-red-700 bg-red-50', barra: 'bg-red-500' };
}

const Indicador: React.FC<{
  titulo: string;
  valor: string;
  pill?: string;
  detalle?: string;
  children?: React.ReactNode;
}> = ({ titulo, valor, pill = 'border-slate-300 text-slate-800 bg-white', detalle, children }) => (
  <div className="bg-slate-50 rounded-xl p-3.5 space-y-2">
    <div className="flex items-center justify-between gap-3">
      <span className="font-semibold text-slate-800">{titulo}</span>
      <span className={`shrink-0 px-3 py-0.5 rounded-full border text-sm font-bold tabular-nums ${pill}`}>{valor}</span>
    </div>
    {children}
    {detalle ? <p className="text-xs text-slate-500">{detalle}</p> : null}
  </div>
);

type Tono = 'normal' | 'verde' | 'azul' | 'rojo' | 'gris';
const TONOS: Record<Tono, string> = {
  normal: 'text-slate-900',
  verde: 'text-emerald-600',
  azul: 'text-sky-600',
  rojo: 'text-red-600',
  gris: 'text-slate-500',
};

const Columna: React.FC<{ titulo: string; filas: [string, number, Tono][] }> = ({ titulo, filas }) => (
  <div className="min-w-0">
    <div className="font-bold text-slate-900 text-sm mb-1.5 text-center">{titulo}</div>
    <dl className="space-y-1">
      {filas.map(([etiqueta, valor, tono]) => (
        <div key={etiqueta} className="flex items-baseline justify-between gap-1 text-xs">
          <dt className="text-slate-600 truncate">{etiqueta}</dt>
          <dd className={`font-bold tabular-nums ${TONOS[tono]}`}>{valor}</dd>
        </div>
      ))}
    </dl>
  </div>
);

/**
 * Indicadores clave y conteo de clientes, préstamos y cuotas: lo primero
 * que se ve al abrir la aplicación.
 */
export const IndicadoresPanel: React.FC<{ indicadores: Indicadores }> = ({ indicadores: ind }) => {
  const tono = tonoRecuperacion(ind.recuperacion.tasa);
  const ancho = Math.max(0, Math.min(100, ind.recuperacion.tasa ?? 0));

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-emerald-600" /> Indicadores clave
        </h2>

        <Indicador
          titulo="Tasa de recuperación"
          valor={pct(ind.recuperacion.tasa)}
          pill={tono.pill}
          detalle={
            ind.recuperacion.vencido > 0
              ? `Cobrado ${formatCurrency(ind.recuperacion.cobrado)} de ${formatCurrency(ind.recuperacion.vencido)} ya vencido`
              : 'Todavía no vence ninguna cuota'
          }
        >
          <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden" aria-hidden="true">
            <div className={`h-full rounded-full ${tono.barra}`} style={{ width: `${ancho}%` }} />
          </div>
        </Indicador>

        <Indicador
          titulo="Margen de ganancia"
          valor={pct(ind.margen.tasa)}
          detalle={`Sobre capital prestado: ${formatCurrency(ind.margen.capital)}`}
        />

        <Indicador
          titulo="Interés promedio"
          valor={pct(ind.interesPromedio.tasa)}
          detalle={`Promedio de ${ind.interesPromedio.prestamos} ${ind.interesPromedio.prestamos === 1 ? 'préstamo' : 'préstamos'}`}
        />
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Users className="w-5 h-5 text-emerald-600" /> Clientes y préstamos
        </h2>
        <div className="grid grid-cols-3 gap-3 sm:gap-6">
          <Columna
            titulo="Clientes"
            filas={[
              ['Total', ind.clientes.total, 'normal'],
              ['Activos', ind.clientes.activos, 'verde'],
              ['Inactivos', ind.clientes.inactivos, 'gris'],
            ]}
          />
          <Columna
            titulo="Préstamos"
            filas={[
              ['Total', ind.prestamos.total, 'normal'],
              ['Activos', ind.prestamos.activos, 'verde'],
              ['Completados', ind.prestamos.completados, 'azul'],
              ['Vencidos', ind.prestamos.vencidos, 'rojo'],
            ]}
          />
          <Columna
            titulo="Cuotas"
            filas={[
              ['Total', ind.cuotas.total, 'normal'],
              ['Pagadas', ind.cuotas.pagadas, 'verde'],
              ['Pendientes', ind.cuotas.pendientes, 'azul'],
              ['Vencidas', ind.cuotas.vencidas, 'rojo'],
            ]}
          />
        </div>
      </section>
    </div>
  );
};
