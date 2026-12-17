# Changelog

## Fase 0 (en curso)
- Proyecto Next.js 16 + TypeScript + Tailwind inicializado.
- Migración `20261013000000_phase0_core.sql` aplicada en Supabase (organizaciones, perfiles, equipos, membresías, permisos, invitaciones, RLS).
- Login, registro, cierre de sesión y alta de organización (Server Actions + Zod).
- Proxy que refresca la sesión y protege las rutas.

### Pendiente en Fase 0
- Claves de Supabase en `.env.local` (no se suben al repo).
- Invitar usuarios y pantalla de aceptación.
- shadcn/ui, Vitest, Playwright, CI y test e2e de aislamiento entre organizaciones.

### Layout de la app
- Menú lateral con secciones por rol (Ajustes solo owner/admin); módulos aún no construidos marcados "Pronto".
- Panel con tarjetas de contadores (miembros reales; el resto se activará con cada módulo).
- Ajustes · Equipo: listado de miembros con rol y estado.

### Fase 1 · Contactos, entrega A
- Migración `20261013000100_contacts.sql`: contacts, contact_relations, record_shares, audit_log (trigger), RLS por rol/equipo, RPC de campos obligatorios.
- Listado con búsqueda, filtros (tipo, etiqueta, archivados), ordenación y paginación en servidor.
- Alta, edición, archivado/restauración y ficha con pestaña Resumen.
- Ajustes: campos obligatorios configurables (owner/admin/manager).
- Tests: esquema Zod (Vitest) y aislamiento entre organizaciones (`RUN_RLS_TESTS=1`, requiere `SUPABASE_SERVICE_ROLE_KEY`).

### Identidad visual
- Tema claro con la imagen de AGR (grupoagringenieria.com): azul #003366, barra superior negra, acento #F5C2A1, Work Sans + Roboto.

### Fase 1 · Expedientes, Tareas, Agenda, Documentos
- Migraciones `…0200_cases`, `…0300_tasks`, `…0400_agenda`, `…0500_documents` (con RLS, índices, triggers de historial/auditoría).
- Expedientes: tipos configurables (estados y campos), código automático `PREFIJO-AAAA-NNNN`, vista tabla y tablero, historial, campos validados en servidor.
- Tareas: mis tareas / equipo, subtareas, checklist, vencidas resaltadas, integradas en expedientes y contactos.
- Agenda: vistas día/semana/mes, recursos con color, citas con estados, solapes bloqueados en BBDD.
- Documentos: subida privada, versionado, vista previa PDF/imagen, descarga con URL firmada, plantillas con variables → HTML.
- Ficha 360º de contacto: Resumen, Expedientes, Tareas, Agenda, Documentos.
- Panel con contadores reales.

### Flujo de trabajo de ingeniería
1. Tareas automáticas por fase (Ajustes → Tipos de expediente → Tareas por fase).
2. Control de horas y rentabilidad: temporizador y horas manuales, tarifas por profesional (coste y precio), informes por proyecto/cliente/persona con margen, exportación CSV, alertas de desviación y notificaciones.
3. Oportunidades y presupuestos: embudo, presupuestos con líneas, estados, documento HTML, conversión a proyecto.
4. Control horario: fichar entrada/salida/pausa, vista mensual, vista de equipo, correcciones manuales con motivo, CSV de resumen y de registro completo.
5. Cuadros de mando: proyectos por estado, horas frente a presupuesto, carga por persona, tareas vencidas, embudo, ocupación de agenda, rentabilidad y horas fichadas frente a imputadas.
- Gestión de usuarios por el administrador; sin registro público.
- Migraciones: `…0600_task_templates`, `…0610_visibility_by_assignment`, `…0700_time_tracking`, `…0800_opportunities`, `…0900_clock`.

