import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { SelectMenuConfig } from '../shared/react/select-menu';

const state = vi.hoisted<{ config: SelectMenuConfig | null; options: NonNullable<SelectMenuConfig['options']> }>(() => ({ config: null, options: [] }));
vi.mock('./react/select-menu', () => ({
  createSelectMenuController: () => ({
    createSelect: (config: SelectMenuConfig) => {
      state.config = config;
      return { wrapper: document.createElement('div'), trigger: document.createElement('button') };
    },
    setOptions: (_host: HTMLElement, options: NonNullable<SelectMenuConfig['options']>) => { state.options = options; },
    setOpen: vi.fn(), isOpen: () => false
  })
}));
vi.mock('./dismiss-stack', () => ({ getDismissStack: () => ({ register: vi.fn() }) }));
import { createTabGroupPicker } from './tab-group-picker';

const group = { id: 5, windowId: 9, color: 'blue', title: 'Work', collapsed: false };
function setup() {
  const showToast = vi.fn();
  const runtime: { lastError: { message: string } | undefined } = { lastError: undefined };
  const tabs = {
    getCurrent: vi.fn((callback: (tab: { windowId: number }) => void) => callback({ windowId: 9 })),
    create: vi.fn((_properties: unknown, callback: (tab: { id: number }) => void) => callback({ id: 12 })),
    group: vi.fn((_properties: unknown, callback: () => void) => callback())
  };
  const tabGroups = {
    query: vi.fn((_query: unknown, callback: (groups: typeof group[]) => void) => callback([group])),
    get: vi.fn((_id: number, callback: (value: typeof group | undefined) => void) => callback(group))
  };
  vi.stubGlobal('chrome', { tabs, tabGroups, runtime });
  const picker = createTabGroupPicker({ t: (_key, fallback) => fallback, showToast });
  const source = document.createElement('button');
  document.body.appendChild(source);
  return { picker, source, tabs, tabGroups, runtime, showToast };
}
function choose(action: string) {
  const option = state.options.find((item) => item.action === action);
  if (!option || !state.config?.onAction) throw new Error('Missing action');
  state.config.onAction({ action, option });
}
beforeEach(() => { state.config = null; state.options = []; });
afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren(); });

describe('open in tab group', () => {
  it('lists the current window and opens in the selected group in the background', () => {
    const { picker, source, tabs, tabGroups } = setup();
    picker.openInTabGroup('https://example.com', source);
    expect(tabGroups.query).toHaveBeenCalledWith({ windowId: 9 }, expect.any(Function));
    expect(state.options.map((option) => option.label)).toEqual(['Work', 'New group and open']);
    choose('5');
    expect(tabs.create).toHaveBeenCalledWith({ url: 'https://example.com', windowId: 9, active: false }, expect.any(Function));
    expect(tabs.group).toHaveBeenCalledWith({ tabIds: 12, groupId: 5 }, expect.any(Function));
  });
  it('offers a new group when there are no existing groups', () => {
    const { picker, source, tabs, tabGroups } = setup();
    tabGroups.query.mockImplementation((_query, callback) => callback([]));
    picker.openInTabGroup('https://example.com', source);
    choose('new');
    expect(tabs.group).toHaveBeenCalledWith({ tabIds: 12 }, expect.any(Function));
  });
  it('does not open a tab when the selected group disappeared', () => {
    const { picker, source, tabs, tabGroups, showToast } = setup();
    tabGroups.get.mockImplementation((_id, callback) => callback(undefined));
    picker.openInTabGroup('https://example.com', source);
    choose('5');
    expect(tabs.create).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('no longer available'), true);
  });
  it('keeps the created tab and reports a grouping failure', () => {
    const { picker, source, tabs, runtime, showToast } = setup();
    tabs.group.mockImplementation((_properties, callback) => { runtime.lastError = { message: 'gone' }; callback(); runtime.lastError = undefined; });
    picker.openInTabGroup('https://example.com', source);
    choose('5');
    expect(tabs.create).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('tab opened'), true);
  });
  it('does not open a delayed picker after the user clicks elsewhere', () => {
    const { picker, source, tabGroups } = setup();
    let reply: ((groups: typeof group[]) => void) | undefined;
    tabGroups.query.mockImplementation((_query, callback) => { reply = callback; });
    picker.openInTabGroup('https://example.com', source);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    reply?.([group]);
    expect(state.options).toEqual([]);
  });
  it('ignores a late group query from an older request', () => {
    const { picker, source, tabGroups } = setup();
    const callbacks: Array<(groups: typeof group[]) => void> = [];
    tabGroups.query.mockImplementation((_query, callback) => { callbacks.push(callback); });
    picker.openInTabGroup('https://old.example', source);
    picker.openInTabGroup('https://new.example', source);
    callbacks[0]([group]);
    expect(state.options).toEqual([]);
    callbacks[1]([group]);
    expect(state.options).toHaveLength(2);
  });
});
