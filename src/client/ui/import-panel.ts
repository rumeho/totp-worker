import { renderPanel } from './panel';

export interface ImportPanel {
  open(): void;
  close(): void;
}

export interface ImportCallbacks {
  onImport: (uris: string[]) => Promise<void>;
}

const FIELD_CLASS =
  'w-full rounded border border-gray-400 bg-background px-3 py-2 text-copy-14 text-gray-1000';
const BUTTON_PRIMARY =
  'rounded bg-gray-1000 px-4 py-2 text-copy-14 text-background';
const BUTTON_SECONDARY =
  'rounded border border-gray-400 px-4 py-2 text-copy-14 text-gray-1000';

export function renderImportPanel(callbacks: ImportCallbacks): ImportPanel {
  const hint = document.createElement('div');
  hint.className = 'mt-2 text-copy-13 text-gray-900';
  hint.textContent = '每行一條 otpauth://totp/... 格式的 URI';

  const area = document.createElement('textarea');
  area.className = `${FIELD_CLASS} mt-2`;
  area.rows = 6;
  area.placeholder = 'otpauth://totp/服務商:賬戶名?secret=...';

  const status = document.createElement('div');
  status.className = 'mt-3 text-copy-13 text-red-700';

  const actions = document.createElement('div');
  actions.className = 'mt-4 flex gap-3';
  const importButton = document.createElement('button');
  importButton.type = 'button';
  importButton.className = BUTTON_PRIMARY;
  importButton.textContent = '匯入';
  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = BUTTON_SECONDARY;
  cancelButton.textContent = '取消';
  actions.append(importButton, cancelButton);

  const panel = renderPanel('批量匯入', [hint, area, status, actions]);

  importButton.addEventListener('click', () => {
    const uris = area.value
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '');

    if (uris.length === 0) {
      status.textContent = '請貼上至少一條 URI';
      return;
    }

    void callbacks
      .onImport(uris)
      .then(() => {
        panel.close();
      })
      .catch((error: unknown) => {
        status.textContent =
          error instanceof Error ? error.message : '匯入失敗';
      });
  });

  cancelButton.addEventListener('click', () => panel.close());

  return {
    open(): void {
      area.value = '';
      status.textContent = '';
      panel.open();
    },
    close(): void {
      panel.close();
    },
  };
}
