CREATE PROCEDURE sp_conversation_get_or_create(IN p_customer_id BIGINT UNSIGNED)
BEGIN
  INSERT INTO conversations (customer_id)
  VALUES (p_customer_id)
  ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id);

  SELECT id, customer_id, state, last_activity_at, created_at
  FROM conversations
  WHERE id = LAST_INSERT_ID();
END
