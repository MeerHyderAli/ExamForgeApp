import type { AiExecutionMeta, AiOperation } from "./types";

/**
 * Safe structured logging for AI calls. Never logs API keys, prompts, or
 * raw provider responses — only provider/model/timing/error kinds.
 */
export interface AiLogger {
  info(event: string, data?: Record<string, unknown>): void;
  warn(event: string, data?: Record<string, unknown>): void;
  error(event: string, data?: Record<string, unknown>): void;
}

const isTest = process.env.NODE_ENV === "test";

export const defaultAiLogger: AiLogger = {
  info: (event, data) => !isTest && console.info(`[ai] ${event}`, data ?? ""),
  warn: (event, data) => !isTest && console.warn(`[ai] ${event}`, data ?? ""),
  error: (event, data) => !isTest && console.error(`[ai] ${event}`, data ?? ""),
};

export const silentAiLogger: AiLogger = { info() {}, warn() {}, error() {} };

export function logSuccess(logger: AiLogger, operation: AiOperation, meta: AiExecutionMeta) {
  logger.info("generation.ok", { operation, ...meta });
}
