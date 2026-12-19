import { useCallback, useEffect, useMemo, useState, lazy, Suspense } from 'react';
import type { Session } from '@supabase/supabase-js';
import type {
  AppState,
  BusinessSettings,
  Cliente,
  Cotizacion,
  Factura,
  Gasto,
  LadoCedula,
  LineaDocumento,
  MetodoCobro,
  MetodoPago,
  ModoMora,
  MovimientoCapital,
  MovimientoCredito,
  Pago,
  Prestamo,
  Servicio,
  TabType,
} from './types';
import { ESTADO_VACIO, guardarCache, leerCache, limpiarCache } from './services/store';
import { configuracionCompleta, getSupabaseClient } from './services/supabaseClient';
import { supabaseDataService } from './services/supabaseDataService';
import { calcularPrestamo, modalidadSegura } from './utils/calculos';
import { formatCurrency, hoyLocal } from './utils/sanitizer';
import { avisosUrgentes, clientesPorCobrar } from './utils/cobros';
import { reducirFoto } from './utils/imagen';
import { useFeedback, mensajeDeError } from './components/feedback/contexto';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { DashboardView } from './components/DashboardView';
import { ClientsView } from './components/ClientsView';
import { DocumentsView } from './components/DocumentsView';
import { LoansView } from './components/LoansView';
import { SettingsModal } from './components/SettingsModal';
import { LoginView } from './components/LoginView';
import { OnboardingView } from './components/OnboardingView';
import { ConfiguracionFaltanteView } from './components/ConfiguracionFaltanteView';
import { TutorialModal } from './components/TutorialModal';
import { ReportesModal } from './components/ReportesModal';
import { CobrosPanel } from './components/CobrosPanel';
import { CajaView } from './components/caja/CajaView';
import { MOVIMIENTOS_CAPITAL } from './utils/caja';

const PdfModal = lazy(() =>
  import('./components/PdfModal').then((module) => ({ default: module.PdfModal }))
);

// Diferido como las demás vistas previas: arrastra la librería de PDF
const CuadreModal = lazy(() =>
  import('./components/CuadreModal').then((module) => ({ default: module.CuadreModal }))
);

/** Señal para que una vista abra su formulario de alta al llegar desde el panel. */
export interface SolicitudApertura {
  destino: 'cotizacion' | 'factura' | 'prestamo' | 'cliente' | 'ver-prestamo';
  /** Con `ver-prestamo`: cuál abrir. */
  prestamoId?: string;
  nonce: number;
}

type EstadoSesion = 'cargando' | 'anonimo' | 'sin-organizacion' | 'listo';

/** El pago más reciente de una lista, por instante. */
function ultimoPago(pagos: Pago[] | undefined): Pago | undefined {
  return [...(pagos ?? [])].sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha))[0];
}

