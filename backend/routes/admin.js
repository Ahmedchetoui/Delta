const express = require('express');
const { body, validationResult, query } = require('express-validator');
const User = require('../models/User');
const Product = require('../models/Product');
const { deductOrderStock, restoreOrderStock } = require('../utils/stockUtils');
const Category = require('../models/Category');
const Order = require('../models/Order');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const { escapeRegex } = require('../utils/escapeRegex');
const { syncOrderWithTunigo } = require('../services/orderService');
const {
  attachTunigoTrackingToOrder,
  syncActiveTunigoOrders,
  normalizeGovernorate,
} = require('../services/tunigoService');
const { normalizeGuestPhone } = require('../utils/phoneUtils');
const { getImageUrl } = require('../middleware/upload');
const { publishCatalogUpdate } = require('../services/catalogRealtime');

const router = express.Router();

const REVENUE_ORDER_STATUSES = ['confirmed', 'processing', 'shipped', 'delivered'];
const ANALYTICS_PERIODS = new Set(['7d', '30d', '90d', '1y']);

const getPeriodStartDate = (period, endDate = new Date()) => {
  const startDate = new Date(endDate);

  switch (period) {
    case '7d':
      startDate.setDate(startDate.getDate() - 7);
      break;
    case '90d':
      startDate.setDate(startDate.getDate() - 90);
      break;
    case '1y':
      startDate.setFullYear(startDate.getFullYear() - 1);
      break;
    case '30d':
    default:
      startDate.setDate(startDate.getDate() - 30);
      break;
  }

  startDate.setHours(0, 0, 0, 0);
  return startDate;
};

const formatTimelineKey = (date, groupBy) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return groupBy === 'month' ? `${year}-${month}` : `${year}-${month}-${day}`;
};

const formatTimelineLabel = (date, groupBy) => {
  if (groupBy === 'month') {
    return new Intl.DateTimeFormat('fr-TN', { month: 'short', year: 'numeric' }).format(date);
  }

  return new Intl.DateTimeFormat('fr-TN', { day: '2-digit', month: 'short' }).format(date);
};

