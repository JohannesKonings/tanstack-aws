import { probeStageDatabase } from '@tanstack-aws/aurora';
import { createServerFn } from '@tanstack/react-start';

export const pingAurora = createServerFn({ method: 'POST' }).handler(async () =>
  probeStageDatabase(),
);
