CREATE PROCEDURE sp_order_get_by_code(IN p_code VARCHAR(20))
BEGIN
  SELECT id, code, customer_id, full_name, phone, address, status, total, created_at, delivered_at
  FROM orders
  WHERE code = p_code;

  SELECT oi.product_id, p.sku, p.name, p.unit, oi.quantity, oi.unit_price, oi.subtotal
  FROM order_items oi
  JOIN orders o ON o.id = oi.order_id
  JOIN products p ON p.id = oi.product_id
  WHERE o.code = p_code
  ORDER BY p.id;

  SELECT c.channel, c.external_id
  FROM orders o
  JOIN customers c ON c.id = o.customer_id
  WHERE o.code = p_code;
END
