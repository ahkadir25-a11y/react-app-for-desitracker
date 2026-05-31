import { Order } from "./order.model";
import { Table } from "../table/table.model";
import { getSocketIO } from "../../utils/socket";
import AppError from "../../errors/AppError";
import { sendExpoPush } from "../../utils/lib/push";

export const createOrder = async (payload: any) => {
  // If this is a dine-in order and tableNo is provided, link to the table.
  // Auto-create the table record if it doesn't exist yet — staff often type a
  // table number without first configuring it in the floor view.
  let tableDoc = null;
  if ((payload.orderType || 'dine-in') === 'dine-in' && payload.tableNo) {
    tableDoc = await Table.findOne({ business_id: payload.business_id, tableNo: payload.tableNo });
    if (!tableDoc) {
      tableDoc = await Table.create({
        business_id: payload.business_id,
        tableNo: payload.tableNo,
        capacity: payload.guestCount && payload.guestCount > 0 ? payload.guestCount : 4,
        status: 'AVAILABLE',
      });
      const io = getSocketIO();
      io.to(`business_${payload.business_id}`).emit('table_added', tableDoc);
    }
    if (tableDoc.status !== 'AVAILABLE') {
      throw new AppError(400, `Table ${payload.tableNo} is already occupied`);
    }
  }

  // Set default initial statuses
  payload.status = "pending";
  payload.paymentStatus = "UNPAID";

  // Flatten totals from nested payload (frontend sends { totals: { totalQty, subtotal, grandTotal } })
  if (payload.totals) {
    if (payload.totals.totalQty != null) payload.totalQty = payload.totals.totalQty;
    if (payload.totals.subtotal != null && payload.subtotal == null) payload.subtotal = payload.totals.subtotal;
  }

  if (payload.items && Array.isArray(payload.items)) {
    payload.items.forEach((item: any) => {
      item.kitchenStatus = "SENT_TO_KITCHEN";
      item.sentToKitchenAt = new Date();
      item.round = 1;
    });
    // Fallback: compute totalQty from items if not provided
    if (payload.totalQty == null) {
      payload.totalQty = payload.items.reduce((s: number, it: any) => s + (Number(it.quantity) || 0), 0);
    }
  }

  const doc = new Order(payload);
  await doc.save();

  // If table was found, mark it occupied
  if (tableDoc) {
    tableDoc.status = "OCCUPIED";
    tableDoc.activeOrderId = doc._id;
    await tableDoc.save();

    const io = getSocketIO();
    io.to(`business_${payload.business_id}`).emit('table_updated', tableDoc);
  }

  // Broadcast new order to KDS
  const io = getSocketIO();
  io.to(`business_${payload.business_id}`).emit('new_order', doc);

  // Push notification to the business owner.
  try {
    const { Business } = await import('../business/business.model');
    const { User } = await import('../user/user/user.model');
    const business = await Business.findById(payload.business_id).select('owner name').lean();
    if (business?.owner) {
      const owner = await User.findById(business.owner).select('expoPushToken').lean();
      const token = (owner as any)?.expoPushToken;
      if (token) {
        const tableLabel = payload.tableNo ? ` — Table ${payload.tableNo}` : '';
        await sendExpoPush({
          to: token,
          title: '🛎️ New Order',
          body: `New order received${tableLabel}`,
          sound: 'default',
          data: { type: 'NEW_ORDER', businessId: String(payload.business_id) },
        });
      }
    }
  } catch (e: any) {
    console.error('[push] order notify failed:', e?.message);
  }

  return doc;
};

