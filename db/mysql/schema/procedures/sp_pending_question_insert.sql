CREATE PROCEDURE sp_pending_question_insert(IN p_conversation_id BIGINT UNSIGNED, IN p_question VARCHAR(1000))
BEGIN
  DECLARE v_customer_id BIGINT UNSIGNED;

  SELECT customer_id INTO v_customer_id FROM conversations WHERE id = p_conversation_id;

  IF v_customer_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'CONVERSATION_NOT_FOUND';
  END IF;

  INSERT INTO pending_questions (conversation_id, customer_id, question)
  VALUES (p_conversation_id, v_customer_id, TRIM(p_question));

  SELECT id, conversation_id, customer_id, question, status, created_at
  FROM pending_questions
  WHERE id = LAST_INSERT_ID();
END
