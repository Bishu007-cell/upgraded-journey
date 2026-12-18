import app from './src/app.js';
import { config } from './src/config/env.js';
import { testConnection } from './src/config/database.js';
import logger from './src/utils/logger.js';

const startServer = async () => {
    try {
        logger.info(`Loading environment from: ${config.runtime.envPath}`);
        // Test database connection
        const dbConnected = await testConnection();

        if (!dbConnected) {
            logger.error('Failed to connect to database. Exiting...');
            process.exit(1);
        }

        // Start server
        const server = app.listen(config.port, () => {
            logger.info(`Server running in ${config.env} mode on port ${config.port}`);
            logger.info(`API available at http://localhost:${config.port}${config.apiPrefix}`);
        });

        // Global error handlers
        process.on('unhandledRejection', (reason, promise) => {
            logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
            // In a production environment, you might want to restart the server
        });

        process.on('uncaughtException', (error) => {
            logger.error('Uncaught Exception:', error);
            // Graceful shutdown on critical error
            gracefulShutdown('Uncaught Exception');
        });

        // Graceful shutdown
        const gracefulShutdown = (signal) => {
            logger.info(`${signal} received. Starting graceful shutdown...`);

            server.close(async () => {
                logger.info('Server closed');
                // Could also close DB pool here if needed
                process.exit(signal === 'Uncaught Exception' ? 1 : 0);
            });

            // Force shutdown after 10 seconds
            setTimeout(() => {
                logger.error('Forced shutdown after timeout');
                process.exit(1);
            }, 10000);
        };

        process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
        process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    } catch (error) {
        logger.error('Failed to start server:', error);
        process.exit(1);
    }
};

startServer();
