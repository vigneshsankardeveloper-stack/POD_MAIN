import "dotenv/config";
import { initializeDBConnection } from "../utils/dbConnections";
import { syncModels } from "../utils/syncModels";
(async () => { const s = initializeDBConnection(process.argv[2]); await syncModels(s); await s.close(); console.log("synced"); })().catch((e) => { console.error(e); process.exit(1); });
