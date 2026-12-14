CREATE PROCEDURE sp_order_create(
  IN p_customer_id BIGINT UNSIGNED,
  IN p_full_name VARCHAR(150),
  IN p_phone VARCHAR(20),
  IN p_address VARCHAR(255),
  IN p_items JSON
)
BEGIN
  DECLARE v_order_id BIGINT UNSIGNED;
  DECLARE v_lines INT DEFAULT 0;
  DECLARE v_invalid INT DEFAULT 0;
  DECLARE v_updated INT DEFAULT 0;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_items IS NULL OR JSON_TYPE(p_items) <> 'ARRAY' OR JSON_LENGTH(p_items) = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INVALID_ITEMS';
  END IF;

  IF NULLIF(TRIM(p_full_name), '') IS NULL OR NULLIF(TRIM(p_phone), '') IS NULL OR NULLIF(TRIM(p_address), '') IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'MISSING_CUSTOMER_DETAILS';
  END IF;

  SELECT COUNT(DISTINCT j.product_id), SUM(j.product_id IS NULL OR j.quantity IS NULL OR j.quantity <= 0)
  INTO v_lines, v_invalid
  FROM JSON_TABLE(
    p_items, '$[*]' COLUMNS (
      product_id BIGINT UNSIGNED PATH '$.product_id',
      quantity INT PATH '$.quantity'
    )
  ) AS j;

  IF v_invalid > 0 OR v_lines = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INVALID_ITEMS';
  END IF;

  START TRANSACTION;

  UPDATE products p
  JOIN (
    SELECT j.product_id, SUM(j.quantity) AS quantity
    FROM JSON_TABLE(
      p_items, '$[*]' COLUMNS (
        product_id BIGINT UNSIGNED PATH '$.product_id',
        quantity INT PATH '$.quantity'
      )
    ) AS j
    GROUP BY j.product_id
  ) AS i ON i.product_id = p.id
  SET p.stock = p.stock - i.quantity
  WHERE p.active = 1
    AND p.stock >= i.quantity;

  SET v_updated = ROW_COUNT();

  IF v_updated <> v_lines THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INSUFFICIENT_STOCK';
  END IF;

  INSERT INTO orders (code, customer_id, full_name, phone, address, status, total)
  VALUES (fn_generate_order_code(), p_customer_id, TRIM(p_full_name), TRIM(p_phone), TRIM(p_address), 'confirmed', 0);

  SET v_order_id = LAST_INSERT_ID();

  INSERT INTO order_items (order_id, product_id, quantity, unit_price, subtotal)
  SELECT v_order_id, p.id, i.quantity, p.price, p.price * i.quantity
  FROM products p
  JOIN (
    SELECT j.product_id, SUM(j.quantity) AS quantity
    FROM JSON_TABLE(
      p_items, '$[*]' COLUMNS (
        product_id BIGINT UNSIGNED PATH '$.product_id',
        quantity INT PATH '$.quantity'
      )
    ) AS j
    GROUP BY j.product_id
  ) AS i ON i.product_id = p.id;

  UPDATE orders SET total = fn_order_total(v_order_id) WHERE id = v_order_id;

  COMMIT;

  SELECT id, code, customer_id, full_name, phone, address, status, total, created_at
  FROM orders
  WHERE id = v_order_id;

  SELECT oi.product_id, p.sku, p.name, p.unit, oi.quantity, oi.unit_price, oi.subtotal
  FROM order_items oi
  JOIN products p ON p.id = oi.product_id
  WHERE oi.order_id = v_order_id
  ORDER BY p.id;
END
