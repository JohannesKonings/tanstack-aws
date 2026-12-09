import { createFileRoute } from '@tanstack/react-router';

const handler = async ({ request }: { request: Request }) => {
  const { resolveAuth } = await import('#apps/webapp-admin/auth/runtime.ts');
  const auth = await resolveAuth(request);
  return auth.handler(request);
};

export const Route = createFileRoute('/api/auth/$')({
  server: {
    handlers: {
      GET: handler,
      POST: handler,
    },
  },
});
