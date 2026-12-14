CREATE PROCEDURE sp_pending_questions_list(IN p_status VARCHAR(10), IN p_limit INT UNSIGNED)
BEGIN
  SELECT pq.id, pq.conversation_id, pq.customer_id, cu.channel, cu.external_id,
         pq.question, pq.status, pq.answer, pq.created_at, pq.answered_at
  FROM pending_questions pq
  JOIN customers cu ON cu.id = pq.customer_id
  WHERE p_status IS NULL OR pq.status = p_status
  ORDER BY pq.created_at DESC, pq.id DESC
  LIMIT p_limit;
END