const buildSalesTimeline = (salesData, startDate, endDate, groupBy) => {
  const valuesByPeriod = new Map(salesData.map((entry) => [entry._id, entry]));

  if (!['day', 'month'].includes(groupBy)) {
    return salesData.map((entry) => ({
      _id: entry._id,
      label: entry._id,
      revenue: entry.totalRevenue,
      orders: entry.totalOrders,
      averageOrderValue: entry.averageOrderValue,
      totalItems: entry.totalItems,
    }));
  }

  const series = [];
  const cursor = new Date(startDate);
  if (groupBy === 'month') cursor.setDate(1);

  while (cursor <= endDate) {
    const key = formatTimelineKey(cursor, groupBy);
    const values = valuesByPeriod.get(key);
    const orders = values?.totalOrders || 0;

    series.push({
      _id: key,
      label: formatTimelineLabel(cursor, groupBy),
      revenue: values?.totalRevenue || 0,
      orders,
      averageOrderValue: values?.averageOrderValue || 0,
      totalItems: values?.totalItems || 0,
    });

    if (groupBy === 'month') {
      cursor.setMonth(cursor.getMonth() + 1);
    } else {
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  return series;
};

// Toutes les routes admin nécessitent une authentification admin
router.use(authenticateToken, requireAdmin);

router.use((req, res, next) => {
  const affectsStock = /^\/(orders|tunigo\/orders)(?:\/|$)/.test(req.path);
  if (!affectsStock || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next();
  }

  res.once('finish', () => {
    if (res.statusCode < 400) publishCatalogUpdate('stock');
  });
  return next();
});

// @route   GET /api/admin/dashboard
// @desc    Obtenir les statistiques du tableau de bord
// @access  Private (Admin)
router.get('/dashboard', async (req, res) => {
  try {
    const requestedPeriod = req.query.period || '30d';
    const period = ANALYTICS_PERIODS.has(requestedPeriod) ? requestedPeriod : '30d';
    const endDate = new Date();
    const startDate = getPeriodStartDate(period, endDate);

    // Statistiques générales
    const [
      totalUsers,
      totalProducts,
      totalCategories,
      totalOrders,
      activeUsers,
      activeProducts,
      activeCategories,
      pendingOrders
    ] = await Promise.all([
      User.countDocuments(),
      Product.countDocuments(),
      Category.countDocuments(),
      Order.countDocuments(),
      User.countDocuments({ isActive: true }),
      Product.countDocuments({ isActive: true }),
      Category.countDocuments({ isActive: true }),
      Order.countDocuments({ orderStatus: 'pending' })
    ]);

    // Statistiques de revenus
    const revenueStats = await Order.aggregate([
      {
        $match: {
          createdAt: { $gte: startDate },
          orderStatus: { $in: REVENUE_ORDER_STATUSES }
        }
      },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$total' },
          averageOrderValue: { $avg: '$total' },
          totalOrders: { $sum: 1 }
        }
      }
    ]);

    // Statistiques des commandes par statut
    const orderStats = await Order.aggregate([
      {
        $match: {
          createdAt: { $gte: startDate }
        }
      },
      {
        $group: {
          _id: '$orderStatus',
          count: { $sum: 1 }
        }
      }
    ]);

    const groupBy = period === '1y' ? 'month' : 'day';
    const timelineFormat = groupBy === 'month' ? '%Y-%m' : '%Y-%m-%d';
    const revenueTimeline = await Order.aggregate([
      {
        $match: {
          createdAt: { $gte: startDate, $lte: endDate },
          orderStatus: { $in: REVENUE_ORDER_STATUSES }
        }
      },
      {
        $group: {
          _id: { $dateToString: { format: timelineFormat, date: '$createdAt', timezone: 'Africa/Tunis' } },
          orders: { $sum: 1 },
          revenue: { $sum: '$total' }
        }
      },
      {
        $sort: { _id: 1 }
      }
    ]);

    const monthlyStats = buildSalesTimeline(
      revenueTimeline.map((entry) => ({
        ...entry,
        totalOrders: entry.orders,
        totalRevenue: entry.revenue,
      })),
      startDate,
      endDate,
      groupBy,
    );

    // Produits les plus vendus
    const topProducts = await Order.aggregate([
      {
        $match: {
          createdAt: { $gte: startDate },
          orderStatus: { $in: REVENUE_ORDER_STATUSES }
        }
      },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.product',
          fallbackName: { $first: '$items.name' },
          fallbackImage: { $first: '$items.image' },
          totalSold: { $sum: '$items.quantity' },
          totalRevenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } }
        }
      },
      {
        $lookup: {
          from: 'products',
          localField: '_id',
          foreignField: '_id',
          as: 'product'
        }
      },
      {
        $unwind: {
          path: '$product',
          preserveNullAndEmptyArrays: true
        }
      },
      {
        $project: {
          productName: { $ifNull: ['$product.name', '$fallbackName'] },
          productImage: {
            $ifNull: [
              { $arrayElemAt: ['$product.images', 0] },
              '$fallbackImage'
            ]
          },
          totalSold: 1,
          totalRevenue: 1
        }
      },
      { $sort: { totalSold: -1 } },
      { $limit: 10 }
    ]);

    // Catégories les plus populaires
    const topCategories = await Product.aggregate([
      {
        $match: { isActive: true }
      },
      {
        $group: {
          _id: '$category',
          productCount: { $sum: 1 },
          totalViews: { $sum: '$viewCount' },
          totalSold: { $sum: '$soldCount' }
        }
      },
      {
        $lookup: {
          from: 'categories',
          localField: '_id',
          foreignField: '_id',
          as: 'category'
        }
      },
      { $unwind: '$category' },
      {
        $project: {
          categoryName: '$category.name',
          productCount: 1,
          totalViews: 1,
          totalSold: 1
        }
      },
      { $sort: { productCount: -1 } },
      { $limit: 10 }
    ]);

    // Utilisateurs les plus actifs (comptes enregistrés et invités)
    const topUsers = await Order.aggregate([
      {
        $match: {
          createdAt: { $gte: startDate }
        }
      },
      {
        $addFields: {
          customerKey: {
            $cond: [
              { $ifNull: ['$user', false] },
              { $concat: ['user:', { $toString: '$user' }] },
              {
                $concat: [
                  'guest:',
                  {
                    $ifNull: [
                      '$guestEmail',
                      { $ifNull: ['$shippingAddress.phone', { $toString: '$_id' }] },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
      {
        $group: {
          _id: '$customerKey',
          userId: { $first: '$user' },
          firstName: { $first: '$shippingAddress.firstName' },
          lastName: { $first: '$shippingAddress.lastName' },
          phone: { $first: '$shippingAddress.phone' },
          guestEmail: { $first: '$guestEmail' },
          shippingEmail: { $first: '$shippingAddress.email' },
          totalOrders: { $sum: 1 },
          totalSpent: { $sum: '$total' }
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'userDoc'
        }
      },
      {
        $project: {
          userName: {
            $cond: [
              { $gt: [{ $size: '$userDoc' }, 0] },
              {
                $concat: [
                  { $arrayElemAt: ['$userDoc.firstName', 0] },
                  ' ',
                  { $arrayElemAt: ['$userDoc.lastName', 0] }
                ]
              },
              { $concat: [{ $ifNull: ['$firstName', 'Client'] }, ' ', { $ifNull: ['$lastName', ''] }] }
            ]
          },
          firstName: {
            $cond: [
              { $gt: [{ $size: '$userDoc' }, 0] },
              { $arrayElemAt: ['$userDoc.firstName', 0] },
              { $ifNull: ['$firstName', 'Client'] }
            ]
          },
          lastName: {
            $cond: [
              { $gt: [{ $size: '$userDoc' }, 0] },
              { $arrayElemAt: ['$userDoc.lastName', 0] },
              { $ifNull: ['$lastName', ''] }
            ]
          },
          userEmail: {
            $cond: [
              { $gt: [{ $size: '$userDoc' }, 0] },
              { $arrayElemAt: ['$userDoc.email', 0] },
              { $ifNull: ['$shippingEmail', { $ifNull: ['$guestEmail', '$phone'] }] }
            ]
          },
          totalOrders: 1,
          totalSpent: 1
        }
      },
      { $sort: { totalSpent: -1 } },
      { $limit: 10 }
    ]);

    const revenue = revenueStats[0] || {
      totalRevenue: 0,
      averageOrderValue: 0,
      totalOrders: 0
    };

    res.json({
      period,
      startDate,
      endDate,
      summary: {
        totalUsers,
        totalProducts,
        totalCategories,
        totalOrders,
        activeUsers,
        activeProducts,
        activeCategories,
        pendingOrders
      },
      revenue,
      orderStats: {
        byStatus: orderStats,
        total: orderStats.reduce((total, stat) => total + stat.count, 0),
      },
      monthlyStats,
      topProducts: topProducts.map((product) => ({
        ...product,
        name: product.productName,
        productImage: getImageUrl(product.productImage),
      })),
      topCategories,
      topUsers: topUsers.map((user) => ({
        ...user,
        firstName: user.firstName || user.userName?.split(' ')[0] || 'Client',
        lastName: user.lastName || user.userName?.split(' ').slice(1).join(' ') || '',
        email: user.userEmail || '',
        orderCount: user.totalOrders,
      })),
    });

  } catch (error) {
    console.error('Erreur lors de la récupération des statistiques du tableau de bord:', error);
    res.status(500).json({
      message: 'Erreur lors de la récupération des statistiques du tableau de bord'
    });
  }
});

// @route   GET /api/admin/analytics/sales
// @desc    Obtenir les statistiques de ventes détaillées
// @access  Private (Admin)
router.get('/analytics/sales', [
  query('period').optional().isIn(['7d', '30d', '90d', '1y']).withMessage('Période invalide'),
  query('startDate').optional().isISO8601().withMessage('Date de début invalide'),
  query('endDate').optional().isISO8601().withMessage('Date de fin invalide'),
  query('groupBy').optional().isIn(['day', 'week', 'month', 'year']).withMessage('Groupement invalide')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        message: 'Paramètres invalides',
        errors: errors.array()
      });
    }

    const period = ANALYTICS_PERIODS.has(req.query.period) ? req.query.period : '30d';
    const endDate = req.query.endDate ? new Date(req.query.endDate) : new Date();
    const startDate = req.query.startDate ? new Date(req.query.startDate) : getPeriodStartDate(period, endDate);
    const groupBy = req.query.groupBy || (period === '1y' ? 'month' : 'day');

    // Construire le groupement selon le paramètre
    let groupFormat;
    switch (groupBy) {
      case 'day':
        groupFormat = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Africa/Tunis' } };
        break;
      case 'week':
        groupFormat = {
          year: { $year: '$createdAt' },
          week: { $week: '$createdAt' }
        };
        break;
      case 'month':
        groupFormat = { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'Africa/Tunis' } };
        break;
      case 'year':
        groupFormat = {
          year: { $year: '$createdAt' }
        };
        break;
    }

    const salesData = await Order.aggregate([
      {
        $match: {
          createdAt: {
            $gte: new Date(startDate),
            $lte: new Date(endDate)
          },
          orderStatus: { $in: REVENUE_ORDER_STATUSES }
        }
      },
      {
        $group: {
          _id: groupFormat,
          totalOrders: { $sum: 1 },
          totalRevenue: { $sum: '$total' },
          averageOrderValue: { $avg: '$total' },
          totalItems: { $sum: { $sum: '$items.quantity' } }
        }
      },
      { $sort: { _id: 1 } }
    ]);

    const salesOverTime = buildSalesTimeline(salesData, startDate, endDate, groupBy);
    const totalRevenue = salesData.reduce((total, item) => total + item.totalRevenue, 0);
    const totalOrders = salesData.reduce((total, item) => total + item.totalOrders, 0);
    const totalItems = salesData.reduce((total, item) => total + item.totalItems, 0);

    res.json({
      period: { startDate, endDate, groupBy },
      totalRevenue,
      totalOrders,
      totalItems,
      averageOrderValue: totalOrders ? totalRevenue / totalOrders : 0,
      salesOverTime,
      salesData,
    });

  } catch (error) {
    console.error('Erreur lors de la récupération des statistiques de ventes:', error);
    res.status(500).json({
      message: 'Erreur lors de la récupération des statistiques de ventes'
    });
  }
});

