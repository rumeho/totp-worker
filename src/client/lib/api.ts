import type { ApiError } from '../../shared/types';

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  if (!response.ok) {
    const payload = (await response
      .json()
      .catch(() => null)) as ApiError | null;
    const message = payload?.error?.message ?? `請求失敗（${response.status}）`;
    throw new Error(message);
  }

  return (await response.json()) as T;
}
