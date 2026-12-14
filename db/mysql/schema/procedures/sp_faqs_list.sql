CREATE PROCEDURE sp_faqs_list()
BEGIN
  SELECT id, category, question, answer, content_hash
  FROM faqs
  WHERE active = 1
  ORDER BY id;
END