// @route   GET /api/admin/analytics/products
// @desc    Obtenir les statistiques des produits
// @access  Private (Admin)
router.get('/analytics/products', async (req, res) => {
  try {
    const requestedPeriod = req.query.period || '30d';
    const period = ANALYTICS_PERIODS.has(requestedPeriod) ? requestedPeriod : '30d';
    const startDate = getPeriodStartDate(period);

    // Statistiques générales des produits
    const productStats = await Product.aggregate([
      {
        $group: {
          _id: null,
          totalProducts: { $sum: 1 },
          activeProducts: { $sum: { $cond: [{ $eq: ['$isActive', true] }, 1, 0] } },
          featuredProducts: { $sum: { $cond: [{ $eq: ['$isFeatured', true] }, 1, 0] } },
          newProducts: { $sum: { $cond: [{ $eq: ['$isNewProduct', true] }, 1, 0] } },
          onSaleProducts: { $sum: { $cond: [{ $eq: ['$isOnSale', true] }, 1, 0] } },
          totalStock: { $sum: '$totalStock' },
          totalViews: { $sum: '$viewCount' },
          totalSold: { $sum: '$soldCount' }
        }
      }
    ]);

    // Produits avec stock faible
    const lowStockProducts = await Product.find({
      isActive: true,
      totalStock: { $lte: 10, $gt: 0 }
    })
      .select('name totalStock images')
      .sort({ totalStock: 1 })
      .limit(20)
      .lean();

    // Produits sans stock
    const outOfStockProducts = await Product.find({
      isActive: true,
      totalStock: 0
    })
      .select('name images')
      .sort({ updatedAt: -1 })
      .limit(20)
      .lean();

    const [lowStockCount, outOfStockCount] = await Promise.all([
      Product.countDocuments({ isActive: true, totalStock: { $lte: 10, $gt: 0 } }),
      Product.countDocuments({ isActive: true, totalStock: 0 }),
    ]);

    // Produits les plus vus
    const mostViewedProducts = await Product.find({
      isActive: true
    })
      .select('name viewCount images')
      .sort({ viewCount: -1 })
      .limit(10)
      .lean();

    // Produits les plus vendus
    const bestSellingProducts = await Product.find({
      isActive: true
    })
      .select('name soldCount images')
      .sort({ soldCount: -1 })
      .limit(10)
      .lean();

    // Produits récemment ajoutés
    const recentProducts = await Product.find({
      isActive: true
    })
      .select('name createdAt images')
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();

    const stats = productStats[0] || {
      totalProducts: 0,
      activeProducts: 0,
      featuredProducts: 0,
      newProducts: 0,
      onSaleProducts: 0,
      totalStock: 0,
      totalViews: 0,
      totalSold: 0
    };

    const withImageUrls = (product) => ({
      ...product,
      images: (product.images || []).map((image) => getImageUrl(image)),
    });

    const lowStock = lowStockProducts.map((product) => ({
      ...withImageUrls(product),
      stock: product.totalStock,
    }));
    const outOfStock = outOfStockProducts.map(withImageUrls);
    const topProducts = bestSellingProducts.map((product) => ({
      ...withImageUrls(product),
      totalSold: product.soldCount || 0,
    }));

    res.json({
      period,
      startDate,
      endDate: new Date(),
      stats,
      ...stats,
      featuredCount: stats.featuredProducts,
      newCount: stats.newProducts,
      onSaleCount: stats.onSaleProducts,
      lowStockCount,
      outOfStockCount,
      lowStock,
      outOfStock,
      topProducts,
      lowStockProducts: lowStock,
      outOfStockProducts: outOfStock,
      mostViewedProducts: mostViewedProducts.map(withImageUrls),
      bestSellingProducts: topProducts,
      recentProducts: recentProducts.map(withImageUrls),
    });

  } catch (error) {
    console.error('Erreur lors de la récupération des statistiques des produits:', error);
    res.status(500).json({
      message: 'Erreur lors de la récupération des statistiques des produits'
    });
  }
});

