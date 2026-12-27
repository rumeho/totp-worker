import type { AccountMeta, CodeItem } from '../../shared/types';
import { renderAccountCard, type AccountCard, type CardActions } from './card';

export interface AccountGrid {
  element: HTMLElement;
  render(
    accounts: AccountMeta[],
    createActions: (account: AccountMeta) => CardActions,
  ): void;
  updateCodes(items: CodeItem[]): void;
  tick(now: number): void;
}

export function renderAccountGrid(): AccountGrid {
  const element = document.createElement('div');
  element.className = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3';

  const cards = new Map<string, AccountCard>();

  const renderEmptyState = (): void => {
    const empty = document.createElement('div');
    empty.className =
      'rounded border border-gray-400 bg-gray-100 p-8 text-center';
    const title = document.createElement('div');
    title.className = 'text-heading-16 text-gray-1000';
    title.textContent = '尚無賬戶';
    const hint = document.createElement('div');
    hint.className = 'mt-1 text-copy-14 text-gray-900';
    hint.textContent = '點擊右上角「新增」手動輸入 secret';
    empty.append(title, hint);
    element.append(empty);
  };

  return {
    element,
    render(
      accounts: AccountMeta[],
      createActions: (account: AccountMeta) => CardActions,
    ): void {
      element.replaceChildren();
      cards.clear();

      if (accounts.length === 0) {
        renderEmptyState();
        return;
      }

      for (const account of accounts) {
        const card = renderAccountCard(account, createActions(account));
        cards.set(account.id, card);
        element.append(card.element);
      }
    },
    updateCodes(items: CodeItem[]): void {
      for (const item of items) {
        cards.get(item.id)?.update(item.code, item.expiresAt);
      }
    },
    tick(now: number): void {
      for (const card of cards.values()) {
        card.tick(now);
      }
    },
  };
}
