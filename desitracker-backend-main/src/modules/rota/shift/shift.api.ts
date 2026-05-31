import express from 'express';
import { RotaShiftController } from './shift.controller';

const router = express.Router();

// ✅ If you want shift-only auth:
// router.use(auth);
// router.use(memberAuth);

router.post('/', RotaShiftController.create);
router.get('/', RotaShiftController.getAll);
router.get('/:id', RotaShiftController.getById);
router.patch('/:id', RotaShiftController.update);
router.delete('/:id', RotaShiftController.remove);

// Absence cover endpoints. Register before any wildcard would shadow them.
router.get('/:id/cover-options', RotaShiftController.availableForCover);
router.post('/:id/request-cover', RotaShiftController.requestCover);
router.post('/:id/assign-cover', RotaShiftController.assignCover);

export const RotaShiftRoutes = router;
