"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderRoutes = void 0;
const express_1 = require("express");
const order_controller_1 = require("./order.controller");
const router = (0, express_1.Router)();
router.post("/create", order_controller_1.OrderControllers.createOrder);
router.get("/", order_controller_1.OrderControllers.listOrders);
router.get("/:id", order_controller_1.OrderControllers.getOrderById);
router.put("/:id", order_controller_1.OrderControllers.updateOrder);
router.post("/:id/add-items", order_controller_1.OrderControllers.addItemsToOrder);
router.put("/:id/item/:itemId/kitchen-status", order_controller_1.OrderControllers.updateOrderItemKitchenStatus);
// Payments
router.post("/:id/payment", order_controller_1.OrderControllers.recordPayment);
// Void requests (waiter requests, manager / kitchen decides)
router.post("/:id/items/:itemId/void-request", order_controller_1.OrderControllers.requestItemVoid);
router.post("/:id/voids/:voidId/decide", order_controller_1.OrderControllers.decideItemVoid);
// Table transfer
router.post("/:id/transfer-table", order_controller_1.OrderControllers.transferTable);
router.delete("/:id", order_controller_1.OrderControllers.deleteOrder);
exports.OrderRoutes = router;
