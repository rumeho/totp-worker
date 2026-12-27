import type {
  AccountInput,
  AccountMeta,
  TotpAlgorithm,
} from '../../shared/types';
import { renderPanel } from './panel';

export interface AccountForm {
  open(account: AccountMeta | null): void;
  close(): void;
}

export interface FormCallbacks {
  onSave: (input: AccountInput, id: string | null) => Promise<void>;
}

const FIELD_CLASS =
  'w-full rounded border border-gray-400 bg-background px-3 py-2 text-copy-14 text-gray-1000';
const LABEL_CLASS = 'mt-2 block text-label-13 text-gray-900';
const BUTTON_PRIMARY =
  'rounded bg-gray-1000 px-4 py-2 text-copy-14 text-background';
const BUTTON_SECONDARY =
  'rounded border border-gray-400 px-4 py-2 text-copy-14 text-gray-1000';

function createField(
  label: string,
  input: HTMLInputElement | HTMLSelectElement,
): HTMLElement {
  const wrapper = document.createElement('label');
  wrapper.className = 'block';
  const caption = document.createElement('span');
  caption.className = LABEL_CLASS;
  caption.textContent = label;
  wrapper.append(caption, input);
  return wrapper;
}

export function renderAccountForm(callbacks: FormCallbacks): AccountForm {
  const form = document.createElement('form');

  const issuerInput = document.createElement('input');
  issuerInput.className = FIELD_CLASS;
  issuerInput.name = 'issuer';
  issuerInput.placeholder = '服務商，例如 GitHub';

  const accountInput = document.createElement('input');
  accountInput.className = FIELD_CLASS;
  accountInput.name = 'account';
  accountInput.placeholder = '賬戶名，例如 alice@example.com';

  const secretInput = document.createElement('input');
  secretInput.className = FIELD_CLASS;
  secretInput.name = 'secret';
  secretInput.placeholder = 'base32 secret';

  const algorithmInput = document.createElement('select');
  algorithmInput.className = FIELD_CLASS;
  algorithmInput.name = 'algorithm';
  for (const value of ['SHA1', 'SHA256', 'SHA512'] as TotpAlgorithm[]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    algorithmInput.append(option);
  }

  const digitsInput = document.createElement('select');
  digitsInput.className = FIELD_CLASS;
  digitsInput.name = 'digits';
  for (const value of ['6', '7', '8']) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    digitsInput.append(option);
  }

  const periodInput = document.createElement('input');
  periodInput.className = FIELD_CLASS;
  periodInput.name = 'period';
  periodInput.type = 'number';
  periodInput.min = '1';
  periodInput.max = '300';
  periodInput.value = '30';

  form.append(
    createField('服務商', issuerInput),
    createField('賬戶名', accountInput),
    createField('Secret', secretInput),
    createField('算法', algorithmInput),
    createField('位數', digitsInput),
    createField('週期（秒）', periodInput),
  );

  const status = document.createElement('div');
  status.className = 'mt-3 text-copy-13 text-red-700';

  const actions = document.createElement('div');
  actions.className = 'mt-4 flex gap-3';
  const saveButton = document.createElement('button');
  saveButton.type = 'submit';
  saveButton.className = BUTTON_PRIMARY;
  saveButton.textContent = '儲存';
  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = BUTTON_SECONDARY;
  cancelButton.textContent = '取消';
  actions.append(saveButton, cancelButton);

  form.append(status, actions);

  const panel = renderPanel('新增賬戶', [form]);
  let editingId: string | null = null;

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const input: AccountInput = {
      issuer: issuerInput.value.trim(),
      account: accountInput.value.trim(),
      secret: secretInput.value.trim(),
      algorithm: algorithmInput.value as TotpAlgorithm,
      digits: Number(digitsInput.value),
      period: Number(periodInput.value),
    };

    void callbacks
      .onSave(input, editingId)
      .then(() => {
        panel.close();
      })
      .catch((error: unknown) => {
        status.textContent =
          error instanceof Error ? error.message : '儲存失敗';
      });
  });

  cancelButton.addEventListener('click', () => panel.close());

  return {
    open(account: AccountMeta | null): void {
      editingId = account?.id ?? null;
      panel.setTitle(account ? '編輯賬戶' : '新增賬戶');
      issuerInput.value = account?.issuer ?? '';
      accountInput.value = account?.account ?? '';
      secretInput.value = '';
      secretInput.placeholder = account ? '留空則不變更' : 'base32 secret';
      algorithmInput.value = account?.algorithm ?? 'SHA1';
      digitsInput.value = String(account?.digits ?? 6);
      periodInput.value = String(account?.period ?? 30);
      status.textContent = '';
      panel.open();
    },
    close(): void {
      panel.close();
    },
  };
}
