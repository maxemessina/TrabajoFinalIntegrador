
import { useEffect, useState } from 'react'
import { ApiError } from '../../api/client'
import { useSession } from '../../auth/session-context'
import { getTurnos } from './turnos'
import type { Turno, TurnoEstado } from './turnos'
import './turnos.css'

const estados: { value: TurnoEstado | ''; label: string }[] = [
  { value: '', label: 'Todos los estados' },
  { value: 'reservado', label: 'Reservado' },
  { value: 'cancelado', label: 'Cancelado' },
  { value: 'atendido', label: 'Atendido' },
  { value: 'ausente', label: 'Ausente' },
]

const etiquetasEstado: Record<TurnoEstado, string> = {
  reservado: 'Reservado',
  cancelado: 'Cancelado',
  atendido: 'Atendido',
  ausente: 'Ausente',
}

function formatFecha(fecha: string) {
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'long',
  }).format(new Date(fecha))
}

function formatHora(fecha: string) {
  return new Intl.DateTimeFormat('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(fecha))
}

function formatError(error: unknown) {
  if (error instanceof ApiError) {
    return error.message
  }

  return 'No se pudieron cargar los turnos. Intentá nuevamente.'
}

function TurnoCard({ turno }: { turno: Turno }) {
  return (
    <article className="turno-card">
      <div className="turno-card-header">
        <div>
          <p className="turno-fecha">{formatFecha(turno.inicio)}</p>
          <p className="turno-horario">
            {formatHora(turno.inicio)} a {formatHora(turno.fin)} hs.
          </p>
        </div>

        <span className={`turno-estado turno-estado-${turno.estado}`}>
          {etiquetasEstado[turno.estado]}
        </span>
      </div>

      <div className="turno-card-details">
        <p>
          <strong>ID del paciente:</strong> {turno.paciente_id}
        </p>
        <p>
          <strong>ID del profesional:</strong> {turno.profesional_id}
        </p>
        <p>
          <strong>Número de turno:</strong> {turno.id}
        </p>
      </div>
    </article>
  )
}

export function MisTurnos() {
  const { session } = useSession()

  const token = session?.token
  const [turnos, setTurnos] = useState<Turno[]>([])
  const [estado, setEstado] = useState<TurnoEstado | ''>('')
  const [pagina, setPagina] = useState(1)
  const [totalPaginas, setTotalPaginas] = useState(0)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [recarga, setRecarga] = useState(0)

  useEffect(() => {
    if (!token) {
  setCargando(false)
  return
}

    const controller = new AbortController()

    async function cargarTurnos() {
      setCargando(true)
      setError('')

      try {
        const resultado = await getTurnos(
  token!,
  {
    estado: estado || undefined,
    page: pagina,
    limit: 10,
    sortBy: 'inicio',
    order: 'asc',
  },
  controller.signal,
)

        setTurnos(resultado.data)
        setTotalPaginas(resultado.meta.totalPages)
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(formatError(err))
        }
      } finally {
        if (!controller.signal.aborted) {
          setCargando(false)
        }
      }
    }

    void cargarTurnos()

    return () => controller.abort()
  }, [token, estado, pagina, recarga])

  function cambiarEstado(nuevoEstado: TurnoEstado | '') {
    setEstado(nuevoEstado)
    setPagina(1)
  }

  return (
    <section className="mis-turnos content">
      <div className="mis-turnos-heading">
        <p className="eyebrow">Gestión de turnos</p>
        <h1>Mis turnos</h1>
        <p>
          Consultá tus turnos y revisá sus fechas, horarios y estados.
        </p>
      </div>

      <div className="turnos-filtros">
        <label htmlFor="filtro-estado">Filtrar por estado</label>

        <select
          id="filtro-estado"
          value={estado}
          onChange={(event) =>
            cambiarEstado(event.target.value as TurnoEstado | '')
          }
        >
          {estados.map((opcion) => (
            <option key={opcion.value} value={opcion.value}>
              {opcion.label}
            </option>
          ))}
        </select>
      </div>

      {cargando && (
        <p className="notice" role="status">
          Cargando turnos...
        </p>
      )}

      {!cargando && error && (
        <div className="turnos-error" role="alert">
          <p>{error}</p>
          <button
            className="button"
            onClick={() => setRecarga((actual) => actual + 1)}
          >
            Reintentar
          </button>
        </div>
      )}

      {!cargando && !error && turnos.length === 0 && (
        <div className="turnos-vacio">
          <h2>No hay turnos para mostrar</h2>
          <p>
            No encontramos turnos que coincidan con el filtro seleccionado.
          </p>
        </div>
      )}

      {!cargando && !error && turnos.length > 0 && (
        <>
          <div className="turnos-lista">
            {turnos.map((turno) => (
              <TurnoCard key={turno.id} turno={turno} />
            ))}
          </div>

          <div className="turnos-paginacion">
            <button
              className="button"
              disabled={pagina <= 1}
              onClick={() => setPagina((actual) => actual - 1)}
            >
              Anterior
            </button>

            <span>
              Página {pagina} de {totalPaginas}
            </span>

            <button
              className="button"
              disabled={pagina >= totalPaginas}
              onClick={() => setPagina((actual) => actual + 1)}
            >
              Siguiente
            </button>
          </div>
        </>
      )}
    </section>
  )
}
