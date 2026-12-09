import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { guestGuardDecision, loadAuthUser } from '#apps/webapp-admin/auth/bindings.ts';

export const Route = createFileRoute('/_guest')({
  beforeLoad: async ({ context }) => {
    const user = await loadAuthUser(context.queryClient);
    const decision = guestGuardDecision(user);
    if (decision.kind === 'redirect') {
      throw redirect({ to: decision.to });
    }
  },
  component: Outlet,
});
