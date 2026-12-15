CREATE PROCEDURE sp_payment_proof_latest(IN p_code VARCHAR(20))
BEGIN
  SELECT o.code, pp.mime_type, pp.image_base64, pp.status, pp.rejection_reason, pp.created_at, pp.reviewed_at
  FROM payment_proofs pp
  JOIN orders o ON o.id = pp.order_id
  WHERE o.code = p_code
  ORDER BY pp.id DESC
  LIMIT 1;
END
