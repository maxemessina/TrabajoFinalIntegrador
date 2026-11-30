export function abrirVentanaImpresion(titulo: string): Window {
  const ventana = window.open('', '_blank')
  if (!ventana) throw new Error('Permití las ventanas emergentes para imprimir o guardar el PDF.')
  ventana.document.title = titulo
  ventana.document.body.textContent = 'Preparando reporte...'
  return ventana
}

export function imprimirTabla(
  ventana: Window,
  titulo: string,
  columnas: string[],
  filas: string[][],
) {
  const documento = ventana.document
  documento.body.replaceChildren()
  const estilo = documento.createElement('style')
  estilo.textContent = 'body{font-family:Arial,sans-serif;padding:24px;color:#17343f} h1{color:#095b6d} table{width:100%;border-collapse:collapse;font-size:12px} th,td{padding:8px;border:1px solid #ccc;text-align:left;overflow-wrap:anywhere} th{background:#e8f1f3} tr{break-inside:avoid}'
  documento.head.appendChild(estilo)
  const encabezado = documento.createElement('h1')
  encabezado.textContent = titulo
  const fecha = documento.createElement('p')
  fecha.textContent = `Fecha: ${new Date().toLocaleDateString('es-AR')}`
  const total = documento.createElement('p')
  total.textContent = `Total de resultados: ${filas.length}`
  const tabla = documento.createElement('table')
  const filaEncabezado = tabla.createTHead().insertRow()
  columnas.forEach(columna => {
    const celda = documento.createElement('th')
    celda.textContent = columna
    filaEncabezado.appendChild(celda)
  })
  const cuerpo = tabla.createTBody()
  filas.forEach(datos => {
    const fila = cuerpo.insertRow()
    datos.forEach(dato => { fila.insertCell().textContent = dato })
  })
  documento.body.append(encabezado, fecha, total, tabla)
  ventana.focus()
  ventana.print()
}
