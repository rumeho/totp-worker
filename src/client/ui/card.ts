import type { AccountMeta } from '../../shared/types';
import { copyText } from '../lib/clipboard';
import { formatCountdown } from '../lib/format';

export interface AccountCard {
  element: HTMLElement;
  update(code: string, expiresAt: number): void;
  tick(now: number): void;
}

export interface CardActions {
  onEdit: () => void;
  onDelete: () => void;
}

const COPY_FEEDBACK_MS = 1200;

export function renderAccountCard(
  meta: AccountMeta,
  actions: CardActions,
): AccountCard {
  const element = document.createElement('div');
  element.className =
    'rounded border border-gray-400 bg-gray-100 p-4 hover:bg-gray-200';
  element.setAttribute('role', 'button');
  element.tabIndex = 0;
  element.dataset['id'] = meta.id;

  const header = document.createElement('div');
  header.className = 'flex items-start justify-between gap-4';

  const title = document.createElement('div');
  const issuer = document.createElement('div');
  issuer.className = 'text-heading-20 text-gray-1000';
  issuer.textContent = meta.issuer;
  const account = document.createElement('div');
  account.className = 'text-copy-14 text-gray-900';
  account.textContent = meta.account;
  title.append(issuer, account);

  const countdown = document.createElement('div');
  countdown.className = 'text-label-13 text-gray-700';

  header.append(title, countdown);

  const code = document.createElement('div');
  code.className = 'mt-3 font-mono text-heading-32 text-gray-1000';
  code.textContent = '······';

  const footer = document.createElement('div');
  footer.className = 'mt-3 flex gap-4';
  const editButton = document.createElement('button');
  editButton.type = 'button';
  editButton.className = 'text-label-13 text-blue-700';
  editButton.textContent = '編輯';
  const deleteButton = document.createElement('button');
  deleteButton.type = 'button';
  deleteButton.className = 'text-label-13 text-red-700';
  deleteButton.textContent = '刪除';
  footer.append(editButton, deleteButton);

  element.append(header, code, footer);

  let currentCode = '';
  let expiresAt = 0;

  const copy = async (): Promise<void> => {
    if (!currentCode) return;
    const copied = await copyText(currentCode);
    if (!copied) return;

    code.textContent = '已複製';
    code.classList.remove('text-gray-1000');
    code.classList.add('text-green-700');
    window.setTimeout(() => {
      code.textContent = currentCode;
      code.classList.remove('text-green-700');
      code.classList.add('text-gray-1000');
    }, COPY_FEEDBACK_MS);
  };

  element.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('button')) return;
    void copy();
  });

  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    void copy();
  });

  editButton.addEventListener('click', () => actions.onEdit());
  deleteButton.addEventListener('click', () => actions.onDelete());

  return {
    element,
    update(nextCode: string, nextExpiresAt: number): void {
      currentCode = nextCode;
      expiresAt = nextExpiresAt;
      code.textContent = nextCode;
      countdown.textContent = formatCountdown(nextExpiresAt);
    },
    tick(now: number): void {
      countdown.textContent = formatCountdown(expiresAt, now);
    },
  };
}
