// cron-worker.js
const cron = require('node-cron');
const { runDailyMetricsJob } = require('./scheduled-metrics.service');

cron.schedule('0 0 * * *', async () => { // every day at midnight
  console.log('Running daily metrics job...');
  try {
    await runDailyMetricsJob();
    console.log('Daily metrics job completed.');
  } catch (err) {
    console.error('Error running daily metrics job:', err);
  }
});

// Keep the process alive
setInterval(() => {}, 1000);
