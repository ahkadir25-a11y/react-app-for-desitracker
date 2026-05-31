import { Router } from "express";
import { OrderControllers } from "./order.controller";

const router = Router();

router.post("/create", OrderControllers.createOrder);
router.get("/", OrderControllers.listOrders);
router.get("/:id", OrderControllers.getOrderById);
router.put("/:id", OrderControllers.updateOrder);
router.post("/:id/add-items", OrderControllers.addItemsToOrder);
router.put("/:id/item/:itemId/kitchen-status", OrderControllers.updateOrderItemKitchenStatus);

// Payments
router.post("/:id/payment", OrderControllers.recordPayment);

// Void requests (waiter requests, manager / kitchen decides)
router.post("/:id/items/:itemId/void-request", OrderControllers.requestItemVoid);
router.post("/:id/voids/:voidId/decide", OrderControllers.decideItemVoid);

// Table transfer
router.post("/:id/transfer-table", OrderControllers.transferTable);

router.delete("/:id", OrderControllers.deleteOrder);

export const OrderRoutes = router;