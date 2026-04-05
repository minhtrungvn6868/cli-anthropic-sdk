import { describe, it, expect } from 'vitest';
import { CliError, Errors } from '../../src/errors/cli-error.js';

describe('CliError', () => {
  it('stores all fields', () => {
    const err = new CliError('E002', 'Hub', 'connection refused', 'not running', 'a-team hub start');
    expect(err.code).toBe('E002');
    expect(err.component).toBe('Hub');
    expect(err.what).toBe('connection refused');
    expect(err.why).toBe('not running');
    expect(err.fix).toBe('a-team hub start');
    expect(err.message).toBe('Hub: connection refused');
    expect(err.name).toBe('CliError');
  });

  it('formatHuman produces 3-line output', () => {
    const err = new CliError('E002', 'Hub', 'connection refused', 'not running', 'a-team hub start');
    const lines = err.formatHuman().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('Hub: connection refused');
    expect(lines[1]).toContain('not running');
    expect(lines[2]).toContain('a-team hub start');
  });

  it('formatJson matches spec envelope', () => {
    const err = new CliError('E002', 'Hub', 'connection refused', 'not running', 'a-team hub start');
    const json = err.formatJson();
    expect(json).toEqual({
      error: {
        code: 'E002',
        message: 'Hub: connection refused',
        suggestion: 'a-team hub start',
      },
    });
  });
});

describe('CliError edge cases', () => {
  it('is instanceof Error', () => {
    const err = new CliError('E001', 'Config', 'missing', 'no file', 'a-team init');
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(CliError);
  });

  it('formatHuman contains unicode ✗ and → symbols', () => {
    const err = new CliError('E001', 'Config', 'missing', 'no file', 'a-team init');
    const human = err.formatHuman();
    expect(human).toContain('\u2717');
    expect(human).toContain('\u2192');
  });

  it('formatJson returns no extra keys at top level', () => {
    const err = new CliError('E001', 'Config', 'missing', 'no file', 'a-team init');
    const json = err.formatJson();
    const topKeys = Object.keys(json);
    expect(topKeys).toEqual(['error']);
    const errorKeys = Object.keys(json.error as object);
    expect(errorKeys.sort()).toEqual(['code', 'message', 'suggestion'].sort());
  });
});

describe('Errors catalog', () => {
  it('configMissingField', () => {
    const err = Errors.configMissingField('adapter.config.model');
    expect(err.code).toBe('E001');
    expect(err.what).toContain('adapter.config.model');
  });

  it('hubConnectionRefused', () => {
    const err = Errors.hubConnectionRefused('localhost:3100');
    expect(err.code).toBe('E002');
    expect(err.what).toContain('localhost:3100');
  });

  it('envVarNotSet', () => {
    const err = Errors.envVarNotSet('ANTHROPIC_API_KEY', 'adapter.config.apiKey');
    expect(err.code).toBe('E004');
  });

  it('configNotFound', () => {
    const err = Errors.configNotFound('/home/user/project');
    expect(err.code).toBe('E001');
    expect(err.fix).toContain('a-team init');
  });

  it('agentSecretInvalid', () => {
    const err = Errors.agentSecretInvalid();
    expect(err.code).toBe('E003');
    expect(err.component).toBe('Auth');
  });

  it('configNotValidJson', () => {
    const err = Errors.configNotValidJson();
    expect(err.code).toBe('E009');
  });

  it('configLiteralSecret', () => {
    const err = Errors.configLiteralSecret();
    expect(err.code).toBe('E008');
  });

  it('all factory functions return CliError instances', () => {
    const factories = [
      () => Errors.configMissingField('x'),
      () => Errors.hubConnectionRefused('url'),
      () => Errors.agentSecretInvalid(),
      () => Errors.envVarNotSet('VAR', 'path'),
      () => Errors.configNotValidJson(),
      () => Errors.configLiteralSecret(),
      () => Errors.configNotFound('/tmp'),
    ];
    for (const factory of factories) {
      const err = factory();
      expect(err).toBeInstanceOf(CliError);
      expect(err).toBeInstanceOf(Error);
    }
  });
});
