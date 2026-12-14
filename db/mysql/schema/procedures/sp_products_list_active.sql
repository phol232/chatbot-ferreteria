CREATE PROCEDURE sp_products_list_active()
BEGIN
  SELECT id, sku, name, description, price, stock, unit, content_hash
  FROM products
  WHERE active = 1
  ORDER BY id;
END
