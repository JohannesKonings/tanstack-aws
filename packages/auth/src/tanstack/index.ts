import { queryOptions, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import type { AuthUser } from '../guards.ts';

export {
  AuthUnauthorizedError,
  authGuardDecision,
  guestGuardDecision,
  HOME_PATH,
  runAuthMiddleware,
  SIGN_IN_PATH,
} from '../guards.ts';
export type { AuthUser, GuardDecision, SessionQuery } from '../guards.ts';

type GetUser = () => Promise<AuthUser | null>;

/** Query key `['auth']`. `getUser` is the app's compiled server function. */
export const authQueryOptions = (getUser: GetUser) =>
  queryOptions({
    queryFn: () => getUser(),
    queryKey: ['auth'],
  });

/** Client hooks bound to one compiled `getUser` server function. */
export const createAuthHooks = (getUser: GetUser) => {
  const options = () => authQueryOptions(getUser);
  return {
    authQueryOptions: options,
    useAuth: () => {
      const query = useQuery(options());
      return { isPending: query.isPending, user: query.data ?? null };
    },
    useAuthSuspense: () => {
      const query = useSuspenseQuery(options());
      return { user: query.data };
    },
  };
};
