// Central place to start all background cron jobs. Called once from
// server.ts after the DB connection succeeds.

import cron from 'node-cron';
import { runForgotClockOutReminder } from '../modules/rota/timesheet/timesheet.reminder';

let started = false;

export function startCronJobs(): void {
  if (started) return;
  started = true;

  // Every 10 minutes: email staff who forgot to clock out.
  cron.schedule('*/10 * * * *', async () => {
    try {
      const result = await runForgotClockOutReminder();
      if (result.emailed > 0 || result.failed > 0) {
        console.log(
          `[cron] forgotClockOut — checked ${result.checked}, emailed ${result.emailed}, failed ${result.failed}`,
        );
      }
    } catch (err: any) {
      console.error('[cron] forgotClockOut crashed:', err?.message);
    }
  });

  console.log('[cron] scheduled jobs registered');
}
