UPDATE products p
JOIN (
  SELECT 'CEM-PORT-I-42' AS sku, 'Cemento Portland Tipo I (Bolsa 42.5 kg)' AS name, 'Cemento de alta resistencia ideal para estructuras, muros y pisos.' AS description, 28.50 AS price, 10 AS stock, 'bolsa' AS unit
  UNION ALL SELECT 'FIE-CORR-12-9M', 'Fierro Corrugado 1/2" x 9 m', 'Varilla de acero corrugado para refuerzo de concreto en obras de construcción.', 32.00, 10, 'unidad'
  UNION ALL SELECT 'CLA-ACE-2-1KG', 'Clavo de acero 2" (caja x 1 kg)', 'Clavos galvanizados para carpintería y estructuras livianas.', 9.90, 10, 'caja'
  UNION ALL SELECT 'PIN-LAT-BLA-1GL', 'Pintura Látex Blanca 1 galón', 'Pintura de acabado mate para interiores, de fácil aplicación y secado rápido.', 45.00, 5, 'galón'
  UNION ALL SELECT 'BRO-SIN-2', 'Brocha de 2" de cerda sintética', 'Brocha económica y duradera, ideal para pintura en muros y superficies lisas.', 8.50, 5, 'unidad'
  UNION ALL SELECT 'TAL-PER-12-710W', 'Taladro Percutor 1/2" 710W (marca Truper)', 'Taladro eléctrico de doble función (perforar y percutir) con mango auxiliar.', 189.00, 3, 'unidad'
  UNION ALL SELECT 'CIN-MET-5M', 'Cinta Métrica de 5 metros', 'Cinta de acero retráctil con gancho imantado y carcasa ergonómica.', 17.00, 8, 'unidad'
  UNION ALL SELECT 'LLA-STI-14', 'Llave Stillson 14" (ajustable)', 'Llave ajustable para tuberías metálicas, de cuerpo robusto y dientes templados.', 46.00, 1, 'unidad'
  UNION ALL SELECT 'GUA-NIT-PAR', 'Guantes de Seguridad de Nitrilo (par)', 'Guantes resistentes a cortes y productos químicos, ideales para trabajos industriales.', 11.50, 1, 'par'
  UNION ALL SELECT 'FOC-LED-12W-E27', 'Foco LED 12W rosca E27 (luz fría)', 'Foco LED de bajo consumo y larga duración, equivalente a 100W incandescente.', 7.90, 4, 'unidad'
) AS catalog ON catalog.sku = p.sku
LEFT JOIN (
  SELECT oi.product_id, SUM(oi.quantity) AS reserved
  FROM order_items oi
  JOIN orders o ON o.id = oi.order_id
  WHERE o.status = 'pending_payment'
  GROUP BY oi.product_id
) AS pending ON pending.product_id = p.id
SET p.name = catalog.name,
    p.description = catalog.description,
    p.price = catalog.price,
    p.unit = catalog.unit,
    p.active = 1,
    p.stock = GREATEST(catalog.stock - COALESCE(pending.reserved, 0), 0);
