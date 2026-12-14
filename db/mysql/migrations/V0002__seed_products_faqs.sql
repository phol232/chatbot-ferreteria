INSERT INTO products (sku, name, description, price, stock, unit) VALUES
  ('CEM-PORT-I-42', 'Cemento Portland Tipo I (Bolsa 42.5 kg)', 'Cemento de alta resistencia ideal para estructuras, muros y pisos.', 28.50, 10, 'bolsa'),
  ('FIE-CORR-12-9M', 'Fierro Corrugado 1/2" x 9 m', 'Varilla de acero corrugado para refuerzo de concreto en obras de construcción.', 32.00, 10, 'unidad'),
  ('CLA-ACE-2-1KG', 'Clavo de acero 2" (caja x 1 kg)', 'Clavos galvanizados para carpintería y estructuras livianas.', 9.90, 10, 'caja'),
  ('PIN-LAT-BLA-1GL', 'Pintura Látex Blanca 1 galón', 'Pintura de acabado mate para interiores, de fácil aplicación y secado rápido.', 45.00, 5, 'galón'),
  ('BRO-SIN-2', 'Brocha de 2" de cerda sintética', 'Brocha económica y duradera, ideal para pintura en muros y superficies lisas.', 8.50, 5, 'unidad'),
  ('TAL-PER-12-710W', 'Taladro Percutor 1/2" 710W (marca Truper)', 'Taladro eléctrico de doble función (perforar y percutir) con mango auxiliar.', 189.00, 3, 'unidad'),
  ('CIN-MET-5M', 'Cinta Métrica de 5 metros', 'Cinta de acero retráctil con gancho imantado y carcasa ergonómica.', 17.00, 8, 'unidad'),
  ('LLA-STI-14', 'Llave Stillson 14" (ajustable)', 'Llave ajustable para tuberías metálicas, de cuerpo robusto y dientes templados.', 46.00, 1, 'unidad'),
  ('GUA-NIT-PAR', 'Guantes de Seguridad de Nitrilo (par)', 'Guantes resistentes a cortes y productos químicos, ideales para trabajos industriales.', 11.50, 1, 'par'),
  ('FOC-LED-12W-E27', 'Foco LED 12W rosca E27 (luz fría)', 'Foco LED de bajo consumo y larga duración, equivalente a 100W incandescente.', 7.90, 4, 'unidad');

INSERT INTO faqs (category, question, answer) VALUES
  ('productos', '¿Qué es el fierro corrugado y para qué se utiliza en construcción?', 'El fierro corrugado es una varilla de acero con relieves en su superficie que mejora la adherencia al concreto. Se usa como refuerzo estructural en columnas, vigas y losas.'),
  ('productos', '¿Qué tipo de cemento se recomienda para estructuras resistentes?', 'Para estructuras que requieren alta resistencia, se recomienda el Cemento Portland Tipo I, por su durabilidad y desempeño en obras generales.'),
  ('productos', '¿Qué ventajas tiene usar pintura látex en interiores?', 'La pintura látex es ideal para interiores por su bajo olor, fácil aplicación, rápido secado y posibilidad de limpieza sin dañar el acabado.'),
  ('productos', '¿Qué herramientas básicas se necesitan para trabajos domésticos?', 'Las herramientas esenciales incluyen taladro, cinta métrica, brochas, llave ajustable, guantes de seguridad y destornilladores.'),
  ('productos', '¿Qué beneficios ofrece un foco LED frente a uno tradicional?', 'Los focos LED consumen menos energía, duran más tiempo y generan menos calor, lo que los hace más eficientes y seguros.'),
  ('servicios', '¿Qué información se necesita para registrar un pedido?', 'Para registrar un pedido se requiere nombre completo, número de celular, dirección de entrega y una descripción clara de los productos.'),
  ('servicios', '¿La ferretería ofrece servicio de entrega a domicilio?', 'Sí, la ferretería ofrece servicio de entrega a domicilio.'),
  ('servicios', '¿Qué métodos de pago aceptan?', 'Aceptamos transferencias, Yape y Plin.'),
  ('horarios', '¿Cuál es el horario de atención?', 'Atendemos de lunes a sábado entre 8:00 a.m. y 6:00 p.m.'),
  ('horarios', '¿Atienden los domingos o feriados?', 'No atendemos domingos ni feriados.'),
  ('horarios', '¿Puedo dejar un pedido fuera del horario de atención?', 'Sí, puedes dejar tu solicitud. Será atendida en el siguiente horario hábil.');
