CREATE PROCEDURE sp_faqs_search(IN p_query VARCHAR(300), IN p_limit INT UNSIGNED)
BEGIN
  SELECT id, category, question, answer,
         MATCH (question, answer) AGAINST (p_query IN NATURAL LANGUAGE MODE) AS score
  FROM faqs
  WHERE active = 1
    AND MATCH (question, answer) AGAINST (p_query IN NATURAL LANGUAGE MODE)
  ORDER BY score DESC, id
  LIMIT p_limit;
END
