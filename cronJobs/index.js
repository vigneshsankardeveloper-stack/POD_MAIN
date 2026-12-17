// Background jobs (doc 05 §5.6), run in-process on timers until BullMQ/Redis is set up (doc 06).
// Each job is safe to run again; a failure is logged and retried on the next tick.
const { expirePendingOrders } = require("../services/orders");
const { stockoutSweep, recomputeRtoStats } = require("../services/fulfilment");
const { runScheduledPublish } = require("../routes/admin/designs");

const JOBS = [
  { name: "expire-pending-orders", everyMs: 5 * 60000, run: expirePendingOrders },
  { name: "scheduled-publish", everyMs: 60000, run: runScheduledPublish },
  { name: "stockout-sweep", everyMs: 15 * 60000, run: (sequelize) => sequelize.transaction((t) => stockoutSweep(sequelize, t)) },
  { name: "rto-stats", everyMs: 24 * 3600000, run: (sequelize) => sequelize.transaction((t) => recomputeRtoStats(sequelize, t)) },
];

const startCronJobs = (sequelize) => {
  if (process.env.DISABLE_CRON === "true") return [];
  return JOBS.map((job) => {
    let running = false;
    const tick = async () => {
      if (running) return;
      running = true;
      try {
        const result = await job.run(sequelize);
        if (result) console.log(`[job] ${job.name}: ${result}`);
      } catch (error) {
        console.error(`[job] ${job.name} failed:`, error.message);
      } finally {
        running = false;
      }
    };
    const timer = setInterval(tick, job.everyMs);
    timer.unref();
    return timer;
  });
};

module.exports = { startCronJobs, JOBS };
