// Forgot-to-clock-out reminder job.
//
// Runs periodically and finds open timesheets (clockOut = null) where the
// scheduled shift ended more than FORGOT_THRESHOLD_MIN minutes ago AND the
// staff member has not started overtime. Sends ONE email per timesheet —
// `reminderSentAt` is stamped so we never re-email the same entry.

import { RotaTimesheet } from './timesheet.model';
import { RotaShift } from '../shift/shift.model';
import { RotaEmployee } from '../employee/employee.model';
import sendEmail from '../../../utils/lib/sendEmail';
import { sendExpoPush } from '../../../utils/lib/push';

const FORGOT_THRESHOLD_MIN = 30;

function buildEmailBody(opts: {
  firstName: string;
  shiftEnd: Date;
  overdueMinutes: number;
}) {
  const overdueHM = (() => {
    const m = opts.overdueMinutes;
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (h && r) return `${h}h ${r}m`;
    if (h) return `${h}h`;
    return `${r}m`;
  })();

  const endStr = opts.shiftEnd.toLocaleString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit',
  });

  return `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px;">
      <h2 style="color: #b45309; margin: 0 0 12px 0;">Forgot to clock out?</h2>
      <p style="color: #0f172a; font-size: 15px; line-height: 1.5;">
        Hi ${opts.firstName || 'there'},
      </p>
      <p style="color: #334155; font-size: 14px; line-height: 1.6;">
        Your scheduled shift ended at <b>${endStr}</b>
        (about <b>${overdueHM} ago</b>) but you are still clocked in on Deshi Tracker.
      </p>
      <p style="color: #334155; font-size: 14px; line-height: 1.6;">
        Please open the app and either <b>clock out</b>, or
        <b>start overtime</b> if you are still working.
      </p>
      <p style="color: #94a3b8; font-size: 12px; margin-top: 20px;">
        — Deshi Tracker (automated reminder)
      </p>
    </div>
  `;
}

export async function runForgotClockOutReminder(): Promise<{
  checked: number;
  emailed: number;
  failed: number;
}> {
  const now = new Date();
  const cutoff = new Date(now.getTime() - FORGOT_THRESHOLD_MIN * 60 * 1000);

  // Candidates: still clocked in, never reminded, has a shift attached.
  const candidates = await RotaTimesheet.find({
    clockOut: null,
    isDeleted: false,
    reminderSentAt: null,
    shift: { $ne: null },
  })
    .populate<{ shift: { _id: any; endAt: Date } }>('shift', 'endAt')
    .populate<{ employee: { _id: any; firstName: string; email: string } }>(
      'employee',
      'firstName email',
    )
    .lean({ virtuals: false });

  let emailed = 0;
  let failed = 0;

  for (const ts of candidates) {
    const shift = (ts as any).shift;
    const employee = (ts as any).employee;
    if (!shift?.endAt || !employee?.email) continue;

    const shiftEnd = new Date(shift.endAt);
    if (shiftEnd.getTime() > cutoff.getTime()) continue;

    // Skip if overtime is running — they're still working intentionally.
    const otStatus = (ts as any).overtime?.status;
    if (otStatus === 'RUNNING') continue;

    const overdueMinutes = Math.floor(
      (now.getTime() - shiftEnd.getTime()) / 60000,
    );

    try {
      await sendEmail({
        email: employee.email,
        subject: 'Reminder: please clock out — Deshi Tracker',
        message: buildEmailBody({
          firstName: employee.firstName || '',
          shiftEnd,
          overdueMinutes,
        }),
      });

      // Also send a push notification if the employee has a token.
      const empDoc = await RotaEmployee.findById((ts as any).employee).select('expoPushToken').lean();
      const pushToken = (empDoc as any)?.expoPushToken;
      if (pushToken) {
        await sendExpoPush({
          to: pushToken,
          title: '⚠️ Forgot to clock out?',
          body: `Your shift ended ${overdueMinutes} min ago. Please clock out or start overtime.`,
          sound: 'default',
          data: { type: 'FORGOT_CLOCKOUT', timesheetId: String((ts as any)._id) },
        });
      }

      await RotaTimesheet.updateOne(
        { _id: (ts as any)._id },
        { $set: { reminderSentAt: now } },
      );
      emailed += 1;
    } catch (err: any) {
      failed += 1;
      console.error(
        `[forgotClockOut] failed for timesheet ${(ts as any)._id}: ${err?.message}`,
      );
    }
  }

  return { checked: candidates.length, emailed, failed };
}