### Contactos entrega B y búsqueda global
- Fusión de duplicados (página «Duplicados», RPC `merge_contacts`) y aviso al crear un contacto repetido.
- Importar contactos desde CSV (vista previa, errores por fila, omitir duplicados) y exportar CSV con los filtros activos; plantilla descargable.
- Relaciones entre contactos (empleado de, socio de…) y compartir contactos desde la ficha.
- Vistas guardadas (privadas o del equipo) y columnas configurables en la lista de contactos.
- Búsqueda global (contactos, expedientes, oportunidades, presupuestos, tareas, documentos) con atajo «/».
- Migración `…1000_contacts_extras`.

### Tareas: tablero, dependencias y Gantt
- Tablero de tareas (Pendiente / En curso / Hecha) con arrastrar y soltar y avisos de vencida y bloqueada.
- Dependencias entre tareas del mismo expediente (sin ciclos), editables en la ficha de la tarea.
- Planificación (Gantt) por expediente con zoom por días o semanas, flechas de dependencia, línea de hoy y tareas sin fechas aparte.
- Migración `…1100_task_dependencies`.

### Gastos y partes de viaje
- Registro de gastos con ticket, importe calculado (km × tarifa, días × dieta), repercutible al cliente y enlace a expediente.
- Aprobación (responsables y administradores), rechazo con motivo, reenvío y reembolso; contador de pendientes en el menú.
- Integrado en rentabilidad (columna Gastos, margen) y en la ficha del expediente; exportación CSV para contabilidad.
- Tarifas configurables en Ajustes. Migración `…1200_expenses`.

### Plantillas PDF y registro de actividad
- Editor visual de plantillas (negrita, títulos, listas, tablas, alineación) con datos insertables ({{contact.name}}, {{case.code}}, {{quote.total}}…), ajustes de página y plantilla predeterminada por uso.
- Identidad de la empresa en Ajustes (logo, datos fiscales, color, pie) aplicada a todos los PDF.
- PDF real de presupuestos y de cualquier plantilla (desde expedientes y contactos); se archivan en Documentos. Vista previa con datos de ejemplo. Tres plantillas de ejemplo.
- Registro de actividad (Ajustes): filtros por elemento, acción, persona y fechas, con resumen de cambios; acceso directo desde expedientes y contactos.
- Migración `…1300_template_branding`.

### Constructor de plantillas por bloques (sustituye al editor tipo Word)
- Nuevo editor de plantillas: paleta de bloques (título, texto, imagen/logotipo, tabla, tabla de líneas y de totales del presupuesto, separador, espacio) que se arrastran y sueltan sobre el documento, con reordenación por arrastre y por botones.
- Cada bloque de texto tiene su propio selector "Insertar dato" que añade la variable en el punto del cursor.
- Las plantillas existentes se migran automáticamente a un bloque "HTML avanzado" editable, sin perder contenido.
- Se retira el editor de texto enriquecido (TipTap); misma salida en PDF, sin cambios en el motor de render.
- Migración `…1800000100_template_blocks` (columna `blocks` en `document_templates`).

### Vistas guardadas en expedientes, tareas y oportunidades
- Mismo mecanismo de contactos (vistas privadas o compartidas con el equipo) ahora también en la lista de expedientes (vista tabla), tareas (vista lista) y oportunidades.
- Componente compartido `components/views/SavedViews.tsx` reutilizado por las cuatro listas.

### Automatizaciones (RPA) con webhooks hacia n8n
- Ajustes → Automatizaciones: reglas "cuando un expediente/oportunidad llega a un estado → crear tarea y/o llamar a un webhook", gestionadas por owner/admin.
- Webhooks salientes firmados con HMAC (clave por organización, regenerable); registro de cada ejecución (correcta o con error) consultable en la misma pantalla.
- Ejecución mediante triggers de Postgres (`cases_automations`, `opportunities_automations`); un fallo en una acción nunca bloquea el cambio de estado real.
- Migración `…1800000200_automations` (tablas `automations`, `automation_runs`, `automation_settings`; extensiones `pgcrypto` y `pg_net`).

