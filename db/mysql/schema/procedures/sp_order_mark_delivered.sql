CREATE PROCEDURE sp_order_mark_delivered(IN p_code VARCHAR(20))
BEGIN
  UPDATE orders
  SET status = 'delivered', delivered_at = CURRENT_TIMESTAMP(3)
  WHERE code = p_code AND status = 'confirmed';

  IF ROW_COUNT() = 0 THEN
    IF NOT EXISTS (SELECT 1 FROM orders WHERE code = p_code) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ORDER_NOT_FOUND';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM orders WHERE code = p_code AND status = 'delivered') THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ORDER_NOT_CONFIRMED';
    END IF;
  END IF;

  SELECT code, status FROM orders WHERE code = p_code;
END
