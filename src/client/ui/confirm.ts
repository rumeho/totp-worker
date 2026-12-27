import { renderPanel } from './panel';

export interface ConfirmPanel {
  confirm(message: string, actionLabel: string): Promise<boolean>;
}

const BUTTON_PRIMARY =
  'rounded bg-gray-1000 px-4 py-2 text-copy-14 text-background';
const BUTTON_SECONDARY =
  'rounded border border-gray-400 px-4 py-2 text-copy-14 text-gray-1000';

export function renderConfirm(): ConfirmPanel {
  return {
    confirm(message: string, actionLabel: string): Promise<boolean> {
      return new Promise((resolve) => {
        const text = document.createElement('div');
        text.className = 'mt-2 text-copy-14 text-gray-1000';
        text.textContent = message;

        const actions = document.createElement('div');
        actions.className = 'mt-4 flex gap-3';
        const confirmButton = document.createElement('button');
        confirmButton.type = 'button';
        confirmButton.className = BUTTON_PRIMARY;
        confirmButton.textContent = actionLabel;
        const cancelButton = document.createElement('button');
        cancelButton.type = 'button';
        cancelButton.className = BUTTON_SECONDARY;
        cancelButton.textContent = '取消';
        actions.append(confirmButton, cancelButton);

        let settled = false;
        const finish = (result: boolean): void => {
          if (settled) return;
          settled = true;
          resolve(result);
        };

        const panel = renderPanel('請確認', [text, actions], () =>
          finish(false),
        );

        confirmButton.addEventListener('click', () => {
          finish(true);
          panel.close();
        });
        cancelButton.addEventListener('click', () => panel.close());

        panel.open();
      });
    },
  };
}