// @route   GET /api/admin/analytics/customers
// @desc    Obtenir les statistiques des clients
// @access  Private (Admin)
router.get('/analytics/customers', async (req, res) => {
  try {
    const { period = '30d' } = req.query;

    // Calculer la date de début
    let startDate = new Date();
    switch (period) {
      case '7d':
        startDate.setDate(startDate.getDate() - 7);
        break;
      case '30d':
        startDate.setDate(startDate.getDate() - 30);
        break;
      case '90d':
        startDate.setDate(startDate.getDate() - 90);
        break;
      case '1y':
        startDate.setFullYear(startDate.getFullYear() - 1);
        break;
      default:
        startDate.setDate(startDate.getDate() - 30);
    }

    // Statistiques générales des clients
    const customerStats = await User.aggregate([
      {
        $group: {
          _id: null,
          totalUsers: { $sum: 1 },
          activeUsers: { $sum: { $cond: [{ $eq: ['$isActive', true] }, 1, 0] } },
          adminUsers: { $sum: { $cond: [{ $eq: ['$role', 'admin'] }, 1, 0] } },
          newUsers: { $sum: { $cond: [{ $gte: ['$createdAt', startDate] }, 1, 0] } }
        }
      }
    ]);

    // Clients avec le plus de commandes
    const topCustomers = await Order.aggregate([
      {
        $match: {
          createdAt: { $gte: startDate }
        }
      },
      {
        $group: {
          _id: '$user',
          totalOrders: { $sum: 1 },
          totalSpent: { $sum: '$total' },
          averageOrderValue: { $avg: '$total' }
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user'
        }
      },
      { $unwind: '$user' },
      {
        $project: {
          firstName: '$user.firstName',
          lastName: '$user.lastName',
          email: '$user.email',
          totalOrders: 1,
          totalSpent: 1,
          averageOrderValue: 1
        }
      },
      { $sort: { totalSpent: -1 } },
      { $limit: 20 }
    ]);

    // Nouveaux clients
    const newCustomers = await User.find({
      role: 'user',
      createdAt: { $gte: startDate }
    })
      .select('firstName lastName email createdAt')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    // Clients inactifs (pas de commande depuis 90 jours)
    const inactiveDate = new Date();
    inactiveDate.setDate(inactiveDate.getDate() - 90);

    const inactiveCustomers = await User.aggregate([
      {
        $match: {
          role: 'user',
          isActive: true
        }
      },
      {
        $lookup: {
          from: 'orders',
          localField: '_id',
          foreignField: 'user',
          as: 'orders'
        }
      },
      {
        $match: {
          $or: [
            { orders: { $size: 0 } },
            { 'orders.createdAt': { $lt: inactiveDate } }
          ]
        }
      },
      {
        $project: {
          firstName: 1,
          lastName: 1,
          email: 1,
          lastOrderDate: { $max: '$orders.createdAt' }
        }
      },
      { $sort: { lastOrderDate: 1 } },
      { $limit: 20 }
    ]);

    const stats = customerStats[0] || {
      totalUsers: 0,
      activeUsers: 0,
      adminUsers: 0,
      newUsers: 0
    };

    const customers = topCustomers.map((customer) => ({
      ...customer,
      orderCount: customer.totalOrders,
    }));

    res.json({
      period,
      startDate,
      endDate: new Date(),
      stats,
      ...stats,
      topCustomers: customers,
      newCustomers: stats.newUsers,
      recentCustomers: newCustomers,
      inactiveCustomers,
    });

  } catch (error) {
    console.error('Erreur lors de la récupération des statistiques des clients:', error);
    res.status(500).json({
      message: 'Erreur lors de la récupération des statistiques des clients'
    });
  }
});

// @route   GET /api/admin/customers
// @desc    Meilleurs clients (invités + comptes) avec leurs commandes
// @access  Private (Admin)
router.get('/customers', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);

    const customers = await Order.aggregate([
      {
        $addFields: {
          customerKey: {
            $cond: [
              { $ifNull: ['$user', false] },
              { $concat: ['user:', { $toString: '$user' }] },
              {
                $concat: [
                  'guest:',
                  {
                    $ifNull: [
                      '$guestEmail',
                      { $ifNull: ['$shippingAddress.phone', 'unknown'] },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
      {
        $group: {
          _id: '$customerKey',
          userId: { $first: '$user' },
          firstName: { $first: '$shippingAddress.firstName' },
          lastName: { $first: '$shippingAddress.lastName' },
          phone: { $first: '$shippingAddress.phone' },
          orderCount: { $sum: 1 },
          totalSpent: { $sum: '$total' },
          orders: {
            $push: {
              _id: '$_id',
              orderNumber: '$orderNumber',
              total: '$total',
              orderStatus: '$orderStatus',
              createdAt: '$createdAt',
            },
          },
        },
      },
      { $sort: { totalSpent: -1 } },
      { $limit: limit },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'userDoc',
        },
      },
      {
        $project: {
          userId: 1,
          firstName: 1,
          lastName: 1,
          phone: 1,
          orderCount: 1,
          totalSpent: 1,
          orders: 1,
          email: { $arrayElemAt: ['$userDoc.email', 0] },
          isGuest: { $eq: [{ $size: '$userDoc' }, 0] },
        },
      },
    ]);

    res.json({ customers });
  } catch (error) {
    console.error('Erreur lors de la récupération des clients:', error);
    res.status(500).json({
      message: 'Erreur lors de la récupération des clients',
    });
  }
});

// @route   GET /api/admin/orders
// @desc    Obtenir toutes les commandes avec filtres et pagination
// @access  Private (Admin)
router.get('/orders', [
  query('page').optional().isInt({ min: 1 }).withMessage('Page invalide'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limite invalide'),
  query('status').optional().isIn(['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded']).withMessage('Statut invalide'),
  query('paymentStatus').optional().isIn(['pending', 'paid', 'failed', 'refunded']).withMessage('Statut de paiement invalide'),
  query('search').optional().isLength({ max: 100 }).withMessage('Recherche trop longue'),
  query('startDate').optional().isISO8601().withMessage('Date de début invalide'),
  query('endDate').optional().isISO8601().withMessage('Date de fin invalide')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        message: 'Paramètres invalides',
        errors: errors.array()
      });
    }

    const {
      page = 1,
      limit = 20,
      status,
      paymentStatus,
      search,
      startDate,
      endDate
    } = req.query;

    // Construire le filtre
    const filter = {};

    if (status) {
      filter.orderStatus = status;
    }

    if (paymentStatus) {
      filter.paymentStatus = paymentStatus;
    }

    if (search) {
      const safeSearch = escapeRegex(search);
      filter.$or = [
        { orderNumber: { $regex: safeSearch, $options: 'i' } },
        { guestEmail: { $regex: safeSearch, $options: 'i' } },
        { 'shippingAddress.firstName': { $regex: safeSearch, $options: 'i' } },
        { 'shippingAddress.lastName': { $regex: safeSearch, $options: 'i' } },
        { 'shippingAddress.phone': { $regex: safeSearch, $options: 'i' } },
        { 'shippingAddress.email': { $regex: safeSearch, $options: 'i' } }
      ];
    }

    if (startDate || endDate) {
      filter.createdAt = {};
      if (startDate) {
        filter.createdAt.$gte = new Date(startDate);
      }
      if (endDate) {
        filter.createdAt.$lte = new Date(endDate);
      }
    }

    const orders = await Order.find(filter)
      .populate('user', 'firstName lastName email')
      .populate('items.product', 'name images')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .lean();

    const total = await Order.countDocuments(filter);

    // Formater les données pour l'affichage
    const formattedOrders = orders.map(order => ({
      ...order,
      customerName: order.user
        ? `${order.user.firstName} ${order.user.lastName}`.trim()
        : `${order.shippingAddress?.firstName || ''} ${order.shippingAddress?.lastName || ''}`.trim(),
      customerEmail: order.user ? order.user.email : order.guestEmail,
      statusInFrench: getStatusInFrench(order.orderStatus),
      paymentStatusInFrench: getPaymentStatusInFrench(order.paymentStatus),
      totalItems: order.items.reduce((sum, item) => sum + item.quantity, 0),
      items: order.items.map(item => ({
        ...item,
        product: {
          ...item.product,
          images: item.product?.images?.map(img => getImageUrl(img)) || []
        }
      }))
    }));

    res.json({
      orders: formattedOrders,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / limit),
        totalOrders: total,
        hasNext: page * limit < total,
        hasPrev: page > 1
      }
    });

  } catch (error) {
    console.error('Erreur lors de la récupération des commandes:', error);
    res.status(500).json({
      message: 'Erreur lors de la récupération des commandes'
    });
  }
});

