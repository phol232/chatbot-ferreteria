CREATE PROCEDURE sp_order_expire_unpaid(IN p_hours INT UNSIGNED)
BEGIN
  DECLARE v_done INT DEFAULT 0;
  DECLARE v_order_id BIGINT UNSIGNED;
  DECLARE v_count INT DEFAULT 0;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  expiry: LOOP
    SET v_order_id = NULL;

    SELECT id INTO v_order_id
    FROM orders
    WHERE status = 'pending_payment' AND updated_at < CURRENT_TIMESTAMP(3) - INTERVAL p_hours HOUR
    ORDER BY id
    LIMIT 1
    FOR UPDATE SKIP LOCKED;

    IF v_order_id IS NULL OR v_count >= 100 THEN
      LEAVE expiry;
    END IF;

    UPDATE products p
    JOIN order_items oi ON oi.product_id = p.id
    SET p.stock = p.stock + oi.quantity
    WHERE oi.order_id = v_order_id;

    UPDATE orders SET status = 'cancelled' WHERE id = v_order_id;
    SET v_count = v_count + 1;
  END LOOP;

  COMMIT;

  SELECT v_count AS expired;
END
