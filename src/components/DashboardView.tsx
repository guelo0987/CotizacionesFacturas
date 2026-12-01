import React, { useMemo } from 'react';
import type { AppState, TabType } from '../types';
import type { SolicitudApertura } from '../App';
import { formatCurrency, hoyLocal } from '../utils/sanitizer';
import { calcularCuadre } from '../utils/cuadre';
import { calcularIndicadores } from '../utils/indicadores';
import { IndicadoresPanel } from './IndicadoresPanel';
import { PlusCircle, ArrowRight, AlertTriangle, Calculator } from 'lucide-react';

interface DashboardViewProps {
  state: AppState;
  onNavigateTab: (tab: TabType) => void;
  onAbrirFormulario: (destino: SolicitudApertura['destino']) => void;
  onAbrirCuadre: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  onNavigateTab,
  onAbrirFormulario,
  onAbrirCuadre,
}) => {
  // Lo recogido hoy, a la vista nada más abrir la aplicación
  const hoy = useMemo(() => calcularCuadre(state, hoyLocal()), [state]);
  const indicadores = useMemo(
    () => calcularIndicadores({ clientes: state.clientes, prestamos: state.prestamos }, hoyLocal()),
    [state.clientes, state.prestamos]
  );

  const metricas = useMemo(() => {
    // El estado 'atrasada' lo asigna el servidor al cargar la aplicación.
    // Antes nadie lo asignaba nunca y este contador se quedaba en cero.
    let cuotasAtrasadas = 0;
    let montoAtrasado = 0;
    state.prestamos.forEach((p) => {
      p.cuotas?.forEach((c) => {
        if (c.estado === 'atrasada') {
          cuotasAtrasadas++;
          montoAtrasado += Math.max(0, c.monto - (c.monto_pagado || 0));
        }
      });
    });

    return { cuotasAtrasadas, montoAtrasado };
  }, [state.prestamos]);

  const acciones: { etiqueta: string; destino: SolicitudApertura['destino'] }[] = [
    { etiqueta: 'Cotización', destino: 'cotizacion' },
    { etiqueta: 'Factura', destino: 'factura' },
    { etiqueta: 'Préstamo', destino: 'prestamo' },
    { etiqueta: 'Cliente', destino: 'cliente' },
  ];

  return (
    <div className="space-y-4 pb-12 font-sans">
      {/* Lo primero: cómo va el negocio */}
      <div className="tour-dashboard-hero">
        <IndicadoresPanel indicadores={indicadores} />
      </div>

      <button
        onClick={onAbrirCuadre}
        className="w-full text-left bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl p-5 flex items-center gap-4 transition-colors shadow-sm"
      >
        <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
          <Calculator className="w-6 h-6" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-100">Recogido hoy</p>
          <p className="text-2xl font-black tabular-nums">{formatCurrency(hoy.entradas.total)}</p>
          <p className="text-xs text-emerald-100">
            {hoy.cobros} {hoy.cobros === 1 ? 'cobro' : 'cobros'}
            {hoy.salidas.total > 0 ? ` · salidas ${formatCurrency(hoy.salidas.total)}` : ''} · ver cuadre del día
          </p>
        </div>
        <ArrowRight className="w-5 h-5 shrink-0" />
      </button>

      {/* Aviso de morosidad: sólo aparece cuando hay algo que atender */}
      {metricas.cuotasAtrasadas > 0 ? (
        <button
          onClick={() => onNavigateTab('prestamos')}
          className="w-full text-left bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3 hover:bg-amber-100 transition-colors"
        >
          <div className="w-11 h-11 rounded-xl bg-white border border-amber-200 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-amber-600" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-bold text-amber-900">
              {metricas.cuotasAtrasadas}{' '}
              {metricas.cuotasAtrasadas === 1 ? 'cuota atrasada' : 'cuotas atrasadas'}
            </p>
            <p className="text-xs text-amber-800">
              {formatCurrency(metricas.montoAtrasado)} pendientes de cobro vencido.
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-amber-700 shrink-0" />
        </button>
      ) : null}

      <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-sm space-y-4">
        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest font-heading">
          Acciones rápidas
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {acciones.map((accion) => (
            <button
              key={accion.destino}
              onClick={() => onAbrirFormulario(accion.destino)}
              className="flex flex-col items-center justify-center gap-2 p-4 rounded-2xl bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-800 hover:text-emerald-900 transition-all text-xs font-bold shadow-xs hover:scale-[1.02]"
            >
              <PlusCircle className="w-5 h-5 text-emerald-600" />
              <span>+ {accion.etiqueta}</span>
            </button>
          ))}
        </div>
      </div>

    </div>
  );
};
