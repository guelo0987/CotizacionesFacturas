import React, { useEffect, useRef, useState } from 'react';
import type { DatosTarjeta } from '../utils/tarjetas';
import { TarjetaPago } from './TarjetaPago';
import { descargarArchivo, generarImagenFile } from '../utils/pdfGenerator';
import { construirUrl } from '../utils/whatsapp';
import { useFeedback, mensajeDeError } from './feedback/contexto';
import { Download, Loader2, MessageCircle, X } from 'lucide-react';

interface Props {
  datos: DatosTarjeta;
  onClose: () => void;
}

/**
 * Vista previa de la tarjeta y envío por WhatsApp como imagen.
 *
 * La imagen se crea al abrir, mientras el usuario la mira; así el toque en
 * «Enviar» llama al menú de compartir enseguida. Los teléfonos (sobre todo
 * el iPhone) sólo dejan compartir en respuesta directa a un toque: si antes
 * hubiera que esperar a crear la imagen, el menú no se abriría.
 */
export const CompartirImagenModal: React.FC<Props> = ({ datos, onClose }) => {
  const { error: avisarError, info } = useFeedback();
  const tarjeta = useRef<HTMLDivElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  // Sólo se vuelve a crear la imagen si cambia lo que dice, no en cada render
  const clave = JSON.stringify(datos);

  useEffect(() => {
    let vigente = true;
    (async () => {
      try {
        // Esperar las fuentes y que la tarjeta esté pintada
        await document.fonts?.ready;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        if (!tarjeta.current) return;
        const creado = await generarImagenFile(tarjeta.current, datos.archivo);
        if (vigente) setArchivo(creado);
      } catch (e) {
        if (vigente) avisarError(mensajeDeError(e));
      }
    })();
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, avisarError]);

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [onClose]);

  const enviar = () => {
    if (!archivo) return;
    const datosCompartir: ShareData = { files: [archivo], text: datos.texto };
    if (typeof navigator.share === 'function' && navigator.canShare?.(datosCompartir)) {
      navigator.share(datosCompartir).catch((e) => {
        if (!(e instanceof DOMException && e.name === 'AbortError')) avisarError(mensajeDeError(e));
      });
      return;
    }
    // Computadora: se descarga la imagen y se abre el chat para adjuntarla
    descargarArchivo(archivo);
    window.open(construirUrl(datos.texto, datos.telefono), '_blank', 'noopener,noreferrer');
    info('Descargamos la imagen y abrimos WhatsApp: adjúntala en el chat del cliente.');
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${datos.titulo} por WhatsApp`}
        className="bg-slate-100 rounded-2xl shadow-2xl my-4 w-full max-w-[372px] flex flex-col max-h-[94vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 bg-white rounded-t-2xl border-b border-slate-200">
          <h3 className="font-bold text-slate-900 text-sm">Enviar {datos.titulo.toLowerCase()}</h3>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700" aria-label="Cerrar">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 flex justify-center">
          <div className="rounded-xl overflow-hidden shadow-md">
            <TarjetaPago ref={tarjeta} datos={datos} />
          </div>
        </div>

        <div className="p-3 bg-white rounded-b-2xl border-t border-slate-200 flex gap-2">
          <button
            onClick={() => archivo && descargarArchivo(archivo)}
            disabled={!archivo}
            className="px-3 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            aria-label="Descargar imagen"
            title="Descargar imagen"
          >
            <Download className="w-5 h-5" />
          </button>
          <button
            onClick={enviar}
            disabled={!archivo}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold text-sm"
          >
            {archivo ? (
              <>
                <MessageCircle className="w-5 h-5" /> Enviar por WhatsApp
              </>
            ) : (
              <>
                <Loader2 className="w-5 h-5 animate-spin" /> Preparando imagen…
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
