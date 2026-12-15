CREATE PROCEDURE sp_return_request(
  IN p_customer_id BIGINT UNSIGNED,
  IN p_order_code VARCHAR(20),
  IN p_items JSON,
  IN p_reason VARCHAR(500),
  IN p_window_days INT UNSIGNED
)
BEGIN
  DECLARE v_order_id BIGINT UNSIGNED;
  DECLARE v_status VARCHAR(20);
  DECLARE v_delivered_at DATETIME(3);
  DECLARE v_return_id BIGINT UNSIGNED;
  DECLARE v_invalid INT DEFAULT 0;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT id, status, delivered_at INTO v_order_id, v_status, v_delivered_at
  FROM orders
  WHERE code = p_order_code AND customer_id = p_customer_id
  FOR UPDATE;

  IF v_order_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ORDER_NOT_FOUND';
  END IF;

  IF v_status <> 'delivered' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ORDER_NOT_DELIVERED';
  END IF;

  IF v_delivered_at < CURRENT_TIMESTAMP(3) - INTERVAL p_window_days DAY THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RETURN_WINDOW_EXPIRED';
  END IF;

  IF EXISTS (SELECT 1 FROM returns WHERE order_id = v_order_id AND status = 'requested') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RETURN_ALREADY_OPEN';
  END IF;

  INSERT INTO returns (code, order_id, customer_id, reason)
  VALUES (fn_generate_return_code(), v_order_id, p_customer_id, TRIM(p_reason));

  SET v_return_id = LAST_INSERT_ID();

  IF p_items IS NULL OR JSON_LENGTH(p_items) = 0 THEN
    INSERT INTO return_items (return_id, product_id, quantity)
    SELECT v_return_id, oi.product_id, oi.quantity - COALESCE(r.returned, 0)
    FROM order_items oi
    LEFT JOIN (
      SELECT ri.product_id, SUM(ri.quantity) AS returned
      FROM return_items ri
      JOIN returns x ON x.id = ri.return_id
      WHERE x.order_id = v_order_id AND x.status = 'approved'
      GROUP BY ri.product_id
    ) AS r ON r.product_id = oi.product_id
    WHERE oi.order_id = v_order_id AND oi.quantity > COALESCE(r.returned, 0);
  ELSE
    SELECT COUNT(*) INTO v_invalid
    FROM (
      SELECT j.product_id, SUM(j.quantity) AS quantity
      FROM JSON_TABLE(
        p_items, '$[*]' COLUMNS (
          product_id BIGINT UNSIGNED PATH '$.product_id',
          quantity INT PATH '$.quantity'
        )
      ) AS j
      GROUP BY j.product_id
    ) AS i
    LEFT JOIN order_items oi ON oi.order_id = v_order_id AND oi.product_id = i.product_id
    LEFT JOIN (
      SELECT ri.product_id, SUM(ri.quantity) AS returned
      FROM return_items ri
      JOIN returns x ON x.id = ri.return_id
      WHERE x.order_id = v_order_id AND x.status = 'approved'
      GROUP BY ri.product_id
    ) AS r ON r.product_id = i.product_id
    WHERE oi.product_id IS NULL OR i.quantity <= 0 OR i.quantity > oi.quantity - COALESCE(r.returned, 0);

    IF v_invalid > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INVALID_RETURN_ITEMS';
    END IF;

    INSERT INTO return_items (return_id, product_id, quantity)
    SELECT v_return_id, j.product_id, SUM(j.quantity)
    FROM JSON_TABLE(
      p_items, '$[*]' COLUMNS (
        product_id BIGINT UNSIGNED PATH '$.product_id',
        quantity INT PATH '$.quantity'
      )
    ) AS j
    GROUP BY j.product_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM return_items WHERE return_id = v_return_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INVALID_RETURN_ITEMS';
  END IF;

  COMMIT;

  SELECT code, status FROM returns WHERE id = v_return_id;
END
