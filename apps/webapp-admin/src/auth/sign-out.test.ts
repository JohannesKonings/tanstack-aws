import { SIGN_IN_PATH } from '@tanstack-aws/auth/tanstack';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vite-plus/test';
import { loadAuthUser } from './bindings.ts';
import { signOutToSignIn } from './sign-out.ts';

const user = { id: 'user-1', email: 'ada@example.com', name: 'Ada' };

describe('signOutToSignIn', () => {
  it('drops the cached user and opens the sign-in page', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['auth'], user);
    const navigate = vi.fn(() => Promise.resolve());

    await expect(
      signOutToSignIn({
        navigate,
        queryClient,
        queryKey: ['auth'],
        signOut: () => Promise.resolve({ error: null }),
      }),
    ).resolves.toBe(true);

    expect(queryClient.getQueryData(['auth'])).toBeUndefined();
    expect(navigate).toHaveBeenCalledWith(SIGN_IN_PATH);
  });

  it('stays on the current page when sign-out fails', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['auth'], user);
    const navigate = vi.fn(() => Promise.resolve());

    await expect(
      signOutToSignIn({
        navigate,
        queryClient,
        queryKey: ['auth'],
        signOut: () => Promise.resolve({ error: { message: 'unavailable' } }),
      }),
    ).resolves.toBe(false);

    expect(queryClient.getQueryData(['auth'])).toEqual(user);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('loadAuthUser', () => {
  it('asks the server instead of trusting a cached user', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(['auth'], user);
    const fetchQuery = vi.spyOn(queryClient, 'fetchQuery').mockResolvedValue(null);

    await expect(loadAuthUser(queryClient)).resolves.toBeNull();
    expect(fetchQuery).toHaveBeenCalled();
  });
});
