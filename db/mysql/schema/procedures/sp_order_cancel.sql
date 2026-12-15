CREATE PROCEDURE sp_order_cancel(IN p_code VARCHAR(20), IN p_customer_id BIGINT UNSIGNED)
BEGIN
  DECLARE v_order_id BIGINT UNSIGNED;
  DECLARE v_status VARCHAR(20);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT id, status INTO v_order_id, v_status
  FROM orders
  WHERE code = p_code AND (p_customer_id IS NULL OR customer_id = p_customer_id)
  FOR UPDATE;

  IF v_order_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ORDER_NOT_FOUND';
  END IF;

  IF v_status = 'delivered' OR (p_customer_id IS NOT NULL AND v_status IN ('payment_review', 'confirmed')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ORDER_NOT_CANCELLABLE';
  END IF;

  IF v_status <> 'cancelled' THEN
    UPDATE products p
    JOIN order_items oi ON oi.product_id = p.id
    SET p.stock = p.stock + oi.quantity
    WHERE oi.order_id = v_order_id;

    UPDATE orders SET status = 'cancelled' WHERE id = v_order_id;
  END IF;

  COMMIT;

  SELECT code, status FROM orders WHERE id = v_order_id;
END
