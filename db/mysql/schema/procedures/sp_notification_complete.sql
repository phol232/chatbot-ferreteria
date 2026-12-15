CREATE PROCEDURE sp_notification_complete(IN p_id BIGINT UNSIGNED)
BEGIN
  UPDATE notifications SET status = 'sent', sent_at = CURRENT_TIMESTAMP(3), last_error = NULL WHERE id = p_id;
END
