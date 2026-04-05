/**
 * Structured CLI error with error code, component, and recovery suggestion.
 * Spec: 14-dx-guidelines.md Section 2
 */
export class CliError extends Error {
  public readonly name = 'CliError';

  constructor(
    public readonly code: string,
    public readonly component: string,
    public readonly what: string,
    public readonly why: string,
    public readonly fix: string,
  ) {
    super(`${component}: ${what}`);
  }

  /** Format for human output (3-line structure per spec). */
  formatHuman(): string {
    return [
      `\u2717 ${this.component}: ${this.what}`,
      `  \u2192 ${this.why}`,
      `  \u2192 ${this.fix}`,
    ].join('\n');
  }

  /** Format for --json output. */
  formatJson(): Record<string, unknown> {
    return {
      error: {
        code: this.code,
        message: `${this.component}: ${this.what}`,
        suggestion: this.fix,
      },
    };
  }
}

/**
 * Error catalog (from spec 14-dx-guidelines.md).
 * Factory functions for common errors.
 */
export const Errors = {
  configMissingField(field: string): CliError {
    return new CliError(
      'E001',
      'Config',
      `missing field "${field}"`,
      `Required field is not set in .a-team/config.json`,
      `Run: a-team config set ${field} <value>`,
    );
  },

  hubConnectionRefused(url: string): CliError {
    return new CliError(
      'E002',
      'Hub',
      `connection refused at ${url}`,
      'Hub process is not running',
      'Start hub: a-team hub start',
    );
  },

  agentSecretInvalid(): CliError {
    return new CliError(
      'E003',
      'Auth',
      'agentSecret invalid or expired',
      'The stored secret does not match the Hub record',
      'Rotate secret: a-team config rotate-secret',
    );
  },

  envVarNotSet(varName: string, referencedIn: string): CliError {
    return new CliError(
      'E004',
      'Adapter',
      `${varName} environment variable not set`,
      `Referenced in: ${referencedIn}`,
      `Set it: export ${varName}=...`,
    );
  },

  configNotValidJson(): CliError {
    return new CliError(
      'E009',
      'Config',
      'config.json is not valid JSON',
      'The file contains syntax errors',
      'Validate syntax: a-team config validate',
    );
  },

  configLiteralSecret(): CliError {
    return new CliError(
      'E008',
      'Config',
      'literal API key detected in adapter.config',
      'API keys must not be stored as literal values',
      'Use env var reference: "apiKey": "${ANTHROPIC_API_KEY}"',
    );
  },

  configNotFound(dir: string): CliError {
    return new CliError(
      'E001',
      'Config',
      '.a-team/config.json not found',
      `No agent has been initialized in ${dir}`,
      'Run: a-team init',
    );
  },
} as const;
