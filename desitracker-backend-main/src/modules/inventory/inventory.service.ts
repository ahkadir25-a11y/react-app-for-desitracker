import { JwtPayload } from 'jsonwebtoken';
import AppError from '../../errors/AppError';
import { Ingredient, StockHistory } from './inventory.model';
import { TIngredient } from './inventory.interface';
import { NotificationServices } from '../notification/notification.service';

const createIngredient = async (payload: TIngredient) => {
  const result = await Ingredient.create(payload);
  return result;
};

const getIngredientsByBusiness = async (businessId: string) => {
  const result = await Ingredient.find({ business: businessId });
  return result;
};

const adjustStock = async (
  ingredientId: string,
  businessId: string,
  actionType: 'ADD' | 'DEDUCT',
  amount: number,
  notes: string,
  decodedUser: JwtPayload
) => {
  const ingredient = await Ingredient.findById(ingredientId);
  if (!ingredient) {
    throw new AppError(404, 'Ingredient not found');
  }

  let newQuantity = ingredient.currentQuantity;
  if (actionType === 'ADD') {
    newQuantity += amount;
  } else if (actionType === 'DEDUCT') {
    if (amount > newQuantity) {
      throw new AppError(
        400, 
        `You only have ${newQuantity} ${ingredient.unit} in stock. You cannot deduct ${amount} ${ingredient.unit}.`
      );
    }
    newQuantity -= amount;
  }

  const updatedIngredient = await Ingredient.findByIdAndUpdate(
    ingredientId,
    { currentQuantity: newQuantity },
    { new: true }
  );

  const wasLowStock = ingredient.currentQuantity <= ingredient.minThreshold;
  const isLowStockNow = newQuantity <= ingredient.minThreshold;

  if (!wasLowStock && isLowStockNow) {
    await NotificationServices.createNotification({
      business: businessId as any,
      title: 'Low Stock Alert',
      message: `${ingredient.name} dropped to ${newQuantity.toFixed(2)} ${ingredient.unit} (Min: ${ingredient.minThreshold}).`,
      type: 'LOW_STOCK'
    });
  }

  await StockHistory.create({
    ingredient: ingredientId,
    business: businessId,
    actionType,
    amount,
    user: decodedUser.id,
    notes
  });

  return updatedIngredient;
};

const getStockHistory = async (businessId: string) => {
  const result = await StockHistory.find({ business: businessId })
    .populate('ingredient', 'name unit')
    .populate('user', 'name')
    .sort({ createdAt: -1 });
  return result;
};

const updateIngredient = async (ingredientId: string, payload: Partial<TIngredient>) => {
  const result = await Ingredient.findByIdAndUpdate(ingredientId, payload, { new: true });
  if (!result) {
    throw new AppError(404, 'Ingredient not found');
  }
  return result;
};

const deleteIngredient = async (ingredientId: string) => {
  const result = await Ingredient.findByIdAndDelete(ingredientId);
  if (!result) {
    throw new AppError(404, 'Ingredient not found');
  }
  // Optional: delete associated StockHistory if needed
  await StockHistory.deleteMany({ ingredient: ingredientId });
  return result;
};

export const InventoryServices = {
  createIngredient,
  getIngredientsByBusiness,
  adjustStock,
  getStockHistory,
  updateIngredient,
  deleteIngredient
};
