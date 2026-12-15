CREATE PROCEDURE sp_inbound_enqueue(
  IN p_mid VARCHAR(191),
  IN p_sender_id VARCHAR(100),
  IN p_kind VARCHAR(20),
  IN p_text VARCHAR(2000),
  IN p_attachment_url VARCHAR(2048)
)
BEGIN
  INSERT IGNORE INTO inbound_events (mid, sender_id, kind, text, attachment_url)
  VALUES (p_mid, p_sender_id, p_kind, p_text, p_attachment_url);

  SELECT ROW_COUNT() AS inserted;
END
