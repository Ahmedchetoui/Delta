const mongoose = require('mongoose');
const Product = require('../models/Product');

function normalizeSize(size) {
  return String(size ?? '').trim();
}

function normalizeColor(color) {
  return String(color ?? '').trim().toLowerCase();
}

function sizesMatch(a, b) {
  return normalizeSize(a) === normalizeSize(b);
}

function colorsMatch(variantColor, itemColor) {
  if (!variantColor || !itemColor) return false;
  const vc = normalizeColor(variantColor);
  const ic = normalizeColor(itemColor);
  if (vc === ic) return true;
  if (ic.includes(',')) {
    const parts = ic.split(',').map((p) => p.trim());
    return parts.includes(vc);
  }
  return false;
}

function hasColorOnVariant(variant) {
  return Boolean(normalizeColor(variant?.color));
}

function variantInStock(variant) {
  return (variant?.stock ?? 0) > 0;
}

function getVariantsForSize(product, size, color) {
  if (!size || !product.variants?.length) return [];

  if (color) {
    const matching = product.variants.filter(
      (v) => sizesMatch(v.size, size) && colorsMatch(v.color, color)
    );
    if (matching.length > 0) return matching;
  }

  return product.variants.filter((v) => sizesMatch(v.size, size));
}

function sizeHasColorVariants(product, size) {
  return (product.variants || []).some(
    (v) => sizesMatch(v.size, size) && hasColorOnVariant(v)
  );
}

function getAvailableStock(product, size, color) {
  if (!product?.variants?.length) {
    return product.totalStock || 0;
  }

  if (!size) {
    return product.totalStock || 0;
  }

  if (color) {
    const matching = product.variants.filter(
      (v) => sizesMatch(v.size, size) && colorsMatch(v.color, color)
    );
    if (matching.length > 0) {
      return matching.reduce((sum, v) => sum + (v.stock || 0), 0);
    }

    if (sizeHasColorVariants(product, size)) {
      return 0;
    }

    const sizeOnlyVariants = product.variants.filter(
      (v) => sizesMatch(v.size, size) && !hasColorOnVariant(v)
    );
    if (sizeOnlyVariants.length > 0) {
      return sizeOnlyVariants.reduce((sum, v) => sum + (v.stock || 0), 0);
    }

    return 0;
  }

  return product.variants
    .filter((v) => sizesMatch(v.size, size))
    .reduce((sum, v) => sum + (v.stock || 0), 0);
}

function findVariant(product, size, color) {
  if (!size || !product.variants?.length) return null;

  if (color) {
    const exact = product.variants.find(
      (v) => sizesMatch(v.size, size) && colorsMatch(v.color, color)
    );
    if (exact) return exact;

    const matching = product.variants.filter(
      (v) => sizesMatch(v.size, size) && colorsMatch(v.color, color)
    );
    if (matching.length > 0) return matching[0];

    if (sizeHasColorVariants(product, size)) {
      return null;
    }
  }

  const forSize = product.variants.filter((v) => sizesMatch(v.size, size));
  if (forSize.length === 0) return null;
  if (forSize.length === 1) return forSize[0];

  if (!color) {
    return forSize.find((v) => variantInStock(v)) || forSize[0];
  }

  return null;
}

function syncTotalStock(product) {
  if (product.variants?.length > 0) {
    product.totalStock = product.variants.reduce((total, variant) => total + (variant.stock || 0), 0);
  }
}

function applyStockDeduction(product, item) {
  if (item.size && item.color && product.variants?.length) {
    const matchingVariants = product.variants.filter(
      (v) => sizesMatch(v.size, item.size) && colorsMatch(v.color, item.color)
    );
    if (matchingVariants.length > 0) {
      let remainingToDeduct = item.quantity;
      for (const variant of matchingVariants) {
        if (remainingToDeduct <= 0) break;
        const deduct = Math.min(variant.stock || 0, remainingToDeduct);
        variant.stock -= deduct;
        remainingToDeduct -= deduct;
      }
      product.markModified('variants');
      syncTotalStock(product);
      return;
    }
  }

  const variant = findVariant(product, item.size, item.color);
  if (variant) {
    const available = variant.stock || 0;
    variant.stock = Math.max(0, available - item.quantity);
    product.markModified('variants');
    syncTotalStock(product);
    return;
  }

  if ((product.totalStock || 0) < item.quantity) {
    throw new Error(`Stock insuffisant pour ${product.name}`);
  }
  product.totalStock = Math.max(0, product.totalStock - item.quantity);
}

function applyStockRestore(product, item) {
  const variant = findVariant(product, item.size, item.color);
  if (variant) {
    variant.stock += item.quantity;
    product.markModified('variants');
    syncTotalStock(product);
    return;
  }
  product.totalStock += item.quantity;
}

async function deductOrderStock(order) {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    for (const item of order.items) {
      if (!item.product) continue;
      const product = await Product.findById(item.product).session(session);
      if (!product) {
        throw new Error('Produit introuvable lors de la déduction de stock');
      }

      const available = getAvailableStock(product, item.size, item.color);
      if (available < item.quantity) {
        throw new Error(`Stock insuffisant pour ${product.name}`);
      }

      applyStockDeduction(product, item);
      await product.save({ session });
    }

    await session.commitTransaction();
  } catch (error) {
    await session.abortTransaction();
    const msg = error?.message || '';
    if (error?.code === 20 || msg.includes('Transaction numbers are only allowed') || msg.includes('replica set')) {
      for (const item of order.items) {
        if (!item.product) continue;
        const product = await Product.findById(item.product);
        if (!product) {
          throw new Error('Produit introuvable lors de la déduction de stock');
        }
        const available = getAvailableStock(product, item.size, item.color);
        if (available < item.quantity) {
          throw new Error(`Stock insuffisant pour ${product.name}`);
        }
        applyStockDeduction(product, item);
        await product.save();
      }
      return;
    }
    throw error;
  } finally {
    session.endSession();
  }
}

async function restoreOrderStock(order) {
  let session = null;
  try {
    session = await mongoose.startSession();
    session.startTransaction();

    for (const item of order.items) {
      if (!item.product) continue;
      const product = await Product.findById(item.product).session(session);
      if (!product) continue;

      applyStockRestore(product, item);
      await product.save({ session });
    }

    await session.commitTransaction();
  } catch (error) {
    if (session) {
      try { await session.abortTransaction(); } catch (_) {}
    }
    const msg = error?.message || '';
    if (error?.code === 20 || msg.includes('Transaction numbers are only allowed') || msg.includes('replica set')) {
      for (const item of order.items) {
        if (!item.product) continue;
        const product = await Product.findById(item.product);
        if (!product) continue;

        applyStockRestore(product, item);
        await product.save();
      }
      return;
    }
    throw error;
  } finally {
    if (session) {
      session.endSession();
    }
  }
}

module.exports = {
  normalizeSize,
  normalizeColor,
  sizesMatch,
  colorsMatch,
  getVariantsForSize,
  getAvailableStock,
  findVariant,
  syncTotalStock,
  applyStockDeduction,
  applyStockRestore,
  deductOrderStock,
  restoreOrderStock,
};
