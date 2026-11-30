import { describe, expect, it } from 'vite-plus/test';
import { devtoolsFlagFromSearch, resolveDevtoolsEnabled } from '#apps/webapp/lib/devtools-enabled';

describe('devtoolsFlagFromSearch', () => {
  it('stays unset when the param is absent', () => {
    expect(devtoolsFlagFromSearch('')).toBe('unset');
    expect(devtoolsFlagFromSearch('?q=1')).toBe('unset');
  });

  it('turns on when the param is present', () => {
    expect(devtoolsFlagFromSearch('?devtools')).toBe('on');
    expect(devtoolsFlagFromSearch('?devtools=1')).toBe('on');
    expect(devtoolsFlagFromSearch('?devtools=true')).toBe('on');
    expect(devtoolsFlagFromSearch('foo=1&devtools=on')).toBe('on');
  });

  it('turns off for an explicit disabled value', () => {
    expect(devtoolsFlagFromSearch('?devtools=0')).toBe('off');
    expect(devtoolsFlagFromSearch('?devtools=false')).toBe('off');
    expect(devtoolsFlagFromSearch('?devtools=off')).toBe('off');
  });
});

describe('resolveDevtoolsEnabled', () => {
  it('stays off by default', () => {
    expect(resolveDevtoolsEnabled({ flag: 'unset', remembered: false })).toBe(false);
  });

  it('follows an explicit flag over the remembered choice', () => {
    expect(resolveDevtoolsEnabled({ flag: 'on', remembered: false })).toBe(true);
    expect(resolveDevtoolsEnabled({ flag: 'off', remembered: true })).toBe(false);
  });

  it('keeps a remembered choice when the url is silent', () => {
    expect(resolveDevtoolsEnabled({ flag: 'unset', remembered: true })).toBe(true);
  });
});
