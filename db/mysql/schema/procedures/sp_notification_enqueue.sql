CREATE PROCEDURE sp_notification_enqueue(
  IN p_channel VARCHAR(20),
  IN p_recipient VARCHAR(254),
  IN p_subject VARCHAR(200),
  IN p_body TEXT
)
BEGIN
  INSERT INTO notifications (channel, recipient, subject, body)
  SELECT p_channel, p_recipient, p_subject, p_body
  FROM DUAL
  WHERE NOT EXISTS (
    SELECT 1 FROM notifications
    WHERE status = 'pending' AND channel = p_channel AND recipient = p_recipient AND subject <=> p_subject
  );

  SELECT ROW_COUNT() AS inserted;
END
