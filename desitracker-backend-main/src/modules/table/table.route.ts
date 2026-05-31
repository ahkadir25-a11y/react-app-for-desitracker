import express from 'express';
import { TableControllers } from './table.controller';
import auth from '../../middlewares/auth'; // Ensure this matches your auth middleware

const router = express.Router();

router.post(
  '/create',
  auth('super_admin', 'business_owner', 'staff', 'manager', 'waiter'), // adjust roles based on your system
  TableControllers.createTable
);

router.get(
  '/business/:businessId',
  auth('super_admin', 'business_owner', 'staff', 'manager', 'waiter', 'chef'),
  TableControllers.getBusinessTables
);

router.delete(
  '/:id',
  auth('super_admin', 'business_owner'),
  TableControllers.deleteTable
);

export const TableRoutes = router;
