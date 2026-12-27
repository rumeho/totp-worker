import '../styles/global.css';
import type { AccountInput, ServerMessage } from '../shared/types';
import { apiFetch } from './lib/api';
import { connectStream } from './lib/stream';
import { renderAccountForm } from './ui/form';
import { renderConfirm } from './ui/confirm';
import { renderImportPanel } from './ui/import-panel';
import { renderAccountGrid } from './ui/list';

const root = document.querySelector<HTMLElement>('#app');
if (!root) {
  throw new Error('缺少 #app 容器');
}

const grid = renderAccountGrid();

const form = renderAccountForm({
  onSave: async (input: AccountInput, id: string | null) => {
    const payload: Partial<AccountInput> = { ...input };
    // 編輯時 secret 留空代表不變更，因此不送出該字段
    if (!payload.secret) delete payload.secret;

    if (id) {
      await apiFetch(`/api/accounts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      return;
    }

    await apiFetch('/api/accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
});

const importPanel = renderImportPanel({
  onImport: async (uris: string[]) => {
    await apiFetch('/api/accounts/import', {
      method: 'POST',
      body: JSON.stringify({ uris }),
    });
  },
});

const confirmPanel = renderConfirm();

const removeAccount = async (id: string, label: string): Promise<void> => {
  const confirmed = await confirmPanel.confirm(
    `確定刪除 ${label}？`,
    '確定刪除',
  );
  if (!confirmed) {
    return;
  }
  await apiFetch(`/api/accounts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
};

const header = document.createElement('header');
header.className = 'flex items-center justify-between gap-4';

const title = document.createElement('div');
title.className = 'text-heading-24 text-gray-1000';
title.textContent = '賬戶管理';

const headerActions = document.createElement('div');
headerActions.className = 'flex gap-3';

const addButton = document.createElement('button');
addButton.type = 'button';
addButton.className =
  'rounded bg-gray-1000 px-4 py-2 text-copy-14 text-background';
addButton.textContent = '新增';
addButton.addEventListener('click', () => form.open(null));

const importButton = document.createElement('button');
importButton.type = 'button';
importButton.className =
  'rounded border border-gray-400 px-4 py-2 text-copy-14 text-gray-1000';
importButton.textContent = '匯入';
importButton.addEventListener('click', () => importPanel.open());

headerActions.append(addButton, importButton);
header.append(title, headerActions);

const main = document.createElement('main');
main.className = 'mt-8';
main.append(grid.element);

root.className = 'page-container py-8';
root.append(header, main);

connectStream((message: ServerMessage) => {
  if (message.type === 'accounts') {
    grid.render(message.accounts, (account) => ({
      onEdit: () => form.open(account),
      onDelete: () =>
        void removeAccount(account.id, `${account.issuer}:${account.account}`),
    }));
  }

  grid.updateCodes(message.items);
});

window.setInterval(() => grid.tick(Date.now()), 1000);
