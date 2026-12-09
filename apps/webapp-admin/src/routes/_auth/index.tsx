import { useMutation } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn, useServerFn } from '@tanstack/react-start';
import { authMiddleware } from '#apps/webapp-admin/auth/bindings.ts';

const echoPost = createServerFn({ method: 'POST' })
  .middleware([authMiddleware])
  .validator((data: { message: string }) => data)
  .handler(async ({ data }) => ({
    echoed: data.message,
    ok: true as const,
  }));

export const Route = createFileRoute('/_auth/')({
  component: AdminHome,
});

function AdminHome() {
  const sendEcho = useServerFn(echoPost);
  const echoMutation = useMutation({
    mutationFn: () => sendEcho({ data: { message: 'ping' } }),
  });

  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <div className="text-center">
        <h1 className="text-3xl font-semibold tracking-tight">Admin</h1>
        <p className="mt-3 text-zinc-400">Internal operations console for TanStack AWS Examples.</p>
        <button
          type="button"
          className="mt-8 cursor-pointer rounded-md bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-950 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={echoMutation.isPending}
          onClick={() => echoMutation.mutate()}
        >
          {echoMutation.isPending ? 'Sending…' : 'Send POST'}
        </button>
        {echoMutation.data ? (
          <p className="mt-4 text-emerald-300">POST ok: {echoMutation.data.echoed}</p>
        ) : null}
        {echoMutation.isError ? (
          <p className="mt-4 text-red-300" role="alert">
            POST failed.
          </p>
        ) : null}
      </div>
    </main>
  );
}
