CREATE FUNCTION fn_conversation_lock(p_conversation_id BIGINT UNSIGNED, p_timeout INT)
RETURNS TINYINT(1)
NOT DETERMINISTIC
NO SQL
BEGIN
  RETURN COALESCE(GET_LOCK(CONCAT('conv:', p_conversation_id), p_timeout), 0);
END
