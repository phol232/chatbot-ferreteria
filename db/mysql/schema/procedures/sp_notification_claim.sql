CREATE PROCEDURE sp_notification_claim(IN p_channels VARCHAR(50), IN p_lease_seconds INT UNSIGNED)
BEGIN
  DECLARE v_id BIGINT UNSIGNED;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
  START TRANSACTION;

  SELECT id INTO v_id
  FROM notifications
  WHERE status = 'pending'
    AND next_attempt_at <= CURRENT_TIMESTAMP(3)
    AND FIND_IN_SET(channel, p_channels) > 0
  ORDER BY id
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF v_id IS NOT NULL THEN
    UPDATE notifications
    SET attempts = attempts + 1,
        next_attempt_at = CURRENT_TIMESTAMP(3) + INTERVAL p_lease_seconds SECOND
    WHERE id = v_id;
  END IF;

  COMMIT;

  SELECT id, channel, recipient, subject, body, attempts
  FROM notifications
  WHERE id = v_id;
END
