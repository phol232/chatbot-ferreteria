import mysql from 'mysql2/promise';

export function createMysqlPool(config) {
  const pool = mysql.createPool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    connectionLimit: config.poolSize,
    waitForConnections: true,
    queueLimit: 0,
    enableKeepAlive: true,
    timezone: 'Z',
    charset: 'utf8mb4_0900_ai_ci',
    allowPublicKeyRetrieval: config.allowPublicKeyRetrieval,
    supportBigNumbers: true,
    bigNumberStrings: false
  });
  pool.pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+00:00'");
  });
  return pool;
}
