const dotenv = require("dotenv");
dotenv.config();

// Loaded early: starts the S3 flush timer in production.
const s3ApiLogger = require("./middlewares/s3ApiLogger");

if (!process.env.DATABASE_NAME) {
  console.error("DATABASE_NAME is missing in .env");
  process.exit(1);
}

const os = require("os");
const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const routes = require("./routes");
const { createDatabaseIfMissing, initializeDBConnection } = require("./utils/dbConnections");
const { syncModels } = require("./utils/syncModels");

const app = express();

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
app.use("/files", express.static(path.join(__dirname, "files")));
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
  req.sequelize = initializeDBConnection(process.env.DATABASE_NAME);
  next();
});

if (process.env.SERVER_NAME === "production") {
  app.use(s3ApiLogger);
}

app.use("/", routes);

const initializeApp = async () => {
  try {
    await createDatabaseIfMissing(process.env.DATABASE_NAME);
    const sequelize = initializeDBConnection(process.env.DATABASE_NAME);
    await sequelize.authenticate();
    await syncModels(sequelize);
    require("./cronJobs").startCronJobs(sequelize);

    const port = Number(process.env.PORT_NUMBER) || 5000;
    app.listen(port, () => {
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
  } catch (error) {
    console.error("Failed to start server:", error.message);
    process.exit(1);
  }
};

initializeApp();
