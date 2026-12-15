CREATE PROCEDURE sp_inbound_save_reply(IN p_id BIGINT UNSIGNED, IN p_reply TEXT)
BEGIN
  UPDATE inbound_events SET reply = p_reply WHERE id = p_id;
END
