import { describe, it, expect } from 'vitest';
import { createFormatter, type OutputFormatter } from '../../src/output/formatter.js';

function makeCapture() {
  const lines: string[] = [];
  return {
    capture: { write: (s: string) => lines.push(s) },
    lines,
  };
}

describe('HumanFormatter', () => {
  function make() {
    const out = makeCapture();
    const err = makeCapture();
    const fmt = createFormatter({
      json: false,
      verbose: false,
      color: false,
      stdout: out.capture,
      stderr: err.capture,
    });
    return { fmt, out: out.lines, err: err.lines };
  }

  it('success outputs checkmark', () => {
    const { fmt, out } = make();
    fmt.success('Agent online');
    expect(out.join('')).toContain('\u2713');
    expect(out.join('')).toContain('Agent online');
  });

  it('warning outputs to stderr', () => {
    const { fmt, err } = make();
    fmt.warning('Hub not connected');
    expect(err.join('')).toContain('Hub not connected');
  });

  it('error outputs code and suggestion', () => {
    const { fmt, err } = make();
    fmt.error('E002', 'Hub: connection refused', 'a-team hub start');
    const text = err.join('');
    expect(text).toContain('E002');
    expect(text).toContain('connection refused');
    expect(text).toContain('a-team hub start');
  });

  it('info outputs info symbol', () => {
    const { fmt, out } = make();
    fmt.info('Connecting...');
    expect(out.join('')).toContain('Connecting...');
  });

  it('table outputs headers and rows', () => {
    const { fmt, out } = make();
    fmt.table(['NAME', 'STATUS'], [['agent-a', 'online'], ['agent-b', 'offline']]);
    const text = out.join('');
    expect(text).toContain('NAME');
    expect(text).toContain('agent-a');
    expect(text).toContain('offline');
  });
});

describe('HumanFormatter edge cases', () => {
  function make() {
    const out = makeCapture();
    const err = makeCapture();
    const fmt = createFormatter({
      json: false,
      verbose: false,
      color: false,
      stdout: out.capture,
      stderr: err.capture,
    });
    return { fmt, out: out.lines, err: err.lines };
  }

  it('flush is a no-op (produces no output)', () => {
    const { fmt, out, err } = make();
    fmt.flush();
    expect(out).toHaveLength(0);
    expect(err).toHaveLength(0);
  });

  it('spinner in non-TTY (color:false) returns no-op spinner that writes message', () => {
    const { fmt, out } = make();
    const s = fmt.spinner('working...');
    expect(out.join('')).toContain('working...');
    // no-op methods should not throw
    s.succeed();
    s.fail();
    s.stop();
  });
});

describe('JsonFormatter', () => {
  function make() {
    const out = makeCapture();
    const fmt = createFormatter({
      json: true,
      verbose: false,
      color: false,
      stdout: out.capture,
    });
    return { fmt, out: out.lines };
  }

  it('success + flush emits JSON', () => {
    const { fmt, out } = make();
    fmt.success('done', { agentId: '123' });
    fmt.flush();
    const parsed = JSON.parse(out.join(''));
    expect(parsed.status).toBe('ok');
    expect(parsed.agentId).toBe('123');
  });

  it('error + flush emits error envelope', () => {
    const { fmt, out } = make();
    fmt.error('E002', 'Hub: refused', 'hub start');
    fmt.flush();
    const parsed = JSON.parse(out.join(''));
    expect(parsed.error.code).toBe('E002');
    expect(parsed.error.suggestion).toBe('hub start');
  });

  it('spinner is a no-op', () => {
    const { fmt } = make();
    const s = fmt.spinner('loading...');
    s.succeed();
    s.fail();
    s.stop();
  });

  it('table + flush emits array of objects', () => {
    const { fmt, out } = make();
    fmt.table(['Name', 'Status'], [['a', 'online']]);
    fmt.flush();
    const parsed = JSON.parse(out.join(''));
    expect(parsed.data).toEqual([{ name: 'a', status: 'online' }]);
  });
});

describe('JsonFormatter edge cases', () => {
  function make() {
    const out = makeCapture();
    const fmt = createFormatter({
      json: true,
      verbose: false,
      color: false,
      stdout: out.capture,
    });
    return { fmt, out: out.lines };
  }

  it('multiple calls before flush: last success wins', () => {
    const { fmt, out } = make();
    fmt.success('first', { id: '1' });
    fmt.success('second', { id: '2' });
    fmt.flush();
    const parsed = JSON.parse(out.join(''));
    expect(parsed.message).toBe('second');
    expect(parsed.id).toBe('2');
  });

  it('flush resets buffer — second flush emits empty object', () => {
    const { fmt, out } = make();
    fmt.success('done');
    fmt.flush();
    out.length = 0; // clear captured lines
    fmt.flush();
    const parsed = JSON.parse(out.join(''));
    expect(parsed).toEqual({});
  });

  it('warning with data merges correctly', () => {
    const { fmt, out } = make();
    fmt.warning('low disk', { freeGB: 1 });
    fmt.flush();
    const parsed = JSON.parse(out.join(''));
    expect(parsed.status).toBe('warning');
    expect(parsed.message).toBe('low disk');
    expect(parsed.freeGB).toBe(1);
  });
});
