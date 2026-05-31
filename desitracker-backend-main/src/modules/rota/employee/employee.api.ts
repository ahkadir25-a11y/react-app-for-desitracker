import express from 'express';
import { RotaEmployeeController } from './employee.controller';
import auth from '../../../middlewares/auth';

const router = express.Router();

// Public — staff who don't yet have an account use this to set their password.
// Must be registered BEFORE '/:id' patterns so it isn't swallowed by them.
router.post('/accept-invite', RotaEmployeeController.acceptInvite);

// Signed-in users (any role) can ask what permissions they have.
router.get('/me/permissions', auth('business_owner', 'admin', 'staff', 'user'), RotaEmployeeController.getMyPermissions);

// Staff saves their Expo push token after granting notification permission.
router.put('/me/push-token', auth('staff', 'business_owner', 'admin', 'user'), RotaEmployeeController.savePushToken);

router.post('/', RotaEmployeeController.create);
router.get('/', RotaEmployeeController.getAll);
router.get('/:id', RotaEmployeeController.getById);
router.patch('/:id', RotaEmployeeController.update);
router.delete('/:id', RotaEmployeeController.remove);
router.post('/:id/resend-invite', RotaEmployeeController.resendInvite);

export const RotaEmployeeRoutes = router;
