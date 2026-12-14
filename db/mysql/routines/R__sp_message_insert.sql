CREATE PROCEDURE sp_message_insert(
  IN p_conversation_id BIGINT UNSIGNED,
  IN p_role VARCHAR(10),
  IN p_content MEDIUMTEXT,
  IN p_tool_name VARCHAR(64),
  IN p_tool_payload JSON,
  IN p_tokens INT UNSIGNED
)
BEGIN
  INSERT INTO messages (conversation_id, role, content, tool_name, tool_payload, tokens)
  VALUES (p_conversation_id, p_role, COALESCE(p_content, ''), p_tool_name, p_tool_payload, p_tokens);

  UPDATE conversations
  SET last_activity_at = CURRENT_TIMESTAMP(3)
  WHERE id = p_conversation_id;

  SELECT LAST_INSERT_ID() AS id;
END
