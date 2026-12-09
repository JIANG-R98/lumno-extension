// Shared picker for opening a New Tab site in a browser tab group.
import { createSelectMenuController, type SelectMenuInstance } from './react/select-menu';
import { getDismissStack } from './dismiss-stack';
import type { ShowToast, Translate } from './newtab-types';
import type { SelectMenuOption } from '../shared/react/select-menu/menu-options';

const colors: Record<string, string> = {
  grey: '#9aa0a6', blue: '#8ab4f8', red: '#f28b82', yellow: '#fdd663',
  green: '#81c995', pink: '#ff8bcb', purple: '#c58af9', cyan: '#78d9ec', orange: '#fcad70'
};

function groupIcon(color: string): string {
  const fill = colors[color] || colors.grey;
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="5" fill="${fill}"/></svg>`)}`;
}

function createTabGroupPicker({ t, showToast }: { t: Translate; showToast: ShowToast }) {
  const controller = createSelectMenuController();
  let picker: SelectMenuInstance | null = null;
  let generation = 0;
  let loading = false;
  let pending: { url: string; windowId: number; groups: chrome.tabGroups.TabGroup[] } | null = null;

  function close(): void {
    generation += 1;
    loading = false;
    pending = null;
    if (picker) controller.setOpen(picker.wrapper, false);
  }
  document.addEventListener('pointerdown', () => { if (loading) close(); }, true);
  getDismissStack().register('open-in-tab-group', {
    isOpen: () => Boolean(picker && controller.isOpen(picker.wrapper)), close
  });

  function fail(key: string, fallback: string): void { loading = false; showToast(t(key, fallback), true); }

  function openSelected(action: string): void {
    const request = pending;
    pending = null;
    if (!request) return;
    const groupId = action === 'new' ? null : Number(action);
    if (groupId !== null && !request.groups.some((group) => group.id === groupId)) return;
    const create = () => {
      try {
        chrome.tabs.create({ url: request.url, windowId: request.windowId, active: false }, (tab) => {
          if (chrome.runtime.lastError || !tab || typeof tab.id !== 'number') {
            fail('newtab_tab_group_open_failed', 'Could not open the tab.');
            return;
          }
          try {
            chrome.tabs.group(groupId === null ? { tabIds: tab.id } : { tabIds: tab.id, groupId }, () => {
              if (chrome.runtime.lastError) fail('newtab_tab_group_add_failed', 'The tab opened, but could not be added to the group.');
            });
          } catch {
            fail('newtab_tab_group_add_failed', 'The tab opened, but could not be added to the group.');
          }
        });
      } catch {
        fail('newtab_tab_group_open_failed', 'Could not open the tab.');
      }
    };
    if (groupId === null) { create(); return; }
    try {
      chrome.tabGroups.get(groupId, (group) => {
        if (chrome.runtime.lastError || !group || group.windowId !== request.windowId) {
          fail('newtab_tab_group_unavailable', 'This group is no longer available. Please try again.');
          return;
        }
        create();
      });
    } catch {
      fail('newtab_tab_group_unavailable', 'This group is no longer available. Please try again.');
    }
  }

  function ensurePicker(): SelectMenuInstance | null {
    if (picker) return picker;
    picker = controller.createSelect({
      id: '_x_extension_open_in_tab_group_2026_unique_',
      selectId: '_x_extension_open_in_tab_group_select_2026_unique_',
      className: 'x-nt-shortcut-context-menu',
      menuClassName: 'x-nt-shortcut-context-menu-portal',
      iconOnly: true, triggerIconName: 'ri-more-line', menuAlign: 'middle',
      menuWidth: 'content', menuMinWidth: 160, menuMaxWidth: 260,
      menuPortal: true, menuPortalZIndex: 10070, menuPortalOffset: -6,
      ariaLabel: t('newtab_open_in_tab_group', 'Open in tab group'),
      options: [], onAction: ({ action }) => openSelected(action)
    });
    if (picker) {
      picker.trigger.tabIndex = -1;
      (document.body || document.documentElement).appendChild(picker.wrapper);
    }
    return picker;
  }

  function openInTabGroup(url: string, source: HTMLElement): void {
    close();
    const requestId = generation;
    if (!url || !chrome.tabs?.getCurrent || !chrome.tabs.group || !chrome.tabGroups?.query) {
      fail('newtab_tab_group_unsupported', 'Tab groups are unavailable in this browser.');
      return;
    }
    loading = true;
    try {
      chrome.tabs.getCurrent((tab) => {
        if (requestId !== generation) return;
        if (chrome.runtime.lastError || !tab || typeof tab.windowId !== 'number') {
          fail('newtab_tab_group_unsupported', 'Tab groups are unavailable in this browser.'); return;
        }
        const windowId = tab.windowId;
        try {
          chrome.tabGroups.query({ windowId }, (groups) => {
            if (requestId !== generation) return;
            if (chrome.runtime.lastError || !groups) {
              fail('newtab_tab_group_unsupported', 'Tab groups are unavailable in this browser.'); return;
            }
            loading = false;
            if (!source.isConnected) return;
            const menu = ensurePicker();
            if (!menu) return;
            const options: SelectMenuOption[] = groups.map((group) => ({
              action: String(group.id), value: String(group.id),
              label: group.title || t('newtab_tab_group_untitled', 'Unnamed group'), iconUrl: groupIcon(group.color)
            }));
            options.push({ action: 'new', value: 'new',
              label: t('newtab_tab_group_create', 'New group and open'), dividerBefore: groups.length > 0 });
            pending = { url, windowId, groups };
            const rect = source.getBoundingClientRect();
            menu.wrapper.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
            menu.wrapper.style.top = `${Math.round(rect.bottom)}px`;
            controller.setOptions(menu.wrapper, options, '');
            controller.setOpen(menu.wrapper, true);
            menu.trigger.focus();
          });
        } catch { fail('newtab_tab_group_unsupported', 'Tab groups are unavailable in this browser.'); }
      });
    } catch { fail('newtab_tab_group_unsupported', 'Tab groups are unavailable in this browser.'); }
  }
  return { openInTabGroup };
}

export { createTabGroupPicker };
