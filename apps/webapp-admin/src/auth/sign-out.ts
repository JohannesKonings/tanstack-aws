import { SIGN_IN_PATH } from '@tanstack-aws/auth/tanstack';
import type { QueryClient } from '@tanstack/react-query';

type SignOutResult = {
  error: unknown;
};

/** Clears the cached session and opens the sign-in page after the server signs out. */
export const signOutToSignIn = async (options: {
  navigate: (to: typeof SIGN_IN_PATH) => Promise<unknown>;
  queryClient: Pick<QueryClient, 'removeQueries'>;
  queryKey: readonly unknown[];
  signOut: () => Promise<SignOutResult>;
}): Promise<boolean> => {
  const result = await options.signOut();
  if (result.error) {
    return false;
  }
  await options.queryClient.removeQueries({ queryKey: options.queryKey });
  await options.navigate(SIGN_IN_PATH);
  return true;
};
