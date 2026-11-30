import { pingStageDatabase } from '@tanstack-aws/aurora';
import { createServerFn } from '@tanstack/react-start';

export const pingAurora = createServerFn({ method: 'POST' }).handler(async () => {
  await pingStageDatabase();
});
