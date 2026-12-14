CREATE PROCEDURE sp_customer_update_contact(
  IN p_customer_id BIGINT UNSIGNED,
  IN p_full_name VARCHAR(150),
  IN p_phone VARCHAR(20),
  IN p_address VARCHAR(255)
)
BEGIN
  UPDATE customers
  SET full_name = COALESCE(NULLIF(TRIM(p_full_name), ''), full_name),
      phone = COALESCE(NULLIF(TRIM(p_phone), ''), phone),
      address = COALESCE(NULLIF(TRIM(p_address), ''), address)
  WHERE id = p_customer_id;

  IF ROW_COUNT() = 0 AND NOT EXISTS (SELECT 1 FROM customers WHERE id = p_customer_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'CUSTOMER_NOT_FOUND';
  END IF;

  SELECT id, channel, external_id, full_name, phone, address, created_at, updated_at
  FROM customers
  WHERE id = p_customer_id;
END
