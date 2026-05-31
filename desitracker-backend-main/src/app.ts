// import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Application, Request, Response } from 'express';
import cron from 'node-cron';
import router from './routes';
import { runForgotClockOutReminder } from './modules/rota/timesheet/timesheet.reminder';
import { runShiftStartReminder } from './modules/rota/timesheet/timesheet.shiftreminder';

import globalErrorHandler from './middlewares/globalErrorHandler';
import notFound from './middlewares/notFound';

const app: Application = express();
const allowedOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://8dd9-123-253-215-113.ngrok-free.app',
  'https://deshi-tracker-frontend-bwt5.vercel.app',
  'http://desitracker.com',
  'https://desitracker.com',
  'https://www.desitracker.com',
  'http://www.desitracker.com'
];

app.use(
  cors({
    origin: true,
    credentials: true,
  }),
);

//parsers(middlewares)
app.use(express.json({ limit: '100mb' }));
app.use('/api/v1', router);

const test = async (req: Request, res: Response) => {
  res.send('Business Tracker Server is running..');
};
app.get('/', test);
app.use(globalErrorHandler);
app.use(notFound);

// ── Push notification cron jobs ───────────────────────────────────────────────
// Every minute: remind staff whose shift starts in ~1 hour.
cron.schedule('* * * * *', () => {
  runShiftStartReminder().catch((e) =>
    console.error('[cron:shiftReminder]', e?.message),
  );
});

// Every 10 minutes: remind staff who forgot to clock out.
cron.schedule('*/10 * * * *', () => {
  runForgotClockOutReminder().catch((e) =>
    console.error('[cron:forgotClockOut]', e?.message),
  );
});

export default app;
