import { pino, type Logger, type LoggerOptions } from 'pino';

export type { Logger };

/** Field names whose values must never reach the logs. */
const REDACT_PATHS = [
  'token',
  '*.token',
  'apiKey',
  '*.apiKey',
  'secret',
  '*.secret',
  'password',
  '*.password',
  'authorization',
  '*.authorization',
  'env.DISCORD_TOKEN',
];

export function createLogger(options: { level: string; pretty: boolean; bot: string }): Logger {
  const config: LoggerOptions = {
    level: options.level,
    base: { bot: options.bot },
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
  };
  if (options.pretty) {
    config.transport = {
      target: 'pino-pretty',
      options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
    };
  }
  return pino(config);
}

/** A logger that discards everything; handy in tests. */
export function createSilentLogger(): Logger {
  return pino({ level: 'silent' });
}
