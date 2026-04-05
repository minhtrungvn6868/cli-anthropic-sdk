import pino, { type Logger, type LoggerOptions } from "pino";

export interface CreateLoggerOptions {
  level?: string;
}

/**
 * Creates a Pino logger instance with consistent formatting.
 *
 * @param name - Component name (e.g., "hub", "cli", "backend")
 * @param options - Optional overrides
 * @returns A configured Pino logger
 */
export function createLogger(
  name = "a-team",
  options: CreateLoggerOptions = {},
): Logger {
  const isDev = process.env["NODE_ENV"] !== "production";
  const defaultLevel = isDev ? "debug" : "info";

  const config: LoggerOptions = {
    name,
    level: options.level ?? defaultLevel,
    timestamp: pino.stdTimeFunctions.isoTime,
    ...(isDev
      ? {
          transport: {
            target: "pino-pretty",
            options: {
              colorize: true,
              translateTime: "SYS:standard",
              ignore: "pid,hostname",
            },
          },
        }
      : {}),
  };

  return pino(config);
}
