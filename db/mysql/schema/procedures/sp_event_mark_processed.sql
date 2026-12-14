CREATE PROCEDURE sp_event_mark_processed(IN p_mid VARCHAR(191))
BEGIN
  INSERT IGNORE INTO processed_events (mid) VALUES (p_mid);
  SELECT ROW_COUNT() AS inserted;
END