// @route   GET /api/admin/orders/:id
// @desc    Obtenir les détails d'une commande
// @access  Private (Admin)
router.get('/orders/:id', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('user', 'firstName lastName email phone')
      .populate('items.product', 'name images sku')
      .lean();

    if (!order) {
      return res.status(404).json({
        message: 'Commande non trouvée'
      });
    }

    // Formater les données
    const formattedOrder = {
      ...order,
      customerName: order.user
        ? `${order.user.firstName} ${order.user.lastName}`.trim()
        : `${order.shippingAddress?.firstName || ''} ${order.shippingAddress?.lastName || ''}`.trim(),
      customerEmail: order.user ? order.user.email : order.guestEmail,
      statusInFrench: getStatusInFrench(order.orderStatus),
      paymentStatusInFrench: getPaymentStatusInFrench(order.paymentStatus),
      paymentMethodInFrench: getPaymentMethodInFrench(order.paymentMethod),
      totalItems: order.items.reduce((sum, item) => sum + item.quantity, 0),
      items: order.items.map(item => ({
        ...item,
        product: {
          ...item.product,
          images: item.product?.images?.map(img => getImageUrl(img)) || []
        }
      }))
    };

    res.json(formattedOrder);

  } catch (error) {
    console.error('Erreur lors de la récupération de la commande:', error);
    res.status(500).json({
      message: 'Erreur lors de la récupération de la commande'
    });
  }
});

// @route   GET /api/admin/orders/:id/tunigo-tracking
// @desc    Suivi livraison Tunigo Delivery en temps réel
// @access  Private (Admin)
router.get('/orders/:id/tunigo-tracking', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).lean();
    if (!order) {
      return res.status(404).json({ message: 'Commande non trouvée' });
    }

    const trackingInfo = await attachTunigoTrackingToOrder(order, { live: true });
    if (!trackingInfo.tunigoTracking && !trackingInfo.tunigoTrackingError) {
      return res.status(400).json({
        message: 'Aucun code de suivi Tunigo pour cette commande',
      });
    }

    if (trackingInfo.tunigoTrackingError) {
      return res.status(502).json({
        message: trackingInfo.tunigoTrackingError,
      });
    }

    res.json(trackingInfo);
  } catch (error) {
    console.error('Erreur suivi Tunigo admin:', error);
    res.status(500).json({
      message: error.message || 'Erreur lors du suivi Tunigo',
    });
  }
});

// @route   PUT /api/admin/orders/:id/status
// @desc    Mettre à jour le statut d'une commande
// @access  Private (Admin)
router.put('/orders/:id/status', [
  body('orderStatus')
    .isIn(['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'])
    .withMessage('Statut de commande invalide'),
  body('paymentStatus')
    .optional({ checkFalsy: true })
    .isIn(['pending', 'paid', 'failed', 'refunded'])
    .withMessage('Statut de paiement invalide'),
  body('trackingNumber')
    .optional({ checkFalsy: true })
    .isLength({ max: 100 })
    .withMessage('Numéro de suivi invalide'),
  body('adminNotes')
    .optional({ checkFalsy: true })
    .isLength({ max: 500 })
    .withMessage('Notes trop longues')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        message: 'Données invalides',
        errors: errors.array()
      });
    }

    const { orderStatus, paymentStatus, trackingNumber, adminNotes } = req.body;

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({
        message: 'Commande non trouvée'
      });
    }

    // Mettre à jour les champs
    order.orderStatus = orderStatus;
    if (paymentStatus) {
      order.paymentStatus = paymentStatus;
    }
    if (trackingNumber) {
      order.trackingNumber = trackingNumber;
    }
    if (adminNotes) {
      if (!order.notes) order.notes = {};
      order.notes.admin = adminNotes;
    }

    const now = new Date();
    switch (orderStatus) {
      case 'confirmed':
        order.confirmedAt = now;
        break;
      case 'processing':
        order.processingAt = now;
        break;
      case 'shipped':
        order.shippedAt = now;
        break;
      case 'delivered':
        order.deliveredAt = now;
        break;
      case 'cancelled':
        order.cancelledAt = now;
        order.cancelledBy = req.user._id;
        break;
    }

    // Déduire le stock à la confirmation
    if (orderStatus === 'confirmed' && !order.stockDeducted) {
      try {
        await deductOrderStock(order);
        order.stockDeducted = true;
      } catch (stockError) {
        return res.status(400).json({
          message: stockError.message || 'Stock insuffisant pour confirmer la commande',
        });
      }
    }

    // Restaurer le stock si annulation après confirmation
    if (orderStatus === 'cancelled' && order.stockDeducted) {
      await restoreOrderStock(order);
      order.stockDeducted = false;
    }

    await order.save();

    res.json({
      message: 'Statut de la commande mis à jour avec succès',
      order: {
        _id: order._id,
        orderNumber: order.orderNumber,
        orderStatus: order.orderStatus,
        paymentStatus: order.paymentStatus,
        trackingNumber: order.trackingNumber,
        statusInFrench: getStatusInFrench(order.orderStatus)
      }
    });

  } catch (error) {
    console.error('Erreur lors de la mise à jour du statut:', error);
    res.status(500).json({
      message: 'Erreur lors de la mise à jour du statut'
    });
  }
});

