import { Command } from 'commander';
import { CliError } from './errors/cli-error.js';
import { setFormatterProgram, getFormatter } from './formatter.js';
import { createStartCommand } from './commands/start.js';
import { createStopCommand } from './commands/stop.js';
import { createKeyCommand } from './commands/key.js';

const program = new Command();

program
  .name('claude-agent')
  .description('Local Anthropic-compatible API proxy powered by claude CLI')
  .version('0.1.0')
  .option('--verbose', 'Show debug information', false)
  .option('--no-color', 'Disable colored output');

setFormatterProgram(program);

export { getFormatter };

program.addCommand(createStartCommand());
program.addCommand(createStopCommand());
program.addCommand(createKeyCommand());

async function main(): Promise<void> {
  try {
    await program.parseAsync(process.argv);
  } catch (err) {
    const formatter = getFormatter();

    if (err instanceof CliError) {
      formatter.error(err.code, `${err.component}: ${err.what}`, err.fix);
      formatter.flush();
      process.exitCode = 1;
    } else {
      const message = err instanceof Error ? err.message : String(err);
      formatter.error('E999', `Unexpected error: ${message}`, 'Run with --verbose');

      if (program.opts().verbose && err instanceof Error) {
        console.error(err.stack);
      }

      formatter.flush();
      process.exitCode = 1;
    }
  }
}

main();