export function App() {
  const { exito, error: avisarError, confirmar } = useFeedback();

  const [state, setState] = useState<AppState>(ESTADO_VACIO);
  const [activeTab, setActiveTab] = useState<TabType>('inicio');
  const [estadoSesion, setEstadoSesion] = useState<EstadoSesion>(
    configuracionCompleta ? 'cargando' : 'anonimo'
  );
  const [sesion, setSesion] = useState<Session | null>(null);
  const [organizacionId, setOrganizacionId] = useState<string | null>(null);
  const [cargandoDatos, setCargandoDatos] = useState(false);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);
  const [isReportesOpen, setIsReportesOpen] = useState(false);
  const [isCuadreOpen, setIsCuadreOpen] = useState(false);
  const [isCobrosOpen, setIsCobrosOpen] = useState(false);
  const [solicitud, setSolicitud] = useState<SolicitudApertura | null>(null);
  const [pdfPreviewData, setPdfPreviewData] = useState<{
    type: 'cotizacion' | 'factura';
    doc: Cotizacion | Factura;
  } | null>(null);

  // -------------------------------------------------------------------
  // Sesión
  // -------------------------------------------------------------------
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setSesion(data.session);
      if (!data.session) setEstadoSesion('anonimo');
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((evento, nuevaSesion) => {
      setSesion(nuevaSesion);
      if (evento === 'SIGNED_OUT' || !nuevaSesion) {
        setEstadoSesion('anonimo');
        setOrganizacionId(null);
        setState(ESTADO_VACIO);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Las cargas dependen del usuario, no del objeto de sesión: Supabase lo
  // renueva con cada token nuevo (a los pocos minutos de abrir la app), y
  // eso disparaba una recarga completa que pisaba lo recién guardado —un
  // cliente creado justo entonces desaparecía de la pantalla—.
  const usuarioId = sesion?.user?.id ?? null;

  // Resolver la organización del usuario autenticado
  useEffect(() => {
    if (!usuarioId) return;

    let vigente = true;
    (async () => {
      try {
        const perfil = await supabaseDataService.obtenerPerfil();
        if (!vigente) return;

        if (!perfil) {
          setEstadoSesion('sin-organizacion');
          return;
        }
        setOrganizacionId(perfil.organizacion_id);
        setEstadoSesion('listo');
      } catch (e) {
        if (!vigente) return;
        avisarError(mensajeDeError(e));
        setEstadoSesion('sin-organizacion');
      }
    })();

    return () => {
      vigente = false;
    };
  }, [usuarioId, avisarError]);

  // -------------------------------------------------------------------
  // Carga de datos
  // -------------------------------------------------------------------
  const recargarTodo = useCallback(
    async (mostrarCargando = true) => {
      if (!usuarioId) return;
      if (mostrarCargando) setCargandoDatos(true);

      try {
        // Antes de leer: marcar cuotas vencidas y vencer cotizaciones caducadas.
        // Sin esto el contador de atrasos del panel se quedaba siempre en cero.
        await supabaseDataService.actualizarAtrasos();

        const [
          config,
          clientes,
          servicios,
          cotizaciones,
          facturas,
          prestamos,
          pagos,
          movimientosCredito,
          movimientosCapital,
          gastos,
        ] = await Promise.all([
          supabaseDataService.fetchConfiguracion(),
          supabaseDataService.fetchClientes(),
          supabaseDataService.fetchServicios(),
          supabaseDataService.fetchCotizaciones(),
          supabaseDataService.fetchFacturas(),
          supabaseDataService.fetchPrestamos(),
          supabaseDataService.fetchPagos(),
          supabaseDataService.fetchMovimientosCredito(),
          supabaseDataService.fetchMovimientosCapital(),
          supabaseDataService.fetchGastos(),
        ]);

        // Se confía en lo que devuelve el servidor. El patrón anterior
        // (`datos.length > 0 ? datos : anterior`) resucitaba registros ya
        // borrados y mezclaba los datos de sesiones distintas.
        setState((prev) => ({
          settings: config ?? prev.settings,
          clientes,
          servicios,
          cotizaciones,
          facturas,
          prestamos,
          pagos,
          movimientosCredito,
          movimientosCapital,
          gastos,
        }));
      } catch (e) {
        avisarError(mensajeDeError(e));
      } finally {
        if (mostrarCargando) setCargandoDatos(false);
      }
    },
    [usuarioId, avisarError]
  );

  useEffect(() => {
    if (estadoSesion !== 'listo' || !usuarioId) return;

    // Pintar de inmediato lo que haya en caché mientras llega el servidor
    const cache = leerCache(usuarioId);
    if (cache) setState(cache);

    void recargarTodo(!cache);
  }, [estadoSesion, usuarioId, recargarTodo]);

  // Caché local (sólo lectura rápida; la fuente de verdad es el servidor)
  useEffect(() => {
    if (estadoSesion !== 'listo' || !usuarioId) return;
    guardarCache(usuarioId, state);
  }, [state, estadoSesion, usuarioId]);

  /**
   * Vuelve a leer el libro de saldo a favor de un cliente tras una operación
   * que pudo tocarlo: un cobro con excedente o con saldo usado, o el borrado
   * de un documento, que anula sus movimientos.
   */
  const refrescarCredito = useCallback(async (clienteId: string | null | undefined) => {
    if (!clienteId) return;
    try {
      const propios = await supabaseDataService.fetchMovimientosCredito(clienteId);
      setState((prev) => ({
        ...prev,
        movimientosCredito: [
          ...prev.movimientosCredito.filter((m) => m.cliente_id !== clienteId),
          ...propios,
        ],
      }));
    } catch (e) {
      avisarError(mensajeDeError(e));
    }
  }, [avisarError]);

  /** Si un préstamo o una factura tiene movimientos de saldo a favor. */
  const tocaCredito = ({ prestamoId, facturaId }: { prestamoId?: string; facturaId?: string }) =>
    state.movimientosCredito.some(
      (m) => (prestamoId && m.prestamo_id === prestamoId) || (facturaId && m.factura_id === facturaId)
    );

  const clienteMap = useMemo(() => {
    const map = new Map<string, Cliente>();
    state.clientes.forEach((c) => map.set(c.id, c));
    return map;
  }, [state.clientes]);

  // -------------------------------------------------------------------
  // Sesión: entrada y salida
  // -------------------------------------------------------------------
  const handleLogout = async () => {
    const supabase = getSupabaseClient();
    const userId = sesion?.user?.id;
    try {
      // Sólo este dispositivo: salir en una computadora no debe sacar al
      // usuario del teléfono donde está cobrando.
      await supabase?.auth.signOut({ scope: 'local' });
    } catch (e) {
      avisarError(mensajeDeError(e));
    }
    limpiarCache(userId);
    setState(ESTADO_VACIO);
    setOrganizacionId(null);
    setActiveTab('inicio');
    setEstadoSesion('anonimo');
  };

  const handleOrganizacionCreada = async () => {
    try {
      const perfil = await supabaseDataService.obtenerPerfil();
      if (perfil) {
        setOrganizacionId(perfil.organizacion_id);
        setEstadoSesion('listo');
        exito('¡Tu negocio quedó registrado! Ya puedes empezar.');
      }
    } catch (e) {
      avisarError(mensajeDeError(e));
    }
  };

  // -------------------------------------------------------------------
  // Clientes
  // -------------------------------------------------------------------
  const handleAddCliente = async (datos: Omit<Cliente, 'id' | 'created_at' | 'activo'>) => {
    const creado = await supabaseDataService.createCliente(datos);
    setState((prev) => ({
      ...prev,
      clientes: [...prev.clientes, creado].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    }));
    exito(`Cliente "${creado.nombre}" creado.`);
  };

  const handleUpdateCliente = async (cliente: Cliente) => {
    const actualizado = await supabaseDataService.updateCliente(cliente.id, cliente);
    setState((prev) => ({
      ...prev,
      clientes: prev.clientes
        .map((c) => (c.id === actualizado.id ? actualizado : c))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    }));
    exito('Cliente actualizado.');
  };

  /** Sólo la calificación: una ficha abierta desde antes no pisa lo demás. */
  const handleCalificarCliente = async (cliente: Cliente, calificacion: number | null) => {
    const actualizado = await supabaseDataService.updateCliente(cliente.id, { calificacion });
    reemplazarCliente(actualizado);
    exito(calificacion === null ? 'Calificación quitada.' : 'Calificación guardada.');
  };

  // -------------------------------------------------------------------
  // Mi Caja y gastos
  // -------------------------------------------------------------------
  const handleCrearMovimientoCapital = async (
    movimiento: Pick<MovimientoCapital, 'tipo' | 'monto' | 'fecha' | 'nota'>
  ) => {
    const creado = await supabaseDataService.crearMovimientoCapital(movimiento);
    setState((prev) => ({ ...prev, movimientosCapital: [...prev.movimientosCapital, creado] }));
    exito(`${MOVIMIENTOS_CAPITAL[creado.tipo].titulo} guardado.`);
  };

  const handleBorrarMovimientoCapital = async (movimiento: MovimientoCapital) => {
    await supabaseDataService.borrarMovimientoCapital(movimiento.id);
    setState((prev) => ({
      ...prev,
      movimientosCapital: prev.movimientosCapital.filter((m) => m.id !== movimiento.id),
    }));
    exito('Movimiento borrado.');
  };

  const handleGuardarGasto = async (
    gasto: Pick<Gasto, 'categoria' | 'descripcion' | 'monto' | 'fecha' | 'metodo'>,
    id?: string
  ) => {
    const guardado = await supabaseDataService.guardarGasto(gasto, id);
    setState((prev) => ({
      ...prev,
      gastos: id ? prev.gastos.map((g) => (g.id === id ? guardado : g)) : [...prev.gastos, guardado],
    }));
    exito(id ? 'Gasto actualizado.' : 'Gasto guardado.');
  };

  const handleBorrarGasto = async (gasto: Gasto) => {
    await supabaseDataService.borrarGasto(gasto.id);
    setState((prev) => ({ ...prev, gastos: prev.gastos.filter((g) => g.id !== gasto.id) }));
    exito('Gasto borrado.');
  };

  const reemplazarCliente = (actualizado: Cliente) =>
    setState((prev) => ({
      ...prev,
      clientes: prev.clientes.map((c) => (c.id === actualizado.id ? actualizado : c)),
    }));

  const handleSubirFoto = async (cliente: Cliente, lado: LadoCedula, archivo: File) => {
    if (!organizacionId) throw new Error('No se pudo identificar tu negocio.');
    // Se reduce en el teléfono: sube en segundos aunque sea con datos
    const foto = await reducirFoto(archivo);
    reemplazarCliente(await supabaseDataService.subirFotoCliente(organizacionId, cliente, lado, foto));
    exito('Foto guardada.');
  };

  const handleQuitarFoto = async (cliente: Cliente, lado: LadoCedula) => {
    reemplazarCliente(await supabaseDataService.quitarFotoCliente(cliente, lado));
    exito('Foto quitada.');
  };

  const handleDeleteCliente = async (id: string) => {
    const cliente = clienteMap.get(id);
    const historial = await supabaseDataService.contarHistorialCliente(id);

    // Ese dinero es del cliente: primero se usa o se le devuelve
    if (historial.saldo_a_favor !== 0) {
      avisarError(
        `${cliente?.nombre ?? 'El cliente'} tiene ${formatCurrency(historial.saldo_a_favor)} de saldo a favor. ` +
          'Úsalo en una deuda o devuélveselo desde su ficha antes de eliminarlo.'
      );
      return;
    }

    const total =
      historial.cotizaciones + historial.facturas + historial.prestamos + historial.movimientos_credito;

    const confirmado = await confirmar({
      titulo: total > 0 ? 'Este cliente tiene historial' : 'Eliminar cliente',
      mensaje:
        total > 0
          ? `${cliente?.nombre ?? 'El cliente'} se desactivará para conservar su historial fiscal. Dejará de aparecer en los listados, pero sus documentos se mantienen.`
          : `¿Eliminar a ${cliente?.nombre ?? 'este cliente'}? Esta acción no se puede deshacer.`,
      detalle:
        total > 0
          ? `Documentos vinculados:\n· ${historial.cotizaciones} cotizaciones\n· ${historial.facturas} facturas\n· ${historial.prestamos} préstamos` +
            (historial.movimientos_credito > 0
              ? `\n· ${historial.movimientos_credito} movimientos de saldo a favor`
              : '')
          : undefined,
      textoConfirmar: total > 0 ? 'Desactivar' : 'Eliminar',
      peligroso: true,
    });

    if (!confirmado) return;

    const resultado = await supabaseDataService.deleteCliente(id);
    if (resultado === 'eliminado') {
      // Borrado del todo: sus fotos ya no le sirven a nadie. Si fallara,
      // el cliente ya está borrado y no se le avisa de algo que no puede arreglar.
      await supabaseDataService
        .borrarFotos([cliente?.foto_cedula_frente, cliente?.foto_cedula_detras])
        .catch(() => undefined);
      setState((prev) => ({ ...prev, clientes: prev.clientes.filter((c) => c.id !== id) }));
      exito('Cliente eliminado.');
    } else {
      setState((prev) => ({
        ...prev,
        clientes: prev.clientes.map((c) => (c.id === id ? { ...c, activo: false } : c)),
      }));
      exito('Cliente desactivado. Su historial se conserva.');
    }
  };

  // -------------------------------------------------------------------
  // Servicios
  // -------------------------------------------------------------------
  const handleAddServicio = async (datos: Omit<Servicio, 'id' | 'created_at'>) => {
    const creado = await supabaseDataService.createServicio(datos);
    setState((prev) => ({
      ...prev,
      servicios: [...prev.servicios, creado].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    }));
    exito(`Servicio "${creado.nombre}" creado.`);
  };

  const handleUpdateServicio = async (servicio: Servicio) => {
    const actualizado = await supabaseDataService.updateServicio(servicio.id, servicio);
    setState((prev) => ({
      ...prev,
      servicios: prev.servicios.map((s) => (s.id === actualizado.id ? actualizado : s)),
    }));
  };

  const handleDeleteServicio = async (id: string) => {
    const servicio = state.servicios.find((s) => s.id === id);
    const confirmado = await confirmar({
      titulo: 'Eliminar servicio',
      mensaje: `¿Eliminar "${servicio?.nombre ?? 'este servicio'}" del catálogo? Los documentos ya emitidos no se modifican.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (!confirmado) return;

    await supabaseDataService.deleteServicio(id);
    setState((prev) => ({ ...prev, servicios: prev.servicios.filter((s) => s.id !== id) }));
    exito('Servicio eliminado.');
  };

  // -------------------------------------------------------------------
  // Cotizaciones
  // -------------------------------------------------------------------
  const handleGuardarCotizacion = async (
    datos: Partial<Cotizacion> & { cliente_id: string },
    items: LineaDocumento[]
  ) => {
    const guardada = await supabaseDataService.guardarCotizacion(datos, items);
    setState((prev) => {
      const existe = prev.cotizaciones.some((c) => c.id === guardada.id);
      return {
        ...prev,
        cotizaciones: existe
          ? prev.cotizaciones.map((c) => (c.id === guardada.id ? guardada : c))
          : [guardada, ...prev.cotizaciones],
      };
    });
    exito(datos.id ? `Cotización ${guardada.numero} actualizada.` : `Cotización ${guardada.numero} creada.`);
  };

  const handleDeleteCotizacion = async (cot: Cotizacion) => {
    const confirmado = await confirmar({
      titulo: 'Eliminar cotización',
      mensaje: `¿Eliminar la cotización ${cot.numero}? Se borrarán también sus líneas de detalle.`,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (!confirmado) return;

    await supabaseDataService.deleteCotizacion(cot.id);
    setState((prev) => ({
      ...prev,
      cotizaciones: prev.cotizaciones.filter((c) => c.id !== cot.id),
    }));
    exito('Cotización eliminada.');
  };

  const handleConvertirEnFactura = async (cot: Cotizacion) => {
    const confirmado = await confirmar({
      titulo: 'Convertir en factura',
      mensaje: `Se creará una factura con las mismas líneas de ${cot.numero} y la cotización quedará marcada como aceptada.`,
      textoConfirmar: 'Convertir',
    });
    if (!confirmado) return;

    const factura = await supabaseDataService.convertirEnFactura(cot.id);
    setState((prev) => ({
      ...prev,
      facturas: [factura, ...prev.facturas],
      cotizaciones: prev.cotizaciones.map((c) =>
        c.id === cot.id ? { ...c, estado: 'aceptada' as const } : c
      ),
    }));
    exito(`Factura ${factura.numero} creada desde ${cot.numero}.`);
  };

  // -------------------------------------------------------------------
  // Facturas y pagos
  // -------------------------------------------------------------------
  const handleGuardarFactura = async (
    datos: Partial<Factura> & { cliente_id: string },
    items: LineaDocumento[]
  ) => {
    const guardada = await supabaseDataService.guardarFactura(datos, items);
    setState((prev) => {
      const existe = prev.facturas.some((f) => f.id === guardada.id);
      return {
        ...prev,
        facturas: existe
          ? prev.facturas.map((f) => (f.id === guardada.id ? guardada : f))
          : [guardada, ...prev.facturas],
      };
    });
    exito(datos.id ? `Factura ${guardada.numero} actualizada.` : `Factura ${guardada.numero} creada.`);
  };

  const handleDeleteFactura = async (fac: Factura) => {
    const confirmado = await confirmar({
      titulo: 'Eliminar factura',
      mensaje: `¿Eliminar la factura ${fac.numero}?`,
      detalle:
        fac.monto_pagado > 0
          ? 'Atención: esta factura tiene pagos registrados. Al eliminarla se borra también el registro de esos cobros.' +
            (tocaCredito({ facturaId: fac.id })
              ? ' El saldo a favor que se usó en ella vuelve al cliente y el que generó se anula.'
              : '')
          : undefined,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (!confirmado) return;

    await supabaseDataService.deleteFactura(fac.id);
    setState((prev) => ({
      ...prev,
      facturas: prev.facturas.filter((f) => f.id !== fac.id),
      pagos: prev.pagos.filter((p) => p.factura_id !== fac.id),
    }));
    await refrescarCredito(fac.cliente_id);
    exito('Factura eliminada.');
  };

  const handleRegistrarPagoFactura = async (datos: {
    factura_id: string;
    monto: number;
    metodo: MetodoPago;
    referencia?: string;
    credito?: number;
  }) => {
    const actualizada = await supabaseDataService.registrarPagoFactura(
      datos.factura_id,
      datos.monto,
      datos.metodo,
      datos.referencia,
      datos.credito ?? 0
    );

    setState((prev) => ({
      ...prev,
      facturas: prev.facturas.map((f) => (f.id === actualizada.id ? actualizada : f)),
      pagos: [...(actualizada.pagos ?? []), ...prev.pagos.filter((p) => p.factura_id !== actualizada.id)],
    }));
    await refrescarCredito(actualizada.cliente_id);

    const excedente = ultimoPago(actualizada.pagos)?.excedente ?? 0;
    exito(
      (actualizada.saldo_pendiente <= 0
        ? `Factura ${actualizada.numero} saldada por completo.`
        : `Pago registrado. Queda pendiente ${formatCurrency(actualizada.saldo_pendiente)}.`) +
        (excedente > 0 ? ` Quedan ${formatCurrency(excedente)} a favor del cliente.` : '')
    );
  };

  // -------------------------------------------------------------------
  // Préstamos
  // -------------------------------------------------------------------
  const handleGuardarPrestamo = async (datos: Partial<Prestamo> & { cliente_id: string }) => {
    const guardado = await supabaseDataService.guardarPrestamo(datos);
    setState((prev) => {
      const existe = prev.prestamos.some((p) => p.id === guardado.id);
      return {
        ...prev,
        prestamos: existe
          ? prev.prestamos.map((p) => (p.id === guardado.id ? guardado : p))
          : [guardado, ...prev.prestamos],
      };
    });

    // Red de seguridad: si la base de datos todavía no tiene la migración
    // del interés por periodo, guardaría un interés distinto al que se
    // mostró en pantalla. Mejor decirlo que dejar pasar un préstamo con
    // números que no cuadran.
    const esperado = calcularPrestamo(
      Number(datos.monto_prestado) || 0,
      Number(datos.tasa_interes) || 0,
      Number(datos.num_cuotas) || 1,
      modalidadSegura(datos.modalidad_interes)
    ).interesTotal;

    // A rédito el interés va sumando un periodo tras otro (y uno con fecha
    // pasada ya nace con varios): no hay un total que comparar.
    if (guardado.modalidad_interes !== 'redito' && Math.abs(Number(guardado.interes_total) - esperado) > 0.01) {
      avisarError(
        `El préstamo se guardó, pero el servidor calculó ${formatCurrency(
          guardado.interes_total
        )} de interés en vez de ${formatCurrency(esperado)}. ` +
          'Falta aplicar la migración de interés por periodo en la base de datos.'
      );
      return;
    }

    exito(
      datos.id
        ? 'Préstamo actualizado.'
        : guardado.modalidad_interes === 'redito'
        ? 'Préstamo a rédito creado.'
        : 'Préstamo creado con su calendario de cuotas.'
    );
  };

  /** Devuelve el préstamo saldado, para abrir su recibo enseguida. */
  const handleSaldarPrestamo = async (
    prestamoId: string,
    montoEsperado: number,
    metodo: MetodoPago,
    referencia?: string,
    recibido?: number,
    credito = 0
  ): Promise<Prestamo> => {
    const saldado = await supabaseDataService.saldarPrestamo(
      prestamoId,
      montoEsperado,
      metodo,
      referencia,
      recibido,
      credito
    );
    setState((prev) => ({
      ...prev,
      prestamos: prev.prestamos.map((p) => (p.id === saldado.id ? saldado : p)),
      pagos: [
        ...prev.pagos.filter((p) => p.prestamo_id !== saldado.id),
        ...(saldado.pagos ?? []),
      ],
    }));
    await refrescarCredito(saldado.cliente_id);

    const excedente = (saldado.pagos ?? [])
      .filter((p) => p.saldo_de_prestamo)
      .reduce((suma, p) => suma + (Number(p.excedente) || 0), 0);
    exito(
      `Préstamo saldado por ${formatCurrency(montoEsperado)}.` +
        (credito > 0 ? ` Se usaron ${formatCurrency(credito)} de su saldo a favor.` : '') +
        (excedente > 0 ? ` Quedan ${formatCurrency(excedente)} a favor del cliente.` : '')
    );
    return saldado;
  };

  const handleConfigurarMora = async (
    prestamoId: string,
    activa: boolean,
    diaria: number,
    modo: ModoMora,
    retroactiva = false
  ) => {
    const actualizado = await supabaseDataService.configurarMora(
      prestamoId,
      activa,
      diaria,
      modo,
      retroactiva
    );
    setState((prev) => ({
      ...prev,
      prestamos: prev.prestamos.map((p) => (p.id === actualizado.id ? actualizado : p)),
    }));
    exito(
      activa
        ? `Mora habilitada: ${formatCurrency(diaria)} por cada día de atraso.`
        : 'Mora desactivada. Se perdonó lo que quedaba pendiente.'
    );
  };

  const handleRegistrarPagoCuota = async (
    cuotaId: string,
    monto: number,
    metodo: MetodoPago,
    referencia?: string,
    montoMora = 0,
    credito = 0,
    capital = 0
  ) => {
    const actualizado = await supabaseDataService.registrarPagoCuota(
      cuotaId,
      monto,
      metodo,
      referencia,
      montoMora,
      credito,
      capital
    );

    ponerPrestamo(actualizado);
    await refrescarCredito(actualizado.cliente_id);

    const excedente =
      ultimoPago((actualizado.pagos ?? []).filter((p) => p.cuota_id === cuotaId))?.excedente ?? 0;
    exito(
      (actualizado.estado === 'saldado'
        ? '¡Préstamo saldado por completo!'
        : capital > 0
        ? `Cobro registrado: ${formatCurrency(capital)} fueron a capital.`
        : 'Abono registrado correctamente.') +
        (excedente > 0 ? ` Quedan ${formatCurrency(excedente)} a favor del cliente.` : '')
    );
  };

  const handlePagarSoloRedito = async (
    cuotaId: string,
    metodo: MetodoPago,
    referencia?: string,
    capital = 0
  ) => {
    const actualizado = await supabaseDataService.pagarSoloRedito(cuotaId, metodo, referencia, capital);
    ponerPrestamo(actualizado);
    exito(
      (capital > 0 ? `Rédito y ${formatCurrency(capital)} a capital cobrados.` : 'Rédito cobrado.') +
        ' Lo que faltó de capital se corrió con las cuotas un periodo.'
    );
  };

  /** Pone en el estado un préstamo recién devuelto por el servidor, con sus pagos. */
  const ponerPrestamo = (actualizado: Prestamo) =>
    setState((prev) => ({
      ...prev,
      prestamos: prev.prestamos.map((p) => (p.id === actualizado.id ? actualizado : p)),
      pagos: [
        ...(actualizado.pagos ?? []),
        ...prev.pagos.filter((p) => p.prestamo_id !== actualizado.id),
      ],
    }));

  // -------------------------------------------------------------------
  // Saldo a favor
  // -------------------------------------------------------------------
  /** Devuelve el movimiento creado, para abrir su comprobante enseguida. */
  const handleRegistrarAnticipo = async (
    clienteId: string,
    monto: number,
    metodo: MetodoCobro,
    referencia?: string,
    nota?: string
  ): Promise<MovimientoCredito> => {
    const movimiento = await supabaseDataService.registrarAnticipo(
      clienteId,
      monto,
      metodo,
      referencia,
      nota
    );
    setState((prev) => ({ ...prev, movimientosCredito: [...prev.movimientosCredito, movimiento] }));
    exito(`Anticipo de ${formatCurrency(monto)} registrado a favor del cliente.`);
    return movimiento;
  };

  const handleDevolverSaldo = async (
    clienteId: string,
    monto: number,
    metodo: MetodoCobro,
    referencia?: string,
    nota?: string
  ): Promise<MovimientoCredito> => {
    const movimiento = await supabaseDataService.devolverSaldo(
      clienteId,
      monto,
      metodo,
      referencia,
      nota
    );
    setState((prev) => ({ ...prev, movimientosCredito: [...prev.movimientosCredito, movimiento] }));
    exito(`Se devolvieron ${formatCurrency(monto)} del saldo a favor.`);
    return movimiento;
  };

  const handleDeletePrestamo = async (prestamo: Prestamo) => {
    // Lo que el cliente entregó de verdad: lo abonado a las cuotas y la mora
    const pagado = (prestamo.cuotas ?? []).reduce(
      (acc, c) => acc + (c.monto_pagado || 0) + (c.mora_pagada || 0),
      0
    );
    const confirmado = await confirmar({
      titulo: 'Eliminar préstamo',
      mensaje: '¿Eliminar este préstamo junto con su calendario de cuotas?',
      detalle:
        pagado > 0
          ? `Atención: ya se cobraron ${formatCurrency(pagado)} de este préstamo. Al eliminarlo se pierde el registro de esos pagos.` +
            (tocaCredito({ prestamoId: prestamo.id })
              ? ' El saldo a favor que se usó en él vuelve al cliente y el que generó se anula.'
              : '')
          : undefined,
      textoConfirmar: 'Eliminar',
      peligroso: true,
    });
    if (!confirmado) return;

    await supabaseDataService.deletePrestamo(prestamo.id);
    setState((prev) => ({
      ...prev,
      prestamos: prev.prestamos.filter((p) => p.id !== prestamo.id),
      pagos: prev.pagos.filter((p) => p.prestamo_id !== prestamo.id),
    }));
    await refrescarCredito(prestamo.cliente_id);
    exito('Préstamo eliminado.');
  };

  // -------------------------------------------------------------------
  // Ajustes
  // -------------------------------------------------------------------
  const handleSaveSettings = async (nuevos: BusinessSettings) => {
    if (!organizacionId) throw new Error('No se pudo identificar tu negocio.');
    const guardados = await supabaseDataService.guardarConfiguracion(organizacionId, nuevos);
    setState((prev) => ({ ...prev, settings: guardados }));
    exito('Perfil del negocio guardado.');
  };

  const handleSubirImagen = async (archivo: File, tipo: 'logo' | 'qr'): Promise<string> => {
    if (!organizacionId) throw new Error('No se pudo identificar tu negocio.');
    const url = await supabaseDataService.subirImagenNegocio(organizacionId, archivo, tipo);

    // El servicio ya la guardó en la base; falta reflejarla aquí para que
    // salga en los documentos sin tener que recargar la aplicación.
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, [tipo === 'logo' ? 'logo_url' : 'qr_url']: url },
    }));

    return url;
  };

  // -------------------------------------------------------------------
  // Navegación desde las acciones rápidas del panel
  // -------------------------------------------------------------------
  // Campanita: a quién hay que cobrarle. «Hoy» es el de Santo Domingo.
  const porCobrar = useMemo(
    () => clientesPorCobrar({ prestamos: state.prestamos, clientes: state.clientes }, hoyLocal()),
    [state.prestamos, state.clientes]
  );
  const urgentes = avisosUrgentes(porCobrar);

  const verPrestamo = (prestamoId: string) => {
    setIsCobrosOpen(false);
    setActiveTab('prestamos');
    setSolicitud({ destino: 'ver-prestamo', prestamoId, nonce: Date.now() });
  };

  const abrirFormulario = (destino: SolicitudApertura['destino']) => {
    setActiveTab(
      destino === 'cliente' ? 'clientes' : destino === 'prestamo' ? 'prestamos' : 'documentos'
    );
    setSolicitud({ destino, nonce: Date.now() });
  };

  // -------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------
  if (!configuracionCompleta) {
    return <ConfiguracionFaltanteView />;
  }

  if (estadoSesion === 'cargando') {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center">
        <p className="text-sm font-semibold text-slate-500">Cargando tu sesión…</p>
      </div>
    );
  }

  if (estadoSesion === 'anonimo') {
    return <LoginView />;
  }

  if (estadoSesion === 'sin-organizacion') {
    return (
      <OnboardingView
        emailUsuario={sesion?.user?.email ?? ''}
        onCreada={handleOrganizacionCreada}
        onCerrarSesion={handleLogout}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col font-sans">
      <Header
        settings={state.settings}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenTutorial={() => setIsTutorialOpen(true)}
        onOpenReportes={() => setIsReportesOpen(true)}
        onOpenCobros={() => setIsCobrosOpen(true)}
        avisos={urgentes}
        onLogout={handleLogout}
      />

      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 pb-24">
        {cargandoDatos ? (
          <div className="text-center py-3 text-slate-500 text-xs font-semibold">
            Sincronizando con la nube…
          </div>
        ) : null}

        {activeTab === 'inicio' ? (
          <DashboardView
            state={state}
            onNavigateTab={setActiveTab}
            onAbrirFormulario={abrirFormulario}
            onAbrirCuadre={() => setIsCuadreOpen(true)}
          />
        ) : null}

        {activeTab === 'clientes' ? (
          <ClientsView
            state={state}
            solicitud={solicitud}
            onAddCliente={handleAddCliente}
            onUpdateCliente={handleUpdateCliente}
            onDeleteCliente={handleDeleteCliente}
            onRegistrarAnticipo={handleRegistrarAnticipo}
            onDevolverSaldo={handleDevolverSaldo}
            onSubirFoto={handleSubirFoto}
            onQuitarFoto={handleQuitarFoto}
            onCalificar={handleCalificarCliente}
          />
        ) : null}

        {activeTab === 'documentos' ? (
          <DocumentsView
            state={state}
            solicitud={solicitud}
            onGuardarCotizacion={handleGuardarCotizacion}
            onDeleteCotizacion={handleDeleteCotizacion}
            onConvertirEnFactura={handleConvertirEnFactura}
            onGuardarFactura={handleGuardarFactura}
            onDeleteFactura={handleDeleteFactura}
            onRegistrarPago={handleRegistrarPagoFactura}
            onOpenPdfPreview={(type, doc) => setPdfPreviewData({ type, doc })}
          />
        ) : null}

        {activeTab === 'prestamos' ? (
          <LoansView
            state={state}
            solicitud={solicitud}
            onGuardarPrestamo={handleGuardarPrestamo}
            onRegistrarPagoCuota={handleRegistrarPagoCuota}
            onPagarSoloRedito={handlePagarSoloRedito}
            onConfigurarMora={handleConfigurarMora}
            onSaldarPrestamo={handleSaldarPrestamo}
            onDeletePrestamo={handleDeletePrestamo}
          />
        ) : null}

        {activeTab === 'caja' ? (
          <CajaView
            state={state}
            onCrearMovimiento={handleCrearMovimientoCapital}
            onBorrarMovimiento={handleBorrarMovimientoCapital}
            onGuardarGasto={handleGuardarGasto}
            onBorrarGasto={handleBorrarGasto}
          />
        ) : null}
      </main>

      <BottomNav activeTab={activeTab} setActiveTab={setActiveTab} />

      {isSettingsOpen ? (
        <SettingsModal
          state={state}
          onSaveSettings={handleSaveSettings}
          onSubirImagen={handleSubirImagen}
          onClose={() => setIsSettingsOpen(false)}
          onAddServicio={handleAddServicio}
          onUpdateServicio={handleUpdateServicio}
          onDeleteServicio={handleDeleteServicio}
        />
      ) : null}

      {isReportesOpen ? (
        <ReportesModal
          state={state}
          onClose={() => setIsReportesOpen(false)}
          onAbrirCuadre={() => {
            setIsReportesOpen(false);
            setIsCuadreOpen(true);
          }}
        />
      ) : null}

      {isCobrosOpen ? (
        <CobrosPanel
          state={state}
          clientes={porCobrar}
          onVerPrestamo={verPrestamo}
          onClose={() => setIsCobrosOpen(false)}
        />
      ) : null}

      {isCuadreOpen ? (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-md flex items-center justify-center text-white text-sm font-semibold">
              Preparando el cuadre…
            </div>
          }
        >
          <CuadreModal
            state={state}
            onActualizar={() => recargarTodo(false)}
            onClose={() => setIsCuadreOpen(false)}
          />
        </Suspense>
      ) : null}

      <TutorialModal isOpen={isTutorialOpen} onClose={() => setIsTutorialOpen(false)} />

      {pdfPreviewData ? (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-md flex items-center justify-center text-white text-sm font-semibold">
              Preparando el documento…
            </div>
          }
        >
          <PdfModal
            type={pdfPreviewData.type}
            doc={pdfPreviewData.doc}
            cliente={clienteMap.get(pdfPreviewData.doc.cliente_id)}
            settings={state.settings}
            onClose={() => setPdfPreviewData(null)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

export default App;
