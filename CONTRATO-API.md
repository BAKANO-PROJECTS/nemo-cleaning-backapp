# NEMO — agenda, costos e insumos

Todas las rutas de este documento requieren la sesión del personal y el prefijo `/api/admin`.
Los roles se asignan desde **Personal** con correo y una o más sucursales. No se modifican accesos previos.

| Rol | Acceso por sucursal |
| --- | --- |
| `supervisor` | Agenda, reservas, asignación de operadores y búsqueda de clientes. Para gestionar las dos sedes, marcar ambas. |
| `assistant` | Consulta, alta y edición de gastos de sucursal, conciliación bancaria y comprobantes. |
| `dispatcher` | Registro, reporte y anulación de despachos propios de insumos. |
| `admin` | Mantiene acceso completo, incluidos los resultados y todos los despachos. |

**Sucursales.** Se conservan las referencias de las reservas y los identificadores `samborondon` y `via-a-la-costa`.
Los nombres operativos se muestran como NEMO Samborondón y NEMO Guayaquil.

**Acceso del personal.** Solo Gerencia puede enviar `PATCH /users/:id` con `email` y `password` en la misma petición.
La contraseña es opcional y requiere un correo registrado. Si se omite, se conserva la clave actual.
La respuesta indica `hasPassword` al cambiar la contraseña. Nunca devuelve la clave ni su hash.

**Despachos.** `POST /supplies` recibe `branch`, `date` (AAAA-MM-DD de Ecuador), `item`, `quantity`
(positiva, hasta 3 decimales), `unit`, `recipient` y `note` opcional. Devuelve `{ _id }` con 201.
`GET /supplies?month=AAAA-MM&branch=ID` devuelve `{ month, items, totals }`. Sin sucursal, suma las permitidas.
Agrupa cantidades por insumo y unidad. `PATCH /supplies/:id/void` anula la entrega y conserva su historial.

**Resultados.** `GET /finance/annual?year=AAAA` y `GET /finance/monthly?month=AAAA-MM` aceptan `branch` opcional.
Los importes son centavos. Las ventas corresponden a servicios completados en el periodo.
`directCosts` suma los gastos de insumos, químicos, transporte y combustible una sola vez, separados de los
demás gastos variables o fijos. `gross` es ventas menos costos directos. En el detalle mensual, el bloque
`directCosts` contiene `total` y `categories`. La entrega física no genera otro gasto.

Pruebas de integración en una instancia local de MongoDB, después de `pnpm build`:
`NEMO_TEST_PORT=27017 node --test test/equipo.test.cjs`. Cada ejecución usa una base nueva y no borra datos.
