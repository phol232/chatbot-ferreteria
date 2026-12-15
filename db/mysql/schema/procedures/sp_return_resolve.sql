CREATE PROCEDURE sp_return_resolve(
  IN p_code VARCHAR(20),
  IN p_approved TINYINT,
  IN p_note VARCHAR(500),
  IN p_restock TINYINT,
  IN p_notifications JSON
)
BEGIN
  DECLARE v_return_id BIGINT UNSIGNED;
  DECLARE v_status VARCHAR(20);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT id, status INTO v_return_id, v_status FROM returns WHERE code = p_code FOR UPDATE;

  IF v_return_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RETURN_NOT_FOUND';
  END IF;

  IF v_status <> 'requested' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RETURN_ALREADY_RESOLVED';
  END IF;

  IF p_approved = 1 AND p_restock = 1 THEN
    UPDATE products p
    JOIN return_items ri ON ri.product_id = p.id
    SET p.stock = p.stock + ri.quantity
    WHERE ri.return_id = v_return_id;
  END IF;

  UPDATE returns
  SET status = IF(p_approved = 1, 'approved', 'rejected'),
      resolution_note = p_note,
      restocked = IF(p_approved = 1 AND p_restock = 1, 1, 0),
      resolved_at = CURRENT_TIMESTAMP(3)
  WHERE id = v_return_id;

  INSERT INTO notifications (channel, recipient, subject, body)
  SELECT j.channel, j.recipient, j.subject, j.body
  FROM JSON_TABLE(
    p_notifications, '$[*]' COLUMNS (
      channel VARCHAR(20) PATH '$.channel',
      recipient VARCHAR(254) PATH '$.recipient',
      subject VARCHAR(200) PATH '$.subject',
      body TEXT PATH '$.body'
    )
  ) AS j;

  COMMIT;

  SELECT code, status FROM returns WHERE id = v_return_id;
END
