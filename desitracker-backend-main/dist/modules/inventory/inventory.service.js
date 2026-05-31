"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.InventoryServices = void 0;
const AppError_1 = __importDefault(require("../../errors/AppError"));
const inventory_model_1 = require("./inventory.model");
const createIngredient = (payload) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield inventory_model_1.Ingredient.create(payload);
    return result;
});
const getIngredientsByBusiness = (businessId) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield inventory_model_1.Ingredient.find({ business: businessId });
    return result;
});
const adjustStock = (ingredientId, businessId, actionType, amount, notes, decodedUser) => __awaiter(void 0, void 0, void 0, function* () {
    const ingredient = yield inventory_model_1.Ingredient.findById(ingredientId);
    if (!ingredient) {
        throw new AppError_1.default(404, 'Ingredient not found');
    }
    let newQuantity = ingredient.currentQuantity;
    if (actionType === 'ADD') {
        newQuantity += amount;
    }
    else if (actionType === 'DEDUCT') {
        newQuantity -= amount;
    }
    const updatedIngredient = yield inventory_model_1.Ingredient.findByIdAndUpdate(ingredientId, { currentQuantity: newQuantity }, { new: true });
    yield inventory_model_1.StockHistory.create({
        ingredient: ingredientId,
        business: businessId,
        actionType,
        amount,
        user: decodedUser.id,
        notes
    });
    return updatedIngredient;
});
const getStockHistory = (businessId) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield inventory_model_1.StockHistory.find({ business: businessId })
        .populate('ingredient', 'name unit')
        .populate('user', 'name')
        .sort({ createdAt: -1 });
    return result;
});
exports.InventoryServices = {
    createIngredient,
    getIngredientsByBusiness,
    adjustStock,
    getStockHistory
};
