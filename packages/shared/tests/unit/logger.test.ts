import { describe, it, expect } from "vitest";
import { createLogger } from "../../src/logger.js";

describe("createLogger", () => {
  it("should create a logger with the given name", () => {
    const logger = createLogger("test-component");
    expect(logger).toBeDefined();
    expect(typeof logger.info).toBe("function");
    expect(typeof logger.error).toBe("function");
    expect(typeof logger.warn).toBe("function");
    expect(typeof logger.debug).toBe("function");
  });

  it("should create a logger with default name when none provided", () => {
    const logger = createLogger();
    expect(logger).toBeDefined();
    expect(typeof logger.info).toBe("function");
  });

  it("should respect the level option", () => {
    const logger = createLogger("test", { level: "error" });
    expect(logger.level).toBe("error");
  });

  it("should default to info level in production", () => {
    const originalEnv = process.env["NODE_ENV"];
    process.env["NODE_ENV"] = "production";
    const logger = createLogger("test");
    expect(logger.level).toBe("info");
    process.env["NODE_ENV"] = originalEnv;
  });

  it("should default to debug level in development", () => {
    const originalEnv = process.env["NODE_ENV"];
    process.env["NODE_ENV"] = "development";
    const logger = createLogger("test");
    expect(logger.level).toBe("debug");
    process.env["NODE_ENV"] = originalEnv;
  });

  it("should create a child logger with additional context", () => {
    const logger = createLogger("parent");
    const child = logger.child({ requestId: "abc-123" });
    expect(child).toBeDefined();
    expect(typeof child.info).toBe("function");
  });
});
