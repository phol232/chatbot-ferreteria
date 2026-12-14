CREATE PROCEDURE sp_products_search(IN p_query VARCHAR(200), IN p_limit INT UNSIGNED)
BEGIN
  SELECT id, sku, name, description, price, stock, unit,
         MATCH (name, description) AGAINST (p_query IN NATURAL LANGUAGE MODE) AS score
  FROM products
  WHERE active = 1
    AND MATCH (name, description) AGAINST (p_query IN NATURAL LANGUAGE MODE)
  ORDER BY score DESC, id
  LIMIT p_limit;
END
