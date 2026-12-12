import { createApp } from './app.js';
import { config } from './config.js';
import { logger } from './lib/logger.js';
import { startScheduledJobs } from './lib/jobs.js';

createApp().listen(config.port, '0.0.0.0', () => logger.info(`MAFTH API on :${config.port} (${config.env})`));
startScheduledJobs();
