import "dotenv/config";

// Loaded early: starts the S3 flush timer in production.
import s3ApiLogger from "./middlewares/s3ApiLogger";

import os from "os";
import path from "path";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import routes from "./routes";
import { createDatabaseIfMissing, initializeDBConnection } from "./utils/dbConnections";
import { syncModels } from "./utils/syncModels";
import { startCronJobs } from "./cronJobs";
import { loadCredentials } from "./services/credentials";
import { ROOT } from "./utils/paths";

if (!process.env.DATABASE_NAME) {
  console.error("DATABASE_NAME is missing in .env");
  process.exit(1);
}
const DATABASE_NAME = process.env.DATABASE_NAME;

const app = express();
// req.ip = the visitor's own address, not the proxy's (Next forwards /api here from this machine).
// Next passes on an X-Forwarded-For the browser sent itself, so in production put a proxy that adds the real address
// (nginx: proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for) in front of it, or an IP can be faked.
app.set("trust proxy", (process.env.TRUST_PROXY || "loopback").split(",").map((entry) => entry.trim()));

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        frameAncestors: ["'self'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
      },
    },
  })
);
app.use(cookieParser());
app.use("/files", express.static(path.join(ROOT, "files")));
app.use(
  cors({
    origin: (process.env.ALLOW_ORGIN || "").split(",").map((origin) => origin.trim()),
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "Set-Cookie"],
    exposedHeaders: ["Authorization", "Set-Cookie", "Content-Type", "Content-Disposition"],
  })
);
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(express.raw({ type: "application/octet-stream", limit: "10mb" }));

// Per-request DB connection (cached).
app.use((req, res, next) => {
  req.sequelize = initializeDBConnection(DATABASE_NAME);
  next();
});

if (process.env.SERVER_NAME === "production") {
  app.use(s3ApiLogger);
}

app.use("/", routes);

const initializeApp = async () => {
  try {
    await createDatabaseIfMissing(DATABASE_NAME);
    const sequelize = initializeDBConnection(DATABASE_NAME);
    await sequelize.authenticate();
    await syncModels(sequelize);
    await loadCredentials(sequelize); // API keys saved in Admin Config
    startCronJobs(sequelize);

    const port = Number(process.env.PORT_NUMBER) || 5000;
    const server = app.listen(port, () => {
      const ipAddress =
        Object.values(os.networkInterfaces())
          .flat()
          .find((net) => net && net.family === "IPv4" && !net.internal)?.address || "127.0.0.1";
      console.log("Server connected");
      console.log(`  IP address : ${ipAddress}`);
      console.log(`  Database   : ${process.env.DATABASE_NAME} (${process.env.HOST_NAME}:${Number(process.env.DB_PORT) || 3306})`);
      console.log(`  Port       : ${port}`);
      console.log(`  URL        : http://${ipAddress}:${port}`);
    });
    // Next keeps its connections to this server open and reuses them. Closing an idle one after Node's 5 seconds could hit
    // a request already on its way (ECONNRESET, a 500 for the shopper), so keep them longer than any proxy in front does.
    server.keepAliveTimeout = 65000;
    server.headersTimeout = 66000;
  } catch (error) {
    console.error("Failed to start server:", error.message);
    process.exit(1);
  }
};

initializeApp();
