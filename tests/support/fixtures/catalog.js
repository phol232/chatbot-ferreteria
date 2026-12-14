export const PRODUCTS = Object.freeze([
  { id: 1, sku: 'CEM-PORT-I-42', name: 'Cemento Portland Tipo I (Bolsa 42.5 kg)', description: 'Cemento de alta resistencia ideal para estructuras, muros y pisos.', price: '28.50', stock: 10, unit: 'bolsa' },
  { id: 2, sku: 'FIE-CORR-12-9M', name: 'Fierro Corrugado 1/2" x 9 m', description: 'Varilla de acero corrugado para refuerzo de concreto en obras de construcción.', price: '32.00', stock: 10, unit: 'unidad' },
  { id: 3, sku: 'CLA-ACE-2-1KG', name: 'Clavo de acero 2" (caja x 1 kg)', description: 'Clavos galvanizados para carpintería y estructuras livianas.', price: '9.90', stock: 10, unit: 'caja' },
  { id: 4, sku: 'PIN-LAT-BLA-1GL', name: 'Pintura Látex Blanca 1 galón', description: 'Pintura de acabado mate para interiores, de fácil aplicación y secado rápido.', price: '45.00', stock: 5, unit: 'galón' },
  { id: 5, sku: 'BRO-SIN-2', name: 'Brocha de 2" de cerda sintética', description: 'Brocha económica y duradera, ideal para pintura en muros y superficies lisas.', price: '8.50', stock: 5, unit: 'unidad' },
  { id: 6, sku: 'TAL-PER-12-710W', name: 'Taladro Percutor 1/2" 710W (marca Truper)', description: 'Taladro eléctrico de doble función (perforar y percutir) con mango auxiliar.', price: '189.00', stock: 3, unit: 'unidad' },
  { id: 7, sku: 'CIN-MET-5M', name: 'Cinta Métrica de 5 metros', description: 'Cinta de acero retráctil con gancho imantado y carcasa ergonómica.', price: '17.00', stock: 8, unit: 'unidad' },
  { id: 8, sku: 'LLA-STI-14', name: 'Llave Stillson 14" (ajustable)', description: 'Llave ajustable para tuberías metálicas, de cuerpo robusto y dientes templados.', price: '46.00', stock: 1, unit: 'unidad' },
  { id: 9, sku: 'GUA-NIT-PAR', name: 'Guantes de Seguridad de Nitrilo (par)', description: 'Guantes resistentes a cortes y productos químicos, ideales para trabajos industriales.', price: '11.50', stock: 1, unit: 'par' },
  { id: 10, sku: 'FOC-LED-12W-E27', name: 'Foco LED 12W rosca E27 (luz fría)', description: 'Foco LED de bajo consumo y larga duración, equivalente a 100W incandescente.', price: '7.90', stock: 4, unit: 'unidad' }
]);

export const FAQS = Object.freeze([
  { id: 1, category: 'productos', question: '¿Qué es el fierro corrugado y para qué se utiliza en construcción?', answer: 'El fierro corrugado es una varilla de acero con relieves en su superficie que mejora la adherencia al concreto. Se usa como refuerzo estructural en columnas, vigas y losas.' },
  { id: 2, category: 'productos', question: '¿Qué tipo de cemento se recomienda para estructuras resistentes?', answer: 'Para estructuras que requieren alta resistencia, se recomienda el Cemento Portland Tipo I, por su durabilidad y desempeño en obras generales.' },
  { id: 3, category: 'productos', question: '¿Qué ventajas tiene usar pintura látex en interiores?', answer: 'La pintura látex es ideal para interiores por su bajo olor, fácil aplicación, rápido secado y posibilidad de limpieza sin dañar el acabado.' },
  { id: 4, category: 'productos', question: '¿Qué herramientas básicas se necesitan para trabajos domésticos?', answer: 'Las herramientas esenciales incluyen taladro, cinta métrica, brochas, llave ajustable, guantes de seguridad y destornilladores.' },
  { id: 5, category: 'productos', question: '¿Qué beneficios ofrece un foco LED frente a uno tradicional?', answer: 'Los focos LED consumen menos energía, duran más tiempo y generan menos calor, lo que los hace más eficientes y seguros.' },
  { id: 6, category: 'servicios', question: '¿Qué información se necesita para registrar un pedido?', answer: 'Para registrar un pedido se requiere nombre completo, número de celular, dirección de entrega y una descripción clara de los productos.' },
  { id: 7, category: 'servicios', question: '¿La ferretería ofrece servicio de entrega a domicilio?', answer: 'Sí, la ferretería ofrece servicio de entrega a domicilio.' },
  { id: 8, category: 'servicios', question: '¿Qué métodos de pago aceptan?', answer: 'Aceptamos transferencias, Yape y Plin.' },
  { id: 9, category: 'horarios', question: '¿Cuál es el horario de atención?', answer: 'Atendemos de lunes a sábado entre 8:00 a.m. y 6:00 p.m.' },
  { id: 10, category: 'horarios', question: '¿Atienden los domingos o feriados?', answer: 'No atendemos domingos ni feriados.' },
  { id: 11, category: 'horarios', question: '¿Puedo dejar un pedido fuera del horario de atención?', answer: 'Sí, puedes dejar tu solicitud. Será atendida en el siguiente horario hábil.' }
]);

export const HOLIDAYS = Object.freeze([
  '2026-01-01', '2026-04-02', '2026-04-03', '2026-05-01', '2026-06-07', '2026-06-29', '2026-07-23', '2026-07-28',
  '2026-07-29', '2026-08-06', '2026-08-30', '2026-10-08', '2026-11-01', '2026-12-08', '2026-12-09', '2026-12-25',
  '2027-01-01', '2027-03-25', '2027-03-26', '2027-05-01', '2027-06-07', '2027-06-29', '2027-07-23', '2027-07-28',
  '2027-07-29', '2027-08-06', '2027-08-30', '2027-10-08', '2027-11-01', '2027-12-08', '2027-12-09', '2027-12-25'
]);
