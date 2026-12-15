CREATE PROCEDURE sp_inbound_complete(IN p_id BIGINT UNSIGNED)
BEGIN
  UPDATE inbound_events SET status = 'done', last_error = NULL WHERE id = p_id;
END
