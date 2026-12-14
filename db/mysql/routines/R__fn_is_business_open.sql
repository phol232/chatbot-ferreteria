CREATE FUNCTION fn_is_business_open(p_local DATETIME)
RETURNS TINYINT(1)
NOT DETERMINISTIC
READS SQL DATA
BEGIN
  RETURN DAYOFWEEK(p_local) <> 1
    AND NOT EXISTS (SELECT 1 FROM holidays WHERE holiday_date = DATE(p_local))
    AND TIME(p_local) >= '08:00:00'
    AND TIME(p_local) < '18:00:00';
END