export const addItemsToOrder = async (id: string, business_id: string, newItems: any[]) => {
  const order = await Order.findOne({ _id: id, business_id });
  if (!order) {
    throw new AppError(404, "Order not found");
  }

  if (order.status !== 'pending' || order.paymentStatus === 'PAID') {
    throw new AppError(400, "Cannot add items to a completed or paid order");
  }

  // Determine the next round number
  const currentMaxRound = order.items.reduce((max: number, item: any) => Math.max(max, item.round || 1), 0);
  const nextRound = currentMaxRound + 1;

  // Append new items
  const itemsToAdd = newItems.map(item => ({
    ...item,
    kitchenStatus: "SENT_TO_KITCHEN",
    sentToKitchenAt: new Date(),
    round: nextRound,
  }));

  order.items.push(...itemsToAdd);
  
  // Recalculate totals
  order.totalQty += itemsToAdd.reduce((sum, item) => sum + (item.quantity || 1), 0);
  order.subtotal += itemsToAdd.reduce((sum, item) => sum + (item.price * (item.quantity || 1)), 0);
  
  if (order.membershipDiscount?.applied) {
     order.membershipDiscount.payable = order.subtotal - (order.membershipDiscount.discountAmount || 0);
  } else if (order.membershipDiscount) {
     order.membershipDiscount.payable = order.subtotal;
  }

  await order.save();

  // Broadcast to KDS that new items were added
  const io = getSocketIO();
  io.to(`business_${business_id}`).emit('order_items_added', { orderId: order._id, newItems: itemsToAdd, round: nextRound });

  return order;
};

export const updateOrderItemKitchenStatus = async (orderId: string, itemId: string, business_id: string, status: string) => {
  const order = await Order.findOne({ _id: orderId, business_id });
  if (!order) {
    throw new AppError(404, "Order not found");
  }

  const item = order.items.find((i: any) => i._id.toString() === itemId);
  if (!item) {
    throw new AppError(404, "Item not found in order");
  }

  item.kitchenStatus = status as any;
  await order.save();

  const io = getSocketIO();
  io.to(`business_${business_id}`).emit('order_item_status_updated', { orderId, itemId, status });

  return order;
};

export const listOrders = async ({
  business_id,
  user_id,
  status,
}: {
  business_id: string;
  user_id?: string;
  status?: string;
}) => {
  const q: any = { business_id };
  if (user_id) q.user_id = user_id;
  if (status) q.status = status;

  return Order.find(q).sort({ createdAt: -1 });
};

export const getOrderById = async (id: string, business_id: string) => {
  return Order.findOne({ _id: id, business_id });
};

export const updateOrder = async (id: string, business_id: string, updates: any) => {
  const order = await Order.findOne({ _id: id, business_id });
  if (!order) throw new AppError(404, "Order not found");

  const oldPaymentStatus = order.paymentStatus;
  
  Object.assign(order, updates);
  await order.save();

  // If payment status changed to PAID, free up the table
  if (oldPaymentStatus !== 'PAID' && order.paymentStatus === 'PAID') {
    if (order.orderType === 'dine-in' && order.tableNo) {
      const table = await Table.findOne({ business_id, tableNo: order.tableNo });
      if (table && table.activeOrderId?.toString() === order._id.toString()) {
        table.status = 'AVAILABLE';
        table.activeOrderId = null;
        await table.save();
        
        const io = getSocketIO();
        io.to(`business_${business_id}`).emit('table_updated', table);
      }
    }
  }

  const io = getSocketIO();
  io.to(`business_${business_id}`).emit('order_updated', order);

  return order;
};

// Compute what the customer owes right now (subtotal minus discount).
const computeGrandTotal = (order: any): number => {
  const sub = Number(order.subtotal) || 0;
  const disc = Number(order.membershipDiscount?.discountAmount) || 0;
  return Math.max(0, sub - disc);
};

