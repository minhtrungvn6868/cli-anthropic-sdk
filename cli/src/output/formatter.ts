import chalk from 'chalk';
import ora, { type Ora } from 'ora';

type ChalkLike = {
  green(s: string): string;
  yellow(s: string): string;
  red(s: string): string;
  cyan(s: string): string;
  bold(s: string): string;
  dim(s: string): string;
};

const identity = (s: string) => s;
const noColor: ChalkLike = {
  green: identity,
  yellow: identity,
  red: identity,
  cyan: identity,
  bold: identity,
  dim: identity,
};

export interface Spinner {
  succeed(text?: string): void;
  fail(text?: string): void;
  stop(): void;
}

export interface OutputFormatter {
  success(message: string, data?: Record<string, unknown>): void;
  warning(message: string, data?: Record<string, unknown>): void;
  error(code: string, message: string, suggestion: string): void;
  info(message: string): void;
  table(headers: string[], rows: string[][]): void;
  spinner(message: string): Spinner;
  /** Flush buffered output (only relevant for JSON mode). */
  flush(): void;
}

export interface FormatterOptions {
  json: boolean;
  verbose: boolean;
  color: boolean;
  /** Override stdout for testing. */
  stdout?: { write(s: string): void };
  stderr?: { write(s: string): void };
}

export function createFormatter(opts: FormatterOptions): OutputFormatter {
  if (opts.json) {
    return new JsonFormatter(opts);
  }
  return new HumanFormatter(opts);
}

// ---------------------------------------------------------------------------
// Human Formatter
// ---------------------------------------------------------------------------

class HumanFormatter implements OutputFormatter {
  private readonly c: ChalkLike;
  private readonly out: { write(s: string): void };
  private readonly err: { write(s: string): void };

  constructor(private readonly opts: FormatterOptions) {
    this.c = opts.color ? chalk : noColor;
    this.out = opts.stdout ?? process.stdout;
    this.err = opts.stderr ?? process.stderr;
  }

  success(message: string, _data?: Record<string, unknown>): void {
    this.out.write(this.c.green('\u2713 ') + message + '\n');
  }

  warning(message: string, _data?: Record<string, unknown>): void {
    this.err.write(this.c.yellow('\u26a0 ') + message + '\n');
  }

  error(code: string, message: string, suggestion: string): void {
    this.err.write(this.c.red('\u2717 ') + `[${code}] ${message}\n`);
    this.err.write(this.c.dim('  \u2192 ') + suggestion + '\n');
  }

  info(message: string): void {
    this.out.write(this.c.cyan('\u2139 ') + message + '\n');
  }

  table(headers: string[], rows: string[][]): void {
    const widths = headers.map((h, i) =>
      Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)),
    );

    const pad = (s: string, w: number) => s + ' '.repeat(Math.max(0, w - s.length));

    const headerLine = headers.map((h, i) => this.c.bold(pad(h, widths[i] ?? 0))).join('  ');
    this.out.write('  ' + headerLine + '\n');

    for (const row of rows) {
      const line = row.map((cell, i) => pad(cell, widths[i] ?? 0)).join('  ');
      this.out.write('  ' + line + '\n');
    }
  }

  spinner(message: string): Spinner {
    if (!this.opts.color || !process.stdout.isTTY) {
      this.out.write(message + '\n');
      return { succeed: () => {}, fail: () => {}, stop: () => {} };
    }
    const s: Ora = ora(message).start();
    return {
      succeed: (text?: string) => s.succeed(text),
      fail: (text?: string) => s.fail(text),
      stop: () => s.stop(),
    };
  }

  flush(): void {
    // No-op for human formatter.
  }
}

// ---------------------------------------------------------------------------
// JSON Formatter
// ---------------------------------------------------------------------------

class JsonFormatter implements OutputFormatter {
  private buffer: Record<string, unknown> = {};
  private readonly out: { write(s: string): void };

  constructor(opts: FormatterOptions) {
    this.out = opts.stdout ?? process.stdout;
  }

  success(message: string, data?: Record<string, unknown>): void {
    this.buffer = { status: 'ok', message, ...data };
  }

  warning(message: string, data?: Record<string, unknown>): void {
    this.buffer = { status: 'warning', message, ...data };
  }

  error(code: string, message: string, suggestion: string): void {
    this.buffer = {
      error: { code, message, suggestion },
    };
  }

  info(message: string): void {
    this.buffer = { ...this.buffer, info: message };
  }

  table(headers: string[], rows: string[][]): void {
    this.buffer = {
      ...this.buffer,
      data: rows.map((row) =>
        Object.fromEntries(headers.map((h, i) => [h.toLowerCase(), row[i]])),
      ),
    };
  }

  spinner(_message: string): Spinner {
    return { succeed: () => {}, fail: () => {}, stop: () => {} };
  }

  flush(): void {
    this.out.write(JSON.stringify(this.buffer, null, 2) + '\n');
    this.buffer = {};
  }
}
