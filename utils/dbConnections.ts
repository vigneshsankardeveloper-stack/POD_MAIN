import { Sequelize } from "sequelize";
import mysql from "mysql2/promise";
import { registerAuditHooks } from "./audit";

const connectionCache: Record<string, Sequelize> = {};

// MySQL's caching_sha2_password login needs the server's public key. Fetching it
// without TLS is only safe when MySQL runs on this machine, so a remote host
// still gets the driver's error until TLS (`ssl`) is set up for it.
const LOCAL_HOSTS = ["127.0.0.1", "localhost", "::1"];
const authOptions = () => ({
  allowPublicKeyRetrieval: LOCAL_HOSTS.includes(process.env.HOST_NAME || ""),
});

const assertSafeName = (databaseName: string) => {
  if (!/^[A-Za-z0-9_]+$/.test(databaseName || "")) {
    throw new Error(`Invalid database name: ${databaseName}`);
  }
};

// Creates the database if it does not exist yet (runs once at startup).
const createDatabaseIfMissing = async (databaseName: string) => {
  assertSafeName(databaseName);
  const connection = await mysql.createConnection({
    host: process.env.HOST_NAME,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER_NAME,
    password: process.env.DB_PASSWORD,
    ...authOptions(),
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
const initializeDBConnection = (databaseName: string): Sequelize => {
  assertSafeName(databaseName);
  if (!connectionCache[databaseName]) {
    connectionCache[databaseName] = new Sequelize(
      databaseName,
      String(process.env.DB_USER_NAME),
      process.env.DB_PASSWORD,
      {
        host: process.env.HOST_NAME,
        port: Number(process.env.DB_PORT) || 3306,
        dialect: "mysql",
        dialectOptions: authOptions(),
        timezone: "+00:00",
        logging: false,
      }
    );
    registerAuditHooks(connectionCache[databaseName]);
  }
  return connectionCache[databaseName];
};

export { createDatabaseIfMissing, initializeDBConnection };
