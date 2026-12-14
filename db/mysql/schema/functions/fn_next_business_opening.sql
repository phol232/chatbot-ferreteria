CREATE FUNCTION fn_next_business_opening(p_local DATETIME)
RETURNS DATETIME
NOT DETERMINISTIC
READS SQL DATA
BEGIN
  DECLARE v_day DATE;
  DECLARE v_guard INT DEFAULT 0;

  IF fn_is_business_open(p_local) THEN
    RETURN p_local;
  END IF;

  SET v_day = DATE(p_local);
  IF TIME(p_local) >= '08:00:00' THEN
    SET v_day = v_day + INTERVAL 1 DAY;
  END IF;

  WHILE (DAYOFWEEK(v_day) = 1 OR EXISTS (SELECT 1 FROM holidays WHERE holiday_date = v_day)) AND v_guard < 31 DO
    SET v_day = v_day + INTERVAL 1 DAY;
    SET v_guard = v_guard + 1;
  END WHILE;

  RETURN TIMESTAMP(v_day, '08:00:00');
END