### Reserva online / formularios web
- Página pública `/book/[slug]` (lista de recursos reservables) y `/book/[slug]/[resourceId]` (calendario de 21 días + huecos + formulario), sin inicio de sesión.
- Ajustes → Recursos: marcar un recurso como "Reservable online", duración del hueco y enlace público para compartir; pantalla de horarios semanales y días bloqueados (festivos, vacaciones) por recurso.
- Solo tres funciones `SECURITY DEFINER` otorgadas a `anon` (info del recurso, huecos libres, crear reserva); ninguna tabla se expone directamente al rol anónimo.
- Protección anti-abuso: límite de 8 intentos por IP y hora (la IP se calcula en el servidor a partir de las cabeceras, nunca la envía el cliente), campo trampa oculto ("honeypot") que descarta envíos de bots en silencio, y mensajes de error genéricos (nunca se filtra el error real de Postgres a un visitante anónimo).
- La cita creada queda en estado "pendiente" hasta que el equipo la confirme desde la agenda interna.
- Migración `…1019000100_online_booking` (tablas `availability_rules`, `availability_exceptions`, `public_booking_attempts`; columnas `resources.public_booking` y `resources.slot_minutes`).

### IA propia (Ollama)
- Botón «Resumir con IA» en expedientes y contactos, visible solo si la IA está activada. El resumen no se guarda.
- Ajustes → Inteligencia artificial (owner/admin): activar, URL del servidor, modelo y prueba de conexión.
- Migración `…1019000200_ai_settings` (función `set_org_ai_settings`; configuración en `organizations.settings.ai`).
- Pendiente: elegir el servidor de IA de producción y cómo se autentica la aplicación ante él.

### Pendiente (siguiente)
- Fusión de duplicados, relaciones entre contactos, CSV, filtros guardados, columnas configurables, compartir contactos desde la UI.

### Comunicaciones y recordatorios (2026-12-17)
- Migración `20261217000100_communications.sql`: `messages`, `message_templates`, `reminder_rules`, `app_private`, cola de envío y tarea de `pg_cron`.
- Pestaña «Comunicaciones» en contacto y expediente; pestaña «Tiempo» en contacto; Ajustes → Mensajes y recordatorios.
- Pendiente de claves: `SUPABASE_SERVICE_ROLE_KEY`, `SMTP_*`, `IMAP_*`, `WHATSAPP_*` (ver `.env.example`).

### Portal de clientes y firma electrónica (2026-12-17)
- Migración `20261217000200_portal_signatures.sql`: `portal_access`, `signature_requests`, `signature_events`, `portal_visible` en expedientes y documentos.
- `/portal` (expedientes, citas, documentos, subida directa hasta 20 MB, mensajes y firma). Pestaña «Portal» en el contacto.
- «Enviar a firmar» en documentos PDF y presupuestos; al firmar, el presupuesto pasa a «Aceptado».
- Requiere `SUPABASE_SERVICE_ROLE_KEY`. Opcional: `SIGNATURE_PROVIDER`.

### Facturación (2026-12-17)
- Migración `20261217000300_invoicing.sql`: `invoices`, `invoice_lines`, `invoice_payments`, `invoice_settings`, contadores y cadena de registros.
- Facturas desde cero, desde un contacto o expediente, o desde un presupuesto (total o porcentaje). IVA 21/10/4/0, retención de IRPF, PDF, envío por email y portal, cobros, devoluciones, rectificativas y exportación CSV para el asesor.
- El recordatorio «factura vencida» ya funciona con estas facturas.

### Mejoras generales (2026-12-17)
- Acciones en bloque en tareas y contactos; aplicación instalable en móvil y escritorio; página de error y de «no encontrado».
- Los documentos se suben directamente al almacén: antes fallarían en Vercel a partir de 4,5 MB. Las fotos de tickets se reducen en el navegador.
- Cabeceras de seguridad, aviso de errores del servidor (`ERROR_WEBHOOK_URL`, opcional) y comprobaciones automáticas en GitHub Actions.
- La reserva online usaba la fecha UTC y de madrugada ofrecía el día anterior: corregido.
