CREATE PROCEDURE sp_conversation_messages_by_external(
  IN p_channel VARCHAR(20),
  IN p_external_id VARCHAR(100),
  IN p_limit INT UNSIGNED
)
BEGIN
  SELECT id, conversation_id, role, content, tool_name, tool_payload, tokens, created_at
  FROM (
    SELECT m.id, m.conversation_id, m.role, m.content, m.tool_name, m.tool_payload, m.tokens, m.created_at
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    JOIN customers cu ON cu.id = c.customer_id
    WHERE cu.channel = p_channel
      AND cu.external_id = p_external_id
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT p_limit
  ) AS recent
  ORDER BY created_at ASC, id ASC;
END
