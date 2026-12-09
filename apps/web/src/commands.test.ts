import { beforeEach, describe, expect, it } from 'vitest';
import { buildCommands, executeCommand } from './commands';
import { useApp } from './state/store';

const find = (id: string) => {
  const command = buildCommands({ focusEditor: () => undefined }).find((c) => c.id === id);
  if (!command) throw new Error(`missing command ${id}`);
  return command;
};

describe('commands', () => {
  beforeEach(() => useApp.setState({ language: 'cpp', toast: null, activeTab: 'approach' }));

  it('covers every palette action the spec lists', () => {
    const ids = buildCommands({ focusEditor: () => undefined }).map((c) => c.id);
    for (const id of [
      'run-examples',
      'analyse-complexity',
      'start-stress-test',
      'animate',
      'switch-language',
      'load-sample',
      'share',
      'toggle-story',
      'shortcuts',
      'paste-problem',
      'toggle-measure',
    ]) {
      expect(ids).toContain(id);
    }
  });

  it('says which milestone brings an unshipped command instead of doing nothing', () => {
    executeCommand(find('run-examples'));
    expect(useApp.getState().toast?.message).toBe('Run examples arrives in M2.');
    executeCommand(find('start-stress-test'));
    expect(useApp.getState().toast?.message).toBe('Start stress test arrives in M5.');
  });

  it('runs Python examples now that M1 has shipped', () => {
    useApp.setState({ language: 'python' });
    expect(find('run-examples').capability).toBe('run-python');
    expect(find('analyse-complexity').capability).toBe('complexity');
  });

  it('runs shipped commands', () => {
    executeCommand(find('switch-language'));
    expect(useApp.getState().language).toBe('python');
    executeCommand(find('tab-animate'));
    expect(useApp.getState().activeTab).toBe('animate');
  });
});