export const recordPayment = async (
  orderId: string,
  business_id: string,
  payload: {
    method: string;
    amount: number;
    tenderedAmount?: number;
    change?: number;
    reference?: string;
    paidBy?: string;
    paidByName?: string;
    note?: string;
  }
) => {
  const order = await Order.findOne({ _id: orderId, business_id });
  if (!order) throw new AppError(404, "Order not found");
  if (order.paymentStatus === "PAID") {
    throw new AppError(400, "Order is already fully paid");
  }

  const amount = Number(payload.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError(400, "Payment amount must be greater than 0");
  }

  const grandTotal = computeGrandTotal(order);
  const alreadyPaid = Number(order.amountPaid) || 0;
  const remaining = Math.max(0, grandTotal - alreadyPaid);

  // Don't over-collect — clamp to remaining (any overpay becomes change for cash)
  const applied = Math.min(amount, remaining);
  const change =
    payload.method === "CASH" && payload.tenderedAmount
      ? Math.max(0, Number(payload.tenderedAmount) - applied)
      : Number(payload.change) || 0;

  order.payments.push({
    method: payload.method,
    amount: applied,
    tenderedAmount: payload.tenderedAmount,
    change,
    reference: payload.reference || "",
    paidBy: payload.paidBy,
    paidByName: payload.paidByName || "",
    paidAt: new Date(),
    note: payload.note || "",
  } as any);

  order.amountPaid = alreadyPaid + applied;
  order.grandTotal = grandTotal;

  if (order.amountPaid >= grandTotal) {
    order.paymentStatus = "PAID";
    order.paidInFullAt = new Date();
  } else if (order.amountPaid > 0) {
    order.paymentStatus = "PARTIAL";
  }

  await order.save();

  // When fully paid, free the table.
  if (order.paymentStatus === "PAID" && order.orderType === "dine-in" && order.tableNo) {
    const table = await Table.findOne({ business_id, tableNo: order.tableNo });
    if (table && table.activeOrderId?.toString() === order._id.toString()) {
      table.status = "AVAILABLE";
      table.activeOrderId = null;
      await table.save();
      const io = getSocketIO();
      io.to(`business_${business_id}`).emit("table_updated", table);
    }
  }

  const io = getSocketIO();
  io.to(`business_${business_id}`).emit("order_updated", order);
  io.to(`business_${business_id}`).emit("order_payment_recorded", {
    orderId: order._id,
    paymentStatus: order.paymentStatus,
    amountPaid: order.amountPaid,
    grandTotal,
  });

  return order;
};

export const requestItemVoid = async (
  orderId: string,
  itemId: string,
  business_id: string,
  payload: { reason: string; requestedBy?: string; requestedByName?: string }
) => {
  if (!payload?.reason?.trim()) {
    throw new AppError(400, "Reason is required");
  }
  const order = await Order.findOne({ _id: orderId, business_id });
  if (!order) throw new AppError(404, "Order not found");

  const item = order.items.find((i: any) => i._id.toString() === itemId);
  if (!item) throw new AppError(404, "Item not found in order");

  // Block duplicate pending requests for the same item.
  const existing = order.voidRequests.find(
    (v: any) => v.itemId?.toString() === itemId && v.status === "PENDING"
  );
  if (existing) {
    throw new AppError(400, "A cancel request is already pending for this item");
  }

  order.voidRequests.push({
    itemId: item._id,
    itemName: item.name,
    quantity: item.quantity,
    reason: payload.reason.trim(),
    requestedBy: payload.requestedBy,
    requestedByName: payload.requestedByName || "",
    requestedAt: new Date(),
    status: "PENDING",
  } as any);

  await order.save();

  const io = getSocketIO();
  io.to(`business_${business_id}`).emit("order_void_requested", {
    orderId: order._id,
    itemId,
    itemName: item.name,
    reason: payload.reason.trim(),
  });
  io.to(`business_${business_id}`).emit("order_updated", order);

  return order;
};

export const decideItemVoid = async (
  orderId: string,
  voidId: string,
  business_id: string,
  payload: {
    decision: "APPROVED" | "REJECTED";
    decidedBy?: string;
    decidedByName?: string;
    decisionNote?: string;
  }
) => {
  if (payload?.decision !== "APPROVED" && payload?.decision !== "REJECTED") {
    throw new AppError(400, "decision must be APPROVED or REJECTED");
  }
  const order = await Order.findOne({ _id: orderId, business_id });
  if (!order) throw new AppError(404, "Order not found");

  const vr = order.voidRequests.find((v: any) => v._id.toString() === voidId);
  if (!vr) throw new AppError(404, "Void request not found");
  if (vr.status !== "PENDING") {
    throw new AppError(400, "Void request has already been decided");
  }

  vr.status = payload.decision;
  vr.decidedBy = payload.decidedBy as any;
  vr.decidedByName = payload.decidedByName || "";
  vr.decidedAt = new Date();
  vr.decisionNote = payload.decisionNote || "";

  // On approval — flag item, reduce totals.
  if (payload.decision === "APPROVED") {
    const item = order.items.find((i: any) => i._id.toString() === vr.itemId?.toString());
    if (item) {
      const removeQty = Number(vr.quantity) || Number(item.quantity) || 0;
      const removePrice = Number(item.price) * removeQty;
      item.kitchenStatus = "VOIDED";
      // Don't physically remove — keep audit. Subtract from rollups.
      order.totalQty = Math.max(0, (Number(order.totalQty) || 0) - removeQty);
      order.subtotal = Math.max(0, (Number(order.subtotal) || 0) - removePrice);
      if (order.membershipDiscount?.applied) {
        order.membershipDiscount.payable = Math.max(
          0,
          order.subtotal - (Number(order.membershipDiscount.discountAmount) || 0)
        );
      } else if (order.membershipDiscount) {
        order.membershipDiscount.payable = order.subtotal;
      }
    }
  }

  await order.save();

  const io = getSocketIO();
  io.to(`business_${business_id}`).emit("order_void_decided", {
    orderId: order._id,
    voidId,
    decision: payload.decision,
  });
  io.to(`business_${business_id}`).emit("order_updated", order);

  return order;
};