// @route   POST /api/admin/orders/:id/cancel
// @desc    Annuler une commande
// @access  Private (Admin)
router.post('/orders/:id/cancel', [
  body('reason')
    .notEmpty()
    .withMessage('Raison d\'annulation requise')
    .isLength({ max: 500 })
    .withMessage('Raison trop longue')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        message: 'Données invalides',
        errors: errors.array()
      });
    }

    const { reason } = req.body;

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({
        message: 'Commande non trouvée'
      });
    }

    // Vérifier si la commande peut être annulée
    if (['delivered', 'cancelled', 'refunded'].includes(order.orderStatus)) {
      return res.status(400).json({
        message: 'Cette commande ne peut pas être annulée'
      });
    }

    // Utiliser la méthode du modèle pour annuler
    order.cancelOrder(reason, req.user._id);

    if (order.stockDeducted) {
      await restoreOrderStock(order);
      order.stockDeducted = false;
    }

    await order.save();

    res.json({
      message: 'Commande annulée avec succès',
      order: {
        _id: order._id,
        orderNumber: order.orderNumber,
        orderStatus: order.orderStatus,
        cancelledAt: order.cancelledAt,
        cancellationReason: order.cancellationReason
      }
    });

  } catch (error) {
    console.error('Erreur lors de l\'annulation de la commande:', error);
    res.status(500).json({
      message: 'Erreur lors de l\'annulation de la commande'
    });
  }
});

// @route   DELETE /api/admin/orders/:id
// @desc    Supprimer définitivement une commande
// @access  Private (Admin)
router.delete('/orders/:id', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({
        message: 'Commande non trouvée',
      });
    }

    if (order.stockDeducted && !['cancelled', 'refunded'].includes(order.orderStatus)) {
      await restoreOrderStock(order);
    }

    await Order.findByIdAndDelete(req.params.id);

    res.json({
      message: 'Commande supprimée avec succès',
    });
  } catch (error) {
    console.error('Erreur lors de la suppression de la commande:', error);
    res.status(500).json({
      message: 'Erreur lors de la suppression de la commande',
    });
  }
});

// Fonctions utilitaires pour la traduction des statuts
function getStatusInFrench(status) {
  const statusMap = {
    'pending': 'En attente',
    'confirmed': 'Confirmée',
    'processing': 'En cours de traitement',
    'shipped': 'Expédiée',
    'delivered': 'Livrée',
    'cancelled': 'Annulée',
    'refunded': 'Remboursée'
  };
  return statusMap[status] || status;
}

function getPaymentStatusInFrench(status) {
  const statusMap = {
    'pending': 'En attente',
    'paid': 'Payé',
    'failed': 'Échoué',
    'refunded': 'Remboursé'
  };
  return statusMap[status] || status;
}

function getPaymentMethodInFrench(method) {
  const methodMap = {
    'cash_on_delivery': 'Paiement à la livraison',
    'bank_transfer': 'Virement bancaire',
    'paypal': 'PayPal',
    'stripe': 'Carte bancaire'
  };
  return methodMap[method] || method;
}

// @route   POST /api/admin/backup
// @desc    Créer une sauvegarde des données
// @access  Private (Admin)
router.post('/backup', async (req, res) => {
  try {
    // Cette route est un exemple - dans un vrai projet, vous utiliseriez
    // des outils comme mongodump ou des services cloud
    const backupData = {
      timestamp: new Date(),
      users: await User.countDocuments(),
      products: await Product.countDocuments(),
      categories: await Category.countDocuments(),
      orders: await Order.countDocuments()
    };

    res.json({
      message: 'Sauvegarde créée avec succès',
      backup: backupData
    });

  } catch (error) {
    console.error('Erreur lors de la création de la sauvegarde:', error);
    res.status(500).json({
      message: 'Erreur lors de la création de la sauvegarde'
    });
  }
});

// @route   GET /api/admin/system/health
// @desc    Vérifier la santé du système
// @access  Private (Admin)
router.get('/system/health', async (req, res) => {
  try {
    const health = {
      timestamp: new Date(),
      status: 'healthy',
      services: {
        database: 'connected',
        storage: 'available'
      },
      metrics: {
        memoryUsage: process.memoryUsage(),
        uptime: process.uptime(),
        nodeVersion: process.version
      }
    };

    res.json(health);

  } catch (error) {
    console.error('Erreur lors de la vérification de la santé du système:', error);
    res.status(500).json({
      message: 'Erreur lors de la vérification de la santé du système'
    });
  }
});

function buildTunigoPendingFilter() {
  return {
    orderStatus: { $ne: 'cancelled' },
    'fiabilo.syncStatus': { $ne: 'synced' },
    'fiabilo.trackingCode': { $exists: false },
    $or: [
      { 'tunigo.syncStatus': 'pending' },
      { 'tunigo.syncStatus': 'error' },
      {
        'tunigo.syncStatus': { $exists: false },
        'tunigo.trackingCode': { $exists: false },
      },
    ],
  };
}

function formatTunigoOrder(order) {
  const obj = order.toObject ? order.toObject() : order;
  return {
    ...obj,
    items: (obj.items || []).map((item) => ({
      ...item,
      image: getImageUrl(item.image),
    })),
    customerName: obj.user
      ? `${obj.user.firstName} ${obj.user.lastName}`
      : `${obj.shippingAddress?.firstName || ''} ${obj.shippingAddress?.lastName || ''}`.trim(),
    customerPhone: obj.shippingAddress?.phone || '',
  };
}

