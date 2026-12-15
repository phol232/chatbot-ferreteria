CREATE PROCEDURE sp_inbound_claim(IN p_lease_seconds INT UNSIGNED)
BEGIN
  DECLARE v_id BIGINT UNSIGNED;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
  START TRANSACTION;

  SELECT e.id INTO v_id
  FROM inbound_events e
  WHERE e.status = 'received'
    AND e.next_attempt_at <= CURRENT_TIMESTAMP(3)
    AND NOT EXISTS (
      SELECT 1 FROM inbound_events x
      WHERE x.sender_id = e.sender_id AND x.status = 'received' AND x.id < e.id
    )
  ORDER BY e.id
  LIMIT 1
  FOR UPDATE OF e SKIP LOCKED;

  IF v_id IS NOT NULL THEN
    UPDATE inbound_events
    SET attempts = attempts + 1,
        next_attempt_at = CURRENT_TIMESTAMP(3) + INTERVAL p_lease_seconds SECOND
    WHERE id = v_id;
  END IF;

  COMMIT;

  SELECT id, mid, sender_id, kind, text, attachment_url, reply, attempts
  FROM inbound_events
  WHERE id = v_id;
END
