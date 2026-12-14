CREATE PROCEDURE sp_order_by_customer_latest(IN p_customer_id BIGINT UNSIGNED, IN p_limit INT UNSIGNED)
BEGIN
  SELECT id, code, status, total, created_at
  FROM orders
  WHERE customer_id = p_customer_id
  ORDER BY created_at DESC, id DESC
  LIMIT p_limit;
END