// @route   GET /api/admin/tunigo/orders
// @desc    Commandes en attente de validation Tunigo Delivery
// @access  Private (Admin)
router.get('/tunigo/orders', [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('search').optional().isLength({ max: 100 }),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: 'Paramètres invalides', errors: errors.array() });
    }

    const { page = 1, limit = 20, search } = req.query;
    const filter = buildTunigoPendingFilter();

    if (search) {
      const safeSearch = escapeRegex(search);
      filter.$and = [
        {
          $or: [
            { orderNumber: { $regex: safeSearch, $options: 'i' } },
            { 'shippingAddress.firstName': { $regex: safeSearch, $options: 'i' } },
            { 'shippingAddress.lastName': { $regex: safeSearch, $options: 'i' } },
            { 'shippingAddress.phone': { $regex: safeSearch, $options: 'i' } },
          ],
        },
      ];
    }

    const orders = await Order.find(filter)
      .populate('user', 'firstName lastName email')
      .populate('items.product', 'name images slug')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Order.countDocuments(filter);

    res.json({
      orders: orders.map(formatTunigoOrder),
      pagination: {
        currentPage: parseInt(page, 10),
        totalPages: Math.ceil(total / limit),
        totalOrders: total,
      },
    });
  } catch (error) {
    console.error('Erreur liste Tunigo:', error);
    res.status(500).json({ message: 'Erreur lors de la récupération des commandes Tunigo' });
  }
});

// @route   GET /api/admin/tunigo/orders/:id
router.get('/tunigo/orders/:id', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('user', 'firstName lastName email')
      .populate('items.product', 'name images slug');

    if (!order) {
      return res.status(404).json({ message: 'Commande non trouvée' });
    }

    res.json({ order: formatTunigoOrder(order) });
  } catch (error) {
    console.error('Erreur détail Tunigo:', error);
    res.status(500).json({ message: 'Erreur lors de la récupération de la commande' });
  }
});

// @route   POST /api/admin/tunigo/orders/:id/confirm
router.post('/tunigo/orders/:id/confirm', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Commande non trouvée' });
    }
    if (order.orderStatus === 'cancelled') {
      return res.status(400).json({ message: 'Cette commande est annulée' });
    }
    if (order.tunigo?.syncStatus === 'synced' || order.tunigo?.trackingCode) {
      return res.status(400).json({ message: 'Cette commande est déjà enregistrée sur Tunigo' });
    }

    await syncOrderWithTunigo(order._id, req.user._id);

    const updated = await Order.findById(order._id)
      .populate('user', 'firstName lastName email')
      .populate('items.product', 'name images slug');

    res.json({
      message: 'Commande enregistrée sur Tunigo Delivery avec succès',
      order: formatTunigoOrder(updated),
    });
  } catch (error) {
    console.error('Erreur confirmation Tunigo:', error);
    res.status(500).json({
      message: error.message || 'Erreur lors de l\'enregistrement sur Tunigo',
    });
  }
});

// @route   PUT /api/admin/tunigo/orders/:id
router.put('/tunigo/orders/:id', [
  body('shippingAddress.firstName').optional().trim().notEmpty(),
  body('shippingAddress.lastName').optional().trim().notEmpty(),
  body('shippingAddress.phone').optional().trim().notEmpty(),
  body('shippingAddress.street').optional().trim().notEmpty(),
  body('shippingAddress.governorate').optional().trim().notEmpty(),
  body('shippingAddress.city').optional().trim().notEmpty(),
  body('shippingAddress.postalCode').optional().trim(),
  body('notes.customer').optional().isLength({ max: 500 }),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: 'Données invalides', errors: errors.array() });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Commande non trouvée' });
    }
    if (order.tunigo?.syncStatus === 'synced' || order.tunigo?.trackingCode) {
      return res.status(400).json({ message: 'Impossible de modifier une commande déjà envoyée à Tunigo' });
    }

    const { shippingAddress, notes } = req.body;
    if (shippingAddress) {
      order.shippingAddress = {
        ...order.shippingAddress.toObject?.() || order.shippingAddress,
        ...shippingAddress,
      };
    }
    if (notes?.customer !== undefined) {
      order.notes = { ...order.notes?.toObject?.() || order.notes || {}, customer: notes.customer };
    }

    await order.save();

    const updated = await Order.findById(order._id)
      .populate('user', 'firstName lastName email')
      .populate('items.product', 'name images slug');

    res.json({
      message: 'Commande mise à jour',
      order: formatTunigoOrder(updated),
    });
  } catch (error) {
    console.error('Erreur modification Tunigo:', error);
    res.status(500).json({ message: 'Erreur lors de la modification de la commande' });
  }
});

// @route   DELETE /api/admin/tunigo/orders/:id
router.delete('/tunigo/orders/:id', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Commande non trouvée' });
    }
    if (order.tunigo?.syncStatus === 'synced' || order.tunigo?.trackingCode) {
      return res.status(400).json({ message: 'Impossible de supprimer une commande déjà envoyée à Tunigo' });
    }

    if (order.stockDeducted) {
      await restoreOrderStock(order);
      order.stockDeducted = false;
    }

    order.orderStatus = 'cancelled';
    order.cancellationReason = 'Supprimée par l\'admin (Tunigo)';
    order.cancelledBy = req.user._id;
    order.cancelledAt = new Date();
    await order.save();

    res.json({ message: 'Commande supprimée avec succès' });
  } catch (error) {
    console.error('Erreur suppression Tunigo:', error);
    res.status(500).json({ message: 'Erreur lors de la suppression de la commande' });
  }
});

