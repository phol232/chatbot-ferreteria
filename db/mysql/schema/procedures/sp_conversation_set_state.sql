CREATE PROCEDURE sp_conversation_set_state(IN p_conversation_id BIGINT UNSIGNED, IN p_state JSON)
BEGIN
  IF p_state IS NULL OR JSON_TYPE(p_state) <> 'OBJECT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INVALID_STATE';
  END IF;

  UPDATE conversations
  SET state = p_state,
      last_activity_at = CURRENT_TIMESTAMP(3)
  WHERE id = p_conversation_id;

  IF ROW_COUNT() = 0 AND NOT EXISTS (SELECT 1 FROM conversations WHERE id = p_conversation_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'CONVERSATION_NOT_FOUND';
  END IF;
END
