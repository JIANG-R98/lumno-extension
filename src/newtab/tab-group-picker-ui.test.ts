import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { createTabGroupPicker } from './tab-group-picker';
import { queryHtmlElement } from '../shared/dom-lookup';

// Exercises the real select menu, including its portal and click handler.
it('opens the group picker and chooses a group from the menu', () => {
  const group = { id: 5, windowId: 9, color: 'blue', title: 'Work', collapsed: false };
  const create = vi.fn((_options, callback) => callback({ id: 12 }));
  const groupTabs = vi.fn((_options, callback) => callback());
  vi.stubGlobal('chrome', {
    runtime: {},
    tabs: { getCurrent: (callback: (tab: { windowId: number }) => void) => callback({ windowId: 9 }), create, group: groupTabs },
    tabGroups: {
      query: (_query: unknown, callback: (groups: typeof group[]) => void) => callback([group]),
      get: (_id: number, callback: (value: typeof group) => void) => callback(group)
    }
  });
  const source = document.createElement('button');
  document.body.appendChild(source);
  const picker = createTabGroupPicker({ t: (_key, fallback) => fallback, showToast: vi.fn() });
  act(() => picker.openInTabGroup('https://example.com', source));
  const item = queryHtmlElement(document, '[data-value="5"]');
  expect(item?.textContent).toContain('Work');
  act(() => item?.click());
  expect(groupTabs).toHaveBeenCalledWith({ tabIds: 12, groupId: 5 }, expect.any(Function));
});
afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren(); });
