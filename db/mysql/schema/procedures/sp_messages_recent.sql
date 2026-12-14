CREATE PROCEDURE sp_messages_recent(IN p_conversation_id BIGINT UNSIGNED, IN p_limit INT UNSIGNED)
BEGIN
  SELECT id, conversation_id, role, content, tool_name, tool_payload, tokens, created_at
  FROM (
    SELECT id, conversation_id, role, content, tool_name, tool_payload, tokens, created_at
    FROM messages
    WHERE conversation_id = p_conversation_id
    ORDER BY created_at DESC, id DESC
    LIMIT p_limit
  ) AS recent
  ORDER BY created_at ASC, id ASC;
END
