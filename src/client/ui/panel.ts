export interface Panel {
  open(): void;
  close(): void;
  setTitle(title: string): void;
}

export function renderPanel(
  title: string,
  content: HTMLElement[],
  onClose?: () => void,
): Panel {
  const overlay = document.createElement('div');
  // 遮罩用黑色疊加：gray-alpha 系列在深色模式下會翻成白色
  overlay.className =
    'fixed inset-0 z-10 flex items-center justify-center bg-black/60 p-4';

  const panel = document.createElement('div');
  panel.className =
    'w-full max-w-(--container-article) rounded border border-gray-400 bg-gray-100 p-6';

  const header = document.createElement('div');
  header.className = 'flex items-center justify-between gap-4';

  const heading = document.createElement('div');
  heading.className = 'text-heading-16 text-gray-1000';
  heading.textContent = title;

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'text-label-13 text-gray-900';
  closeButton.textContent = '✕';

  header.append(heading, closeButton);
  panel.append(header, ...content);
  overlay.append(panel);

  const close = (): void => {
    overlay.remove();
    onClose?.();
  };

  closeButton.addEventListener('click', close);

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });

  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });

  return {
    open(): void {
      document.body.append(overlay);
    },
    close,
    setTitle(nextTitle: string): void {
      heading.textContent = nextTitle;
    },
  };
}
