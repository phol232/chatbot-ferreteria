CREATE PROCEDURE sp_inbound_fail(
  IN p_id BIGINT UNSIGNED,
  IN p_error VARCHAR(500),
  IN p_retry_seconds INT UNSIGNED,
  IN p_max_attempts INT UNSIGNED
)
BEGIN
  UPDATE inbound_events
  SET status = IF(attempts >= p_max_attempts, 'failed', 'received'),
      last_error = p_error,
      next_attempt_at = CURRENT_TIMESTAMP(3) + INTERVAL p_retry_seconds SECOND
  WHERE id = p_id;
END
