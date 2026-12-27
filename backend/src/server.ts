import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import type { LoggerOptions } from 'pino';
import { buildApp } from './app.js';
import { EnvValidationError, formatEnvIssues, loadDotEnv, loadEnv, type Env } from './config/env.js';

const DEFAULT_HOST = '0.0.0.0';
const FORCE_EXIT_TIMEOUT_MS = 10_000;

export interface StartServerOptions {
  env?: Env;
  logger?: boolean | LoggerOptions;
  checkDatabase?: () => Promise<void>;
  host?: string;
  port?: number;
  registerSignalHandlers?: boolean;
  forceExitTimeoutMs?: number;
}

export interface RunningServer {
  app: FastifyInstance;
  host: string;
  port: number;
  url: string;
  close: () => Promise<void>;
}

export async function startServer(options: StartServerOptions = {}): Promise<RunningServer> {
  const env = options.env ?? loadEnv();
  const host = options.host ?? DEFAULT_HOST;
  const requestedPort = options.port ?? env.port;

  const app = await buildApp({
    env,
    logger: options.logger,
    checkDatabase: options.checkDatabase,
  });

  try {
    await app.listen({ host, port: requestedPort });
  } catch (error) {
    await app.close().catch(() => undefined);
    throw error;
  }

  const address = app.server.address();
  const port = address !== null && typeof address === 'object' ? address.port : requestedPort;

  const signalHandlers = new Map<NodeJS.Signals, () => void>();
  const cleanupSignalHandlers = () => {
    for (const [signal, handler] of signalHandlers) {
      process.removeListener(signal, handler);
    }
    signalHandlers.clear();
  };

  let closePromise: Promise<void> | undefined;
  const close = (): Promise<void> => {
    if (closePromise === undefined) {
      cleanupSignalHandlers();
      closePromise = app.close();
    }
    return closePromise;
  };

  if (options.registerSignalHandlers ?? true) {
    const forceExitTimeoutMs = options.forceExitTimeoutMs ?? FORCE_EXIT_TIMEOUT_MS;
    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
      const handler = () => {
        app.log.info({ signal }, 'graceful shutdown started');
        const forceTimer = setTimeout(() => {
          app.log.error({ signal }, 'graceful shutdown timed out; forcing exit');
          process.exit(1);
        }, forceExitTimeoutMs);
        forceTimer.unref();
        void close()
          .then(() => {
            clearTimeout(forceTimer);
            app.log.info({ signal }, 'graceful shutdown complete');
            process.exit(0);
          })
          .catch((error: unknown) => {
            clearTimeout(forceTimer);
            app.log.error({ err: error }, 'graceful shutdown failed');
            process.exit(1);
          });
      };
      signalHandlers.set(signal, handler);
      process.once(signal, handler);
    }
  }

  const displayHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  const formattedHost = displayHost.includes(':') ? `[${displayHost}]` : displayHost;
  const url = `http://${formattedHost}:${port}`;

  app.log.info({ host, port }, 'Server ready');

  return { app, host, port, url, close };
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV !== 'test') {
    try {
      loadDotEnv();
    } catch (error) {
      console.error(
        `Failed to load .env file: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      process.exitCode = 1;
      return;
    }
  }

  let env: Env;
  try {
    env = loadEnv();
  } catch (error) {
    if (error instanceof EnvValidationError) {
      console.error(formatEnvIssues(error));
    } else {
      console.error(
        `Failed to load environment configuration: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
    process.exitCode = 1;
    return;
  }

  try {
    await startServer({ env });
  } catch (error) {
    console.error(`Failed to start server: ${error instanceof Error ? error.message : 'unknown error'}`);
    process.exitCode = 1;
  }
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) {
    return false;
  }
  const entryPath = resolve(entry);
  const modulePath = fileURLToPath(import.meta.url);
  return process.platform === 'win32'
    ? entryPath.toLowerCase() === modulePath.toLowerCase()
    : entryPath === modulePath;
}

if (isMainModule()) {
  void main();
}