function splitFullName(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function validateBatchRow(row) {
  const nom = String(row?.nom || '').trim();
  const phone = normalizeGuestPhone(row?.tel);
  const phone2 = row?.tel2 ? normalizeGuestPhone(row.tel2) : '';
  const gouvernerat = normalizeGovernorate(row?.gouvernerat);
  const ville = String(row?.ville || '').trim();
  const adresse = String(row?.adresse || '').trim();
  const designation = String(row?.designation || '').trim();
  const quantity = Math.max(1, parseInt(row?.nb_article || '1', 10) || 1);
  const totalPrice = Number(row?.prix);
  const msg = String(row?.msg || '').trim();
  const typeColis = ['1', '2', '3'].includes(String(row?.type_colis || '1'))
    ? String(row?.type_colis || '1')
    : '1';
  const ouvrir = row?.ouvrir === 'Oui' || row?.ouvrir === true || row?.ouvrir === '1' ? 'Oui' : 'Non';
  const fragile = row?.fragile === true || row?.fragile === '1' || row?.fragile === 1 || row?.fragile === 'Oui';

  if (!nom) return { error: 'Nom du client manquant' };
  if (phone.length !== 8) return { error: 'Numéro de téléphone invalide (8 chiffres requis)' };
  if (!adresse && !ville) return { error: 'Adresse ou ville requise' };
  if (!designation) return { error: 'Désignation du produit manquante' };
  if (!Number.isFinite(totalPrice) || totalPrice < 0) return { error: 'Prix invalide' };

  return {
    data: {
      nom,
      phone,
      phone2,
      gouvernerat,
      ville: ville || adresse,
      adresse: adresse || ville,
      designation,
      quantity,
      totalPrice,
      msg,
      typeColis,
      ouvrir,
      fragile,
      productId: row?.productId || null,
    },
  };
}

async function processBatchOrderRow(row, index, { sendToTunigo, adminUserId }) {
  const clientRowId = row?.clientRowId ? String(row.clientRowId).trim() : null;
  const idempotencyKey = clientRowId ? `batch-${clientRowId}`.slice(0, 128) : undefined;
  const parsed = validateBatchRow(row);

  if (parsed.error) {
    return {
      index,
      clientRowId,
      ok: false,
      error: parsed.error,
    };
  }

  const d = parsed.data;
  const { firstName, lastName } = splitFullName(d.nom);
  const unitPrice = Number((d.totalPrice / d.quantity).toFixed(3));

  let order = idempotencyKey ? await Order.findOne({ idempotencyKey }) : null;

  if (order && (order.tunigo?.syncStatus === 'synced' || order.tunigo?.trackingCode)) {
    return {
      index,
      clientRowId,
      ok: true,
      alreadySynced: true,
      orderId: order._id,
      orderNumber: order.orderNumber,
      trackingCode: order.tunigo?.trackingCode || null,
      labelUrl: order.tunigo?.labelUrl || null,
    };
  }

  const shippingAddress = {
    firstName,
    lastName,
    phone: d.phone,
    phone2: d.phone2,
    street: d.adresse,
    city: d.ville,
    governorate: d.gouvernerat,
    country: 'Tunisie',
  };

  const items = [{
    ...(d.productId ? { product: d.productId } : {}),
    name: d.designation,
    price: unitPrice,
    quantity: d.quantity,
  }];

  const tunigoOptions = {
    typeColis: d.typeColis,
    ouvrir: d.ouvrir,
    fragile: d.fragile,
  };

  if (!order) {
    order = new Order({
      items,
      shippingAddress,
      billingAddress: shippingAddress,
      paymentMethod: 'cash_on_delivery',
      subtotal: d.totalPrice,
      shippingCost: 0,
      tax: 0,
      total: d.totalPrice,
      notes: { customer: d.msg },
      guestEmail: d.phone,
      source: 'messenger',
      tunigoOptions,
      stockDeducted: false,
      tunigo: { syncStatus: 'pending' },
      ...(idempotencyKey ? { idempotencyKey } : {}),
    });
    await order.save();
  } else {
    order.items = items;
    order.shippingAddress = shippingAddress;
    order.billingAddress = shippingAddress;
    order.subtotal = d.totalPrice;
    order.total = d.totalPrice;
    order.notes = { ...(order.notes || {}), customer: d.msg };
    order.guestEmail = d.phone;
    order.tunigoOptions = tunigoOptions;
    await order.save();
  }

  if (!sendToTunigo) {
    return {
      index,
      clientRowId,
      ok: true,
      synced: false,
      orderId: order._id,
      orderNumber: order.orderNumber,
      trackingCode: null,
      labelUrl: null,
    };
  }

  try {
    await syncOrderWithTunigo(order._id, adminUserId);
    const updated = await Order.findById(order._id).lean();
    return {
      index,
      clientRowId,
      ok: true,
      synced: true,
      orderId: order._id,
      orderNumber: order.orderNumber,
      trackingCode: updated?.tunigo?.trackingCode || null,
      labelUrl: updated?.tunigo?.labelUrl || null,
    };
  } catch (err) {
    return {
      index,
      clientRowId,
      ok: false,
      created: true,
      orderId: order._id,
      orderNumber: order.orderNumber,
      error: err.message || 'Erreur lors de l\'envoi à Tunigo Delivery',
    };
  }
}

// @route   POST /api/admin/tunigo/batch-orders
// @desc    Créer et envoyer un lot de commandes (Messenger / saisie rapide) vers Tunigo Delivery
// @access  Private (Admin)
router.post('/tunigo/batch-orders', [
  body('orders').isArray({ min: 1, max: 100 }).withMessage('Liste de commandes invalide (1 à 100)'),
  body('sendToTunigo').optional().isBoolean(),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: 'Données invalides', errors: errors.array() });
    }

    const sendToTunigo = req.body.sendToTunigo !== false;
    const rows = req.body.orders;
    const results = [];

    for (let i = 0; i < rows.length; i += 1) {
      if (i > 0 && sendToTunigo) {
        await new Promise((r) => setTimeout(r, 150));
      }
      const rowResult = await processBatchOrderRow(rows[i], i, {
        sendToTunigo,
        adminUserId: req.user._id,
      });
      results.push(rowResult);
    }

    const summary = {
      total: results.length,
      succeeded: results.filter((r) => r.ok).length,
      synced: results.filter((r) => r.ok && (r.synced || r.alreadySynced)).length,
      failed: results.filter((r) => !r.ok).length,
    };

    res.json({
      message: `${summary.succeeded}/${summary.total} commande(s) traitée(s)`,
      summary,
      results,
    });
  } catch (error) {
    console.error('Erreur batch Tunigo:', error);
    res.status(500).json({
      message: error.message || 'Erreur lors du traitement du lot Tunigo',
    });
  }
});

// @route   POST /api/admin/tunigo/sync-statuses
// @desc    Synchroniser manuellement les statuts des commandes actives auprès de Tunigo Delivery
// @access  Private (Admin)
router.post('/tunigo/sync-statuses', async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || req.body?.limit || '50', 10)));
    const result = await syncActiveTunigoOrders({ limit });

    res.json({
      message: 'Synchronisation Tunigo terminée',
      ...result,
    });
  } catch (error) {
    console.error('Erreur synchronisation manuelle Tunigo:', error);
    res.status(500).json({
      message: error.message || 'Erreur lors de la synchronisation des statuts Tunigo',
    });
  }
});

module.exports = router;
