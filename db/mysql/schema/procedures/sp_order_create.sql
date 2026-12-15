CREATE PROCEDURE sp_order_create(
  IN p_customer_id BIGINT UNSIGNED,
  IN p_conversation_id BIGINT UNSIGNED,
  IN p_draft_id CHAR(36),
  IN p_full_name VARCHAR(150),
  IN p_phone VARCHAR(20),
  IN p_address VARCHAR(255),
  IN p_items JSON,
  IN p_expected_total DECIMAL(10,2),
  IN p_notifications JSON
)
BEGIN
  DECLARE v_order_id BIGINT UNSIGNED;
  DECLARE v_code VARCHAR(20);
  DECLARE v_lines INT DEFAULT 0;
  DECLARE v_invalid INT DEFAULT 0;
  DECLARE v_updated INT DEFAULT 0;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SELECT id INTO v_order_id FROM orders WHERE draft_id = p_draft_id AND customer_id = p_customer_id;
  SET v_updated = 0;

  IF v_order_id IS NULL THEN
    IF p_items IS NULL OR JSON_TYPE(p_items) <> 'ARRAY' OR JSON_LENGTH(p_items) = 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INVALID_ITEMS';
    END IF;

    IF NULLIF(TRIM(p_full_name), '') IS NULL OR NULLIF(TRIM(p_phone), '') IS NULL
      OR NULLIF(TRIM(p_address), '') IS NULL THEN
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

    INSERT INTO orders (code, customer_id, draft_id, full_name, phone, address, status, total)
    VALUES (fn_generate_order_code(), p_customer_id, p_draft_id, TRIM(p_full_name), TRIM(p_phone), TRIM(p_address), 'pending_payment', 0);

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

    IF p_expected_total IS NOT NULL AND fn_order_total(v_order_id) <> p_expected_total THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PRICE_CHANGED';
    END IF;

    SELECT code INTO v_code FROM orders WHERE id = v_order_id;

    UPDATE conversations
    SET state = JSON_SET(state, '$.draft', JSON_OBJECT('items', JSON_ARRAY()), '$.draftId', CAST('null' AS JSON), '$.lastOrderCode', v_code),
        last_activity_at = CURRENT_TIMESTAMP(3)
    WHERE id = p_conversation_id AND customer_id = p_customer_id;

    INSERT INTO notifications (channel, recipient, subject, body)
    SELECT j.channel, j.recipient, REPLACE(j.subject, '{{code}}', v_code), REPLACE(j.body, '{{code}}', v_code)
    FROM JSON_TABLE(
      p_notifications, '$[*]' COLUMNS (
        channel VARCHAR(20) PATH '$.channel',
        recipient VARCHAR(254) PATH '$.recipient',
        subject VARCHAR(200) PATH '$.subject',
        body TEXT PATH '$.body'
      )
    ) AS j;

    COMMIT;
  END IF;

  SELECT id, code, customer_id, full_name, phone, address, status, total, created_at, delivered_at
  FROM orders
  WHERE id = v_order_id;

  SELECT oi.product_id, p.sku, p.name, p.unit, oi.quantity, oi.unit_price, oi.subtotal
  FROM order_items oi
  JOIN products p ON p.id = oi.product_id
  WHERE oi.order_id = v_order_id
  ORDER BY p.id;
END
