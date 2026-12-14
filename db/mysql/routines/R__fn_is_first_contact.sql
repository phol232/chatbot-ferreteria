CREATE FUNCTION fn_is_first_contact(p_customer_id BIGINT UNSIGNED)
RETURNS TINYINT(1)
NOT DETERMINISTIC
READS SQL DATA
BEGIN
  RETURN NOT EXISTS (
    SELECT 1
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    WHERE c.customer_id = p_customer_id
      AND m.role = 'assistant'
  );
END
