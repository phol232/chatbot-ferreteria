ALTER TABLE customers
  ADD COLUMN email VARCHAR(254) NULL AFTER phone;

ALTER TABLE orders
  ADD COLUMN draft_id CHAR(36) NULL AFTER customer_id,
  ADD COLUMN email VARCHAR(254) NULL AFTER phone,
  MODIFY COLUMN status ENUM('pending_payment', 'payment_review', 'confirmed', 'cancelled', 'delivered') NOT NULL DEFAULT 'pending_payment',
  ADD COLUMN delivered_at DATETIME(3) NULL AFTER total,
  ADD UNIQUE KEY uq_orders_draft (draft_id);

CREATE TABLE payment_proofs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  mime_type VARCHAR(40) NOT NULL,
  image_base64 MEDIUMTEXT NOT NULL,
  sha256 CHAR(64) NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  rejection_reason VARCHAR(300) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  reviewed_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payment_proofs_sha256 (sha256),
  KEY ix_payment_proofs_order (order_id, created_at),
  CONSTRAINT fk_payment_proofs_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE returns (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(20) NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  status ENUM('requested', 'approved', 'rejected') NOT NULL DEFAULT 'requested',
  resolution_note VARCHAR(500) NULL,
  restocked TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  resolved_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_returns_code (code),
  KEY ix_returns_order (order_id),
  KEY ix_returns_customer (customer_id),
  KEY ix_returns_status_created (status, created_at),
  CONSTRAINT fk_returns_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_returns_customer FOREIGN KEY (customer_id) REFERENCES customers (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_returns_restocked CHECK (restocked IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE return_items (
  return_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  PRIMARY KEY (return_id, product_id),
  KEY ix_return_items_product (product_id),
  CONSTRAINT fk_return_items_return FOREIGN KEY (return_id) REFERENCES returns (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_return_items_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ck_return_items_quantity CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE inbound_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  mid VARCHAR(191) NOT NULL,
  sender_id VARCHAR(100) NOT NULL,
  kind VARCHAR(20) NOT NULL,
  text VARCHAR(2000) NOT NULL DEFAULT '',
  attachment_url VARCHAR(2048) NULL,
  status ENUM('received', 'done', 'failed') NOT NULL DEFAULT 'received',
  reply TEXT NULL,
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  last_error VARCHAR(500) NULL,
  next_attempt_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_inbound_events_mid (mid),
  KEY ix_inbound_events_status_next (status, next_attempt_at),
  KEY ix_inbound_events_sender_status (sender_id, status, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO inbound_events (mid, sender_id, kind, status, created_at)
SELECT mid, '', 'text', 'done', received_at FROM processed_events;

DROP TABLE processed_events;

CREATE TABLE notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  channel ENUM('email', 'messenger') NOT NULL,
  recipient VARCHAR(254) NOT NULL,
  subject VARCHAR(200) NULL,
  body TEXT NOT NULL,
  status ENUM('pending', 'sent', 'failed') NOT NULL DEFAULT 'pending',
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  last_error VARCHAR(500) NULL,
  next_attempt_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  sent_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY ix_notifications_status_next (status, next_attempt_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
