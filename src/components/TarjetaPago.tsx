import React from 'react';
import type { DatosTarjeta, TonoTarjeta } from '../utils/tarjetas';
import { formatCurrency } from '../utils/sanitizer';

const DESTACADO: Record<TonoTarjeta, { caja: string; etiqueta: string; monto: string }> = {
  verde: { caja: 'bg-emerald-50 border-emerald-300', etiqueta: 'text-emerald-800', monto: 'text-emerald-700' },
  ambar: { caja: 'bg-amber-50 border-amber-300', etiqueta: 'text-amber-800', monto: 'text-amber-700' },
  rojo: { caja: 'bg-red-50 border-red-300', etiqueta: 'text-red-800', monto: 'text-red-700' },
};

/**
 * Recibo o recordatorio como tarjeta, para enviarlo como imagen por
 * WhatsApp. Ancho fijo: la imagen sale igual en cualquier teléfono.
 */
export const TarjetaPago = React.forwardRef<HTMLDivElement, { datos: DatosTarjeta }>(({ datos }, ref) => {
  const tono = DESTACADO[datos.destacado.tono];
  return (
    <div ref={ref} className="w-[320px] bg-white text-slate-900 px-5 py-6 font-sans" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className="text-center space-y-1">
        <div className="text-[15px] font-extrabold uppercase tracking-wide leading-tight">{datos.negocio}</div>
        <div className="text-[22px] font-black uppercase leading-tight">{datos.titulo}</div>
        <div className="text-[12px] text-slate-400 break-words">Nº {datos.numero}</div>
      </div>

      <div className="my-4 border-t border-slate-200" />

      <dl className="space-y-2 text-[13px]">
        {datos.filas.map((f) => (
          <div key={f.etiqueta} className="flex justify-between gap-3">
            <dt className="text-slate-500 shrink-0">{f.etiqueta}</dt>
            <dd className="font-semibold text-right break-words min-w-0">{f.valor}</dd>
          </div>
        ))}
      </dl>

      <div className={`mt-4 rounded-xl border px-4 py-3 text-center ${tono.caja}`}>
        <div className={`text-[12px] font-bold uppercase tracking-wider ${tono.etiqueta}`}>{datos.destacado.etiqueta}</div>
        <div className={`text-[30px] font-black tabular-nums leading-tight ${tono.monto}`}>
          {formatCurrency(datos.destacado.monto)}
        </div>
      </div>

      {datos.progreso ? (
        <div className="mt-3 flex justify-between text-[13px]">
          <span className="text-slate-600">{datos.progreso.etiqueta}</span>
          <span className="font-bold">{datos.progreso.valor}</span>
        </div>
      ) : null}

      {datos.saldo ? (
        datos.saldo.saldado ? (
          <div className="mt-3 rounded-xl bg-emerald-600 text-white px-4 py-3 text-center text-[15px] font-black uppercase">
            Préstamo saldado
          </div>
        ) : (
          <div className="mt-3 rounded-r-xl bg-sky-50 border-l-4 border-sky-700 px-4 py-2.5">
            <div className="text-[13px] font-semibold text-sky-900">{datos.saldo.etiqueta}</div>
            <div className="text-[22px] font-black text-sky-900 tabular-nums">{formatCurrency(datos.saldo.monto)}</div>
          </div>
        )
      ) : null}

      {datos.nota ? (
        <div className="mt-3 text-[13px]">
          <div className="font-semibold text-slate-600">Notas</div>
          <div className="text-slate-800">{datos.nota}</div>
        </div>
      ) : null}

      <div className="mt-4 pt-3 border-t border-slate-200 text-center text-[11px] text-slate-400">{datos.pie}</div>
    </div>
  );
});
TarjetaPago.displayName = 'TarjetaPago';
