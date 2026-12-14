CREATE PROCEDURE sp_customer_upsert(IN p_channel VARCHAR(20), IN p_external_id VARCHAR(100))
BEGIN
  INSERT INTO customers (channel, external_id)
  VALUES (p_channel, p_external_id)
  ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id);

  SELECT id, channel, external_id, full_name, phone, address, created_at, updated_at
  FROM customers
  WHERE id = LAST_INSERT_ID();
END
