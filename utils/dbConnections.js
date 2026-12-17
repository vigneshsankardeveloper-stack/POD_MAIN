const { Sequelize } = require("sequelize");
const mysql = require("mysql2/promise");
const { registerAuditHooks } = require("./audit");

const connectionCache = {};

const assertSafeName = (databaseName) => {
  if (!/^[A-Za-z0-9_]+$/.test(databaseName || "")) {
    throw new Error(`Invalid database name: ${databaseName}`);
  }
};

// Creates the database if it does not exist yet (runs once at startup).
const createDatabaseIfMissing = async (databaseName) => {
  assertSafeName(databaseName);
  const connection = await mysql.createConnection({
    host: process.env.HOST_NAME,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER_NAME,
    password: process.env.DB_PASSWORD,
  });
  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await connection.end();
  }
};

// Returns a cached Sequelize instance for the given database.
const initializeDBConnection = (databaseName) => {
  assertSafeName(databaseName);
  if (!connectionCache[databaseName]) {
    connectionCache[databaseName] = new Sequelize(
      databaseName,
      process.env.DB_USER_NAME,
      process.env.DB_PASSWORD,
      {
        host: process.env.HOST_NAME,
        port: Number(process.env.DB_PORT) || 3306,
        dialect: "mysql",
        timezone: "+00:00",
        logging: false,
      }
    );
    registerAuditHooks(connectionCache[databaseName]);
  }
  return connectionCache[databaseName];
};

module.exports = { createDatabaseIfMissing, initializeDBConnection };
