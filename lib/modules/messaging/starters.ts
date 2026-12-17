export const STARTER_MESSAGE_TEMPLATES = [
  {
    name: "Confirmación de cita",
    channel: "email",
    subject: "Tu cita con {{org.name}}: {{appointment.date}} a las {{appointment.time}}",
    body: "Hola, {{contact.name}}:\n\nHemos registrado tu cita para el {{appointment.date}} a las {{appointment.time}} ({{appointment.resource}}).\n\nSi necesitas cambiarla, responde a este correo o llámanos al {{org.phone}}.\n\nUn saludo,\n{{org.name}}",
  },
  {
    name: "Recordatorio de cita",
    channel: "email",
    subject: "Recordatorio: cita el {{appointment.date}} a las {{appointment.time}}",
    body: "Hola, {{contact.name}}:\n\nTe recordamos tu cita del {{appointment.date}} a las {{appointment.time}} ({{appointment.resource}}).\n\nSi no puedes asistir, avísanos en el {{org.phone}}.\n\nUn saludo,\n{{org.name}}",
  },
  {
    name: "Presupuesto a punto de caducar",
    channel: "email",
    subject: "Tu presupuesto {{quote.number}} caduca el {{quote.valid_until}}",
    body: "Hola, {{contact.name}}:\n\nEl presupuesto {{quote.number}}, por {{quote.total}}, es válido hasta el {{quote.valid_until}}.\n\nSi tienes cualquier duda, estamos a tu disposición.\n\nUn saludo,\n{{org.name}}",
  },
  {
    name: "Factura vencida",
    channel: "email",
    subject: "Factura {{invoice.number}} pendiente de pago",
    body: "Hola, {{contact.name}}:\n\nLa factura {{invoice.number}} venció el {{invoice.due_date}} y nos consta un importe pendiente de {{invoice.pending}}.\n\nSi ya la has pagado, no tengas en cuenta este mensaje.\n\nUn saludo,\n{{org.name}}",
  },
];
