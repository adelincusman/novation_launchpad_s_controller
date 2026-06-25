import { describe, it, expect, vi } from 'vitest';
import SystemLauncher from '../src/main/system-launcher.js';

function fakeShell() {
  return {
    openExternal: vi.fn().mockResolvedValue(undefined),
    openPath: vi.fn().mockResolvedValue(''),
  };
}

describe('SystemLauncher.open', () => {
  it('opens an http URL externally', async () => {
    const shell = fakeShell();
    await new SystemLauncher(shell).open('https://example.com');
    expect(shell.openExternal).toHaveBeenCalledWith('https://example.com');
    expect(shell.openPath).not.toHaveBeenCalled();
  });

  it('opens a mailto URL externally', async () => {
    const shell = fakeShell();
    await new SystemLauncher(shell).open('mailto:a@b.com');
    expect(shell.openExternal).toHaveBeenCalledWith('mailto:a@b.com');
  });

  it('opens a Windows path locally (drive letter is not a URL)', async () => {
    const shell = fakeShell();
    await new SystemLauncher(shell).open('C:\\Program Files\\App\\App.exe');
    expect(shell.openPath).toHaveBeenCalledWith('C:\\Program Files\\App\\App.exe');
    expect(shell.openExternal).not.toHaveBeenCalled();
  });

  it('does not throw when openPath returns an error string', async () => {
    const shell = fakeShell();
    shell.openPath.mockResolvedValueOnce('No application is associated');
    await expect(new SystemLauncher(shell).open('C:\\missing')).resolves.toBeUndefined();
  });

  it('does not throw when the backend throws', async () => {
    const shell = fakeShell();
    shell.openExternal.mockRejectedValueOnce(new Error('boom'));
    await expect(new SystemLauncher(shell).open('https://x')).resolves.toBeUndefined();
  });
});
