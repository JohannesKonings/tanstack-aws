import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { authClient } from '#apps/webapp-admin/auth/client.ts';

export const Route = createFileRoute('/_guest/sign-in')({
  component: SignInPage,
});

function SignInPage() {
  const [error, setError] = useState<string | undefined>();
  const [pendingProvider, setPendingProvider] = useState<'github' | 'microsoft' | undefined>();

  const signIn = (provider: 'github' | 'microsoft') => {
    setError(undefined);
    setPendingProvider(provider);
    void authClient.signIn
      .social({ callbackURL: '/', provider })
      .then((result) => {
        if (result.error) {
          setPendingProvider(undefined);
          setError('Sign-in could not start. Check the OAuth app settings and try again.');
        }
      })
      .catch(() => {
        setPendingProvider(undefined);
        setError('Sign-in could not start. Check the OAuth app settings and try again.');
      });
  };

  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <div className="w-full max-w-md rounded-lg border border-zinc-800 px-8 py-10">
        <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
        <p className="mt-3 text-zinc-400">
          Admin access uses your GitHub or Microsoft Entra ID account.
        </p>
        <div className="mt-8 flex flex-col gap-3">
          <button
            type="button"
            className="cursor-pointer rounded-md bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-950 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={pendingProvider !== undefined}
            onClick={() => {
              signIn('github');
            }}
          >
            {pendingProvider === 'github' ? 'Redirecting…' : 'Continue with GitHub'}
          </button>
          <button
            type="button"
            className="cursor-pointer rounded-md border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={pendingProvider !== undefined}
            onClick={() => {
              signIn('microsoft');
            }}
          >
            {pendingProvider === 'microsoft' ? 'Redirecting…' : 'Continue with Microsoft Entra ID'}
          </button>
        </div>
        {error ? (
          <p className="mt-4 text-red-300" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </main>
  );
}
