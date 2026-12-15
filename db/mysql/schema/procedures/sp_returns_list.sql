CREATE PROCEDURE sp_returns_list(IN p_status VARCHAR(20), IN p_code VARCHAR(20), IN p_limit INT UNSIGNED)
BEGIN
  SELECT r.code, o.code AS order_code, r.reason, r.status, r.resolution_note, r.restocked, r.created_at, r.resolved_at,
         c.channel, c.external_id,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('productId', ri.product_id, 'name', p.name, 'quantity', ri.quantity))
          FROM return_items ri
          JOIN products p ON p.id = ri.product_id
          WHERE ri.return_id = r.id) AS items
  FROM returns r
  JOIN orders o ON o.id = r.order_id
  JOIN customers c ON c.id = r.customer_id
  WHERE (p_status IS NULL OR r.status = p_status)
    AND (p_code IS NULL OR r.code = p_code)
  ORDER BY r.created_at DESC, r.id DESC
  LIMIT p_limit;
END