export const transferTable = async (
  orderId: string,
  business_id: string,
  payload: { toTable: string; transferredBy?: string; transferredByName?: string; reason?: string }
) => {
  const toTable = (payload?.toTable || "").trim();
  if (!toTable) throw new AppError(400, "toTable is required");

  const order = await Order.findOne({ _id: orderId, business_id });
  if (!order) throw new AppError(404, "Order not found");
  if (order.paymentStatus === "PAID") {
    throw new AppError(400, "Cannot transfer a paid order");
  }

  const fromTable = order.tableNo || "";
  if (fromTable === toTable) {
    throw new AppError(400, "Already on that table");
  }

  // Destination table must be free (or auto-create).
  let destTable = await Table.findOne({ business_id, tableNo: toTable });
  if (destTable && destTable.status !== "AVAILABLE") {
    throw new AppError(400, `Table ${toTable} is already occupied`);
  }
  if (!destTable) {
    destTable = await Table.create({
      business_id,
      tableNo: toTable,
      capacity: order.guestCount && order.guestCount > 0 ? order.guestCount : 4,
      status: "AVAILABLE",
    });
    const io = getSocketIO();
    io.to(`business_${business_id}`).emit("table_added", destTable);
  }

  // Free old table.
  if (fromTable) {
    const oldTable = await Table.findOne({ business_id, tableNo: fromTable });
    if (oldTable && oldTable.activeOrderId?.toString() === order._id.toString()) {
      oldTable.status = "AVAILABLE";
      oldTable.activeOrderId = null;
      await oldTable.save();
      const io = getSocketIO();
      io.to(`business_${business_id}`).emit("table_updated", oldTable);
    }
  }

  // Occupy new table.
  destTable.status = "OCCUPIED";
  destTable.activeOrderId = order._id as any;
  await destTable.save();

  order.tableTransfers.push({
    fromTable,
    toTable,
    transferredBy: payload.transferredBy,
    transferredByName: payload.transferredByName || "",
    reason: payload.reason || "",
    transferredAt: new Date(),
  } as any);
  order.tableNo = toTable;
  await order.save();

  const io = getSocketIO();
  io.to(`business_${business_id}`).emit("table_updated", destTable);
  io.to(`business_${business_id}`).emit("order_updated", order);
  io.to(`business_${business_id}`).emit("order_table_transferred", {
    orderId: order._id,
    fromTable,
    toTable,
  });

  return order;
};

export const deleteOrder = async (id: string, business_id: string) => {
  const order = await Order.findOne({ _id: id, business_id });
  if (order && order.orderType === 'dine-in' && order.tableNo) {
    const table = await Table.findOne({ business_id, tableNo: order.tableNo });
    if (table && table.activeOrderId?.toString() === order._id.toString()) {
      table.status = 'AVAILABLE';
      table.activeOrderId = null;
      await table.save();
      const io = getSocketIO();
      io.to(`business_${business_id}`).emit('table_updated', table);
    }
  }

  await Order.findOneAndDelete({ _id: id, business_id });
  return { message: "Order deleted successfully" };
};