CREATE PROCEDURE sp_product_check_availability(IN p_items JSON)
BEGIN
  IF p_items IS NULL OR JSON_TYPE(p_items) <> 'ARRAY' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INVALID_ITEMS';
  END IF;

  SELECT
    i.product_id,
    p.sku,
    p.name,
    p.price,
    p.unit,
    i.quantity AS requested,
    COALESCE(p.stock, 0) AS stock,
    (p.id IS NOT NULL) AS found,
    (p.id IS NOT NULL AND p.stock >= i.quantity) AS available,
    GREATEST(i.quantity - COALESCE(p.stock, 0), 0) AS missing
  FROM (
    SELECT j.product_id, SUM(j.quantity) AS quantity, MIN(j.ord) AS ord
    FROM JSON_TABLE(
      p_items, '$[*]' COLUMNS (
        ord FOR ORDINALITY,
        product_id BIGINT UNSIGNED PATH '$.product_id',
        quantity INT PATH '$.quantity'
      )
    ) AS j
    GROUP BY j.product_id
  ) AS i
  LEFT JOIN products p ON p.id = i.product_id AND p.active = 1
  ORDER BY i.ord;
END
