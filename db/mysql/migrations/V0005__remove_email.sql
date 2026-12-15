DELETE FROM notifications WHERE channel = 'email';

ALTER TABLE notifications
  MODIFY COLUMN channel ENUM('messenger') NOT NULL;

ALTER TABLE customers
  DROP COLUMN email;

ALTER TABLE orders
  DROP COLUMN email;
