import { Command } from 'commander';
import { createFormatter, type OutputFormatter } from './output/formatter.js';

// Shared program reference used by getFormatter.
// Commands that need getFormatter should import from this module, not index.ts.
let _program: Command | undefined;

export function setFormatterProgram(program: Command): void {
  _program = program;
}

export function getFormatter(opts?: {
  json?: boolean;
  verbose?: boolean;
  color?: boolean;
}): OutputFormatter {
  const globalOpts = _program?.opts() ?? {};
  const useColor =
    (opts?.color ?? globalOpts['color'] ?? true) &&
    (process.stdout.isTTY ?? false) &&
    !process.env.NO_COLOR;

  return createFormatter({
    json: opts?.json ?? globalOpts['json'] ?? false,
    verbose: opts?.verbose ?? globalOpts['verbose'] ?? false,
    color: useColor,
  });
}
