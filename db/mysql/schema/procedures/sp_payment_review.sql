CREATE PROCEDURE sp_payment_review(
  IN p_code VARCHAR(20),
  IN p_approved TINYINT,
  IN p_reason VARCHAR(300),
  IN p_notifications JSON
)
BEGIN
  DECLARE v_order_id BIGINT UNSIGNED;
  DECLARE v_status VARCHAR(20);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT id, status INTO v_order_id, v_status FROM orders WHERE code = p_code FOR UPDATE;

  IF v_order_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ORDER_NOT_FOUND';
  END IF;

  IF v_status NOT IN ('payment_review', 'confirmed')
     OR NOT EXISTS (SELECT 1 FROM payment_proofs WHERE order_id = v_order_id AND status = 'pending') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ORDER_NOT_IN_REVIEW';
  END IF;

  UPDATE payment_proofs
  SET status = IF(p_approved = 1, 'approved', 'rejected'),
      rejection_reason = IF(p_approved = 1, NULL, p_reason),
      reviewed_at = CURRENT_TIMESTAMP(3)
  WHERE order_id = v_order_id AND status = 'pending';

  UPDATE orders SET status = IF(p_approved = 1, 'confirmed', 'pending_payment') WHERE id = v_order_id;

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

  SELECT code, status FROM orders WHERE id = v_order_id;
END
