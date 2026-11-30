import { ApiError } from '../api/client'

function errorMessage(error: unknown): string {
  if (typeof error === 'string') return error
  return error instanceof ApiError ? error.message : 'No se pudo completar la operación. Intentá nuevamente.'
}

export function FormError({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <div className="error" role="alert">
      <p>{errorMessage(error)}</p>
      {error instanceof ApiError && error.details && (
        <ul>{error.details.map((detail, index) => <li key={`${detail.field}-${index}`}>{detail.field}: {detail.message}</li>)}</ul>
      )}
    </div>
  )
}
