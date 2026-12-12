
import { useState } from 'react'
import type { FormEvent } from 'react'
import type { DatosProfesional, ProfesionalAdmin, UsuarioDisponible } from '../api/adminProfesionales'
import type { Catalogo } from '../api/profesionales'

type Props = {
    profesional: ProfesionalAdmin | null
    usuarios: UsuarioDisponible[]
    zonas: Catalogo[]
    especialidades: Catalogo[]
    guardando: boolean
    onGuardar: (datos: DatosProfesional, usuarioId: string) => Promise<void>
    onCancelar: () => void
}

export function FormularioProfesional({
    profesional,
    usuarios,
    zonas,
    especialidades,
    guardando,
    onGuardar,
    onCancelar
}: Props) {
    const [usuarioId, setUsuarioId] = useState(profesional?.usuario_id ?? '')
    const [zonaId, setZonaId] = useState(profesional?.zona_id ?? '')
    const [matricula, setMatricula] = useState(profesional?.matricula ?? '')
    const [descripcion, setDescripcion] = useState(profesional?.descripcion ?? '')
    const [direccion, setDireccion] = useState(profesional?.direccion_atencion ?? '')
    const [foto, setFoto] = useState(profesional?.foto_url ?? '')
    const [contacto, setContacto] = useState(profesional?.contacto_publico ?? '')
    const [zonaHoraria, setZonaHoraria] = useState(profesional?.zona_horaria ?? 'America/Argentina/Buenos_Aires')
    const [duracion, setDuracion] = useState(profesional?.duracion_consulta_min ?? 30)
    const [especialidadIds, setEspecialidadIds] = useState<string[]>(profesional?.especialidad_ids ?? [])
    const [visible, setVisible] = useState(profesional?.visible ?? false)
    const [error, setError] = useState('')

    function cambiarEspecialidad(id: string, seleccionada: boolean) {
        setEspecialidadIds(actuales =>
            seleccionada
                ? [...actuales, id]
                : actuales.filter(actual => actual !== id)
        )
    }

    async function guardar(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        setError('')

        if (!usuarioId || !zonaId || !matricula.trim() ||
            !direccion.trim() || !zonaHoraria.trim() ||
            especialidadIds.length === 0) {
            setError('Completá todos los campos obligatorios.')
            return
        }

        if (!Number.isInteger(duracion) || duracion <= 0) {
            setError('La duración debe ser un número entero positivo.')
            return
        }

        if (visible && (
            !zonas.some(z => z.id === zonaId && z.activa) ||
            !especialidades.some(e => especialidadIds.includes(e.id) && e.activa)
        )) {
            setError('Para publicar el perfil necesitás una zona y al menos una especialidad activa.')
            return
        }

        const datos: DatosProfesional = {
            zona_id: zonaId,
            matricula: matricula.trim(),
            descripcion: descripcion.trim() || null,
            direccion_atencion: direccion.trim(),
            foto_url: foto.trim() || null,
            contacto_publico: contacto.trim() || null,
            zona_horaria: zonaHoraria.trim(),
            duracion_consulta_min: duracion,
            especialidad_ids: especialidadIds,
            visible
        }

        await onGuardar(datos, usuarioId)
    }

    return (
        <form className="admin-formulario" onSubmit={guardar}>
            <h2>{profesional ? 'Editar profesional' : 'Nuevo profesional'}</h2>

            {profesional ? (
                <p>Usuario: {profesional.nombre} {profesional.apellido}</p>
            ) : (
                <label>
                    Usuario asociado
                    <select
                        value={usuarioId}
                        onChange={e => setUsuarioId(e.target.value)}
                        required
                    >
                        <option value="">Seleccionar usuario</option>

                        {usuarios.map(usuario => (
                            <option key={usuario.id} value={usuario.id}>
                                {usuario.nombre} {usuario.apellido} - {usuario.email}
                            </option>
                        ))}
                    </select>
                </label>
            )}

            <label>
                Matrícula
                <input
                    value={matricula}
                    onChange={e => setMatricula(e.target.value)}
                    required
                />
            </label>

            <label>
                Zona
                <select
                    value={zonaId}
                    onChange={e => setZonaId(e.target.value)}
                    required
                >
                    <option value="">Seleccionar zona</option>

                    {zonas.map(zona => (
                        <option key={zona.id} value={zona.id}>
                            {zona.nombre} {!zona.activa && '(Inactiva)'}
                        </option>
                    ))}
                </select>
            </label>

            <fieldset>
                <legend>Especialidades</legend>

                {especialidades.map(especialidad => (
                    <label key={especialidad.id} className="admin-checkbox">
                        <input
                            type="checkbox"
                            checked={especialidadIds.includes(especialidad.id)}
                            onChange={e => cambiarEspecialidad(
                                especialidad.id,
                                e.target.checked
                            )}
                        />
                        {especialidad.nombre} {!especialidad.activa && '(Inactiva)'}
                    </label>
                ))}
            </fieldset>

            <label>
                Dirección de atención
                <input
                    value={direccion}
                    onChange={e => setDireccion(e.target.value)}
                    required
                />
            </label>

            <label>
                Descripción
                <textarea
                    value={descripcion}
                    onChange={e => setDescripcion(e.target.value)}
                    rows={4}
                />
            </label>

            <label>
                URL de la foto
                <input
                    type="url"
                    value={foto}
                    onChange={e => setFoto(e.target.value)}
                />
            </label>

            <label>
                Contacto público autorizado
                <input
                    value={contacto}
                    onChange={e => setContacto(e.target.value)}
                />
            </label>

            <label>
                Zona horaria
                <input
                    value={zonaHoraria}
                    onChange={e => setZonaHoraria(e.target.value)}
                    required
                />
            </label>

            <label>
                Duración de la consulta (minutos)
                <input
                    type="number"
                    min={1}
                    step={1}
                    value={duracion}
                    onChange={e => setDuracion(Number(e.target.value))}
                    required
                />
            </label>

            <label className="admin-checkbox">
                <input
                    type="checkbox"
                    checked={visible}
                    onChange={e => setVisible(e.target.checked)}
                />
                Publicar perfil en el directorio
            </label>

            {error && <p role="alert">{error}</p>}

            <div className="admin-acciones">
                <button type="submit" disabled={guardando}>
                    {guardando ? 'Guardando...' : 'Guardar'}
                </button>

                <button
                    type="button"
                    onClick={onCancelar}
                    disabled={guardando}
                >
                    Cancelar
                </button>
            </div>
        </form>
    )
}
