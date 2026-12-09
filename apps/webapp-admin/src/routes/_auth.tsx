import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { authGuardDecision, loadAuthUser } from '#apps/webapp-admin/auth/bindings.ts';

export const Route = createFileRoute('/_auth')({
  beforeLoad: async ({ context }) => {
    const user = await loadAuthUser(context.queryClient);
    const decision = authGuardDecision(user);
    if (decision.kind === 'redirect') {
      throw redirect({ to: decision.to });
    }
  },
  component: Outlet,
});
