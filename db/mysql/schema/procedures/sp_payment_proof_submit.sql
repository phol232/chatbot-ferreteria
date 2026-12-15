CREATE PROCEDURE sp_payment_proof_submit(
  IN p_customer_id BIGINT UNSIGNED,
  IN p_code VARCHAR(20),
  IN p_mime_type VARCHAR(40),
  IN p_image_base64 MEDIUMTEXT,
  IN p_sha256 CHAR(64),
  IN p_notifications JSON
)
BEGIN
  DECLARE v_order_id BIGINT UNSIGNED;
  DECLARE v_existing BIGINT UNSIGNED;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT order_id INTO v_existing FROM payment_proofs WHERE sha256 = p_sha256;

  IF v_existing IS NOT NULL THEN
    SELECT id INTO v_order_id
    FROM orders
    WHERE id = v_existing AND (p_customer_id IS NULL OR customer_id = p_customer_id) AND status <> 'pending_payment';

    IF v_order_id IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PROOF_ALREADY_USED';
    END IF;
  ELSE
    SELECT id INTO v_order_id
    FROM orders
    WHERE (p_customer_id IS NULL OR customer_id = p_customer_id)
      AND (p_code IS NULL OR code = p_code)
      AND (p_customer_id IS NOT NULL OR p_code IS NOT NULL)
      AND status IN ('pending_payment', 'payment_review')
    ORDER BY status = 'pending_payment' DESC, id DESC
    LIMIT 1
    FOR UPDATE;

    IF v_order_id IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NO_PENDING_ORDER';
    END IF;

    INSERT INTO payment_proofs (order_id, mime_type, image_base64, sha256)
    VALUES (v_order_id, p_mime_type, p_image_base64, p_sha256);

    UPDATE orders SET status = 'confirmed' WHERE id = v_order_id;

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
  END IF;

  COMMIT;

  SELECT code, status, total FROM orders WHERE id = v_order_id;
END
