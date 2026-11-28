
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { lookupBarcode } from '../services/foodService.js';
import { explainFood } from '../services/aiService.js';

const r = Router();

r.post('/auth/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password || password.length < 8) {
      return res.status(422).json({
        success: false,
        error: {
          message: 'Name, valid email, and password of 8+ characters required'
        }
      });
    }

    const hash = await bcrypt.hash(password, 12);

    const [result] = await pool.execute(
      'INSERT INTO users(name, email, password_hash) VALUES(?,?,?)',
      [name.trim(), email.trim().toLowerCase(), hash]
    );

    res.status(201).json({
      success: true,
      data: {
        id: result.insertId,
        name: name.trim(),
        email: email.trim().toLowerCase()
      }
    });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        error: { message: 'Email already registered' }
      });
    }

    next(e);
  }
});

r.post('/auth/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();

    const [users] = await pool.execute(
      'SELECT * FROM users WHERE email=? AND is_active=1',
      [email]
    );

    if (
      !users.length ||
      !(await bcrypt.compare(
        req.body.password || '',
        users[0].password_hash
      ))
    ) {
      return res.status(401).json({
        success: false,
        error: { message: 'Invalid credentials' }
      });
    }

    const user = users[0];

    const token = jwt.sign(
      { sub: user.id },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
    );

    res.json({
      success: true,
      data: {
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role
        }
      }
    });
  } catch (e) {
    next(e);
  }
});

r.get('/auth/me', requireAuth, (req, res) => {
  res.json({
    success: true,
    data: { user: req.user }
  });
});

r.get('/foods/barcode/:barcode', async (req, res, next) => {
  try {
    const food = await lookupBarcode(req.params.barcode);

    if (!food) {
      return res.status(404).json({
        success: false,
        error: { message: 'Food barcode not found' }
      });
    }

    const n = food.nutrition;

    await pool.execute(
      `INSERT INTO foods
       (barcode, name, brand, image_url, energy_kcal, protein_g,
        carbohydrate_g, fat_g, sugars_g, fiber_g, sodium_mg,
        ingredients, allergens, data_source)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
       name=VALUES(name), brand=VALUES(brand)`,
      [
        food.barcode,
        food.name,
        food.brand,
        food.imageUrl,
        n.energyKcal,
        n.proteinG,
        n.carbohydrateG,
        n.fatG,
        n.sugarsG,
        n.fiberG,
        n.sodiumMg,
        food.ingredients,
        food.allergens,
        food.source
      ]
    );

    res.json({
      success: true,
      data: { food }
    });
  } catch (e) {
    next(e);
  }
});

r.post('/foods', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const f = req.body;
    const name = String(f.name || '').trim();

    if (!name) {
      return res.status(422).json({
        success: false,
        error: { message: 'Food name is required' }
      });
    }

    const numeric = (value) => {
      if (value === undefined || value === null || value === '') {
        return null;
      }

      const number = Number(value);

      return Number.isFinite(number) && number >= 0
        ? number
        : null;
    };

    const [result] = await pool.execute(
      `INSERT INTO foods
       (name, barcode, brand, energy_kcal, protein_g,
        carbohydrate_g, fat_g, sugars_g, fiber_g,
        sodium_mg, data_source)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      [
        name,
        f.barcode || null,
        f.brand || null,
        numeric(f.energyKcal),
        numeric(f.proteinG),
        numeric(f.carbohydrateG),
        numeric(f.fatG),
        numeric(f.sugarsG),
        numeric(f.fiberG),
        numeric(f.sodiumMg),
        'User entry'
      ]
    );

    res.status(201).json({
      success: true,
      data: {
        id: result.insertId,
        name
      }
    });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        error: { message: 'That barcode is already registered' }
      });
    }

    next(e);
  }
});

r.get('/foods/search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();

    if (q.length < 2) {
      return res.status(422).json({
        success: false,
        error: { message: 'Enter at least two characters' }
      });
    }

    const [foods] = await pool.execute(
      `SELECT id, barcode, name, brand, energy_kcal,
              protein_g, carbohydrate_g, fat_g
       FROM foods
       WHERE name LIKE ? OR brand LIKE ?
       LIMIT 30`,
      [`%${q}%`, `%${q}%`]
    );

    res.json({
      success: true,
      data: { foods }
    });
  } catch (e) {
    next(e);
  }
});

r.post('/ai/explain', async (req, res, next) => {
  try {
    if (!req.body.food?.name || !req.body.food?.nutrition) {
      return res.status(422).json({
        success: false,
        error: {
          message: 'Food name and nutrition object required'
        }
      });
    }

    const result = await explainFood(req.body.food);

    res.json({
      success: true,
      data: result
    });
  } catch (e) {
    next(e);
  }
});

r.post('/diary', requireAuth, async (req, res, next) => {
  try {
    const {
      foodName,
      barcode,
      servings = 1,
      notes
    } = req.body;

    if (
      !foodName ||
      !Number.isFinite(+servings) ||
      +servings <= 0 ||
      +servings > 20
    ) {
      return res.status(422).json({
        success: false,
        error: {
          message: 'Food name and serving quantity between 0 and 20 required'
        }
      });
    }

    const [result] = await pool.execute(
      `INSERT INTO food_diary
       (user_id, food_name, barcode, servings, notes)
       VALUES(?,?,?,?,?)`,
      [
        req.user.id,
        foodName,
        barcode || null,
        +servings,
        notes || null
      ]
    );

    res.status(201).json({
      success: true,
      data: { id: result.insertId }
    });
  } catch (e) {
    next(e);
  }
});

r.get('/diary', requireAuth, async (req, res, next) => {
  try {
    const [entries] = await pool.execute(
      `SELECT id, food_name, barcode, servings, notes, logged_at
       FROM food_diary
       WHERE user_id=?
       ORDER BY logged_at DESC
       LIMIT 100`,
      [req.user.id]
    );

    res.json({
      success: true,
      data: { entries }
    });
  } catch (e) {
    next(e);
  }
});

r.delete('/diary/:id', requireAuth, async (req, res, next) => {
  try {
    const [result] = await pool.execute(
      'DELETE FROM food_diary WHERE id=? AND user_id=?',
      [req.params.id, req.user.id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        error: { message: 'Entry not found' }
      });
    }

    res.json({ success: true });
  } catch (e) {
    next(e);
  }
});

r.get('/store/products', async (req, res, next) => {
  try {
    const [products] = await pool.execute(
      `SELECT id, name, description, category, price,
              image_url, stock
       FROM store_products
       WHERE is_available = TRUE AND stock > 0
       ORDER BY created_at DESC`
    );

    res.json({
      success: true,
      data: { products }
    });
  } catch (e) {
    next(e);
  }
});

r.post('/admin/products', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const f = req.body;
    const name = String(f.name || '').trim();
    const price = Number(f.price);
    const stock = Number(f.stock);

    if (
      !name ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isInteger(stock) ||
      stock < 0
    ) {
      return res.status(422).json({
        success: false,
        error: {
          message: 'Enter a product name, valid price, and stock quantity.'
        }
      });
    }

    const [result] = await pool.execute(
      `INSERT INTO store_products
       (name, description, category, price, image_url, stock)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        name,
        f.description || null,
        f.category || null,
        price,
        f.imageUrl || null,
        stock
      ]
    );

    res.status(201).json({
      success: true,
      data: {
        id: result.insertId,
        name
      }
    });
  } catch (e) {
    next(e);
  }
});

r.put('/admin/products/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const f = req.body;
    const name = String(f.name || '').trim();
    const price = Number(f.price);
    const stock = Number(f.stock);

    if (
      !name ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isInteger(stock) ||
      stock < 0
    ) {
      return res.status(422).json({
        success: false,
        error: { message: 'Invalid product details.' }
      });
    }

    const [result] = await pool.execute(
      `UPDATE store_products
       SET name=?, description=?, category=?, price=?,
           image_url=?, stock=?, is_available=?
       WHERE id=?`,
      [
        name,
        f.description || null,
        f.category || null,
        price,
        f.imageUrl || null,
        stock,
        f.isAvailable === false ? 0 : 1,
        req.params.id
      ]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        error: { message: 'Product not found.' }
      });
    }

    res.json({
      success: true,
      data: { message: 'Product updated.' }
    });
  } catch (e) {
    next(e);
  }
});

r.delete('/admin/products/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const [result] = await pool.execute(
      'UPDATE store_products SET is_available=FALSE WHERE id=?',
      [req.params.id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        error: { message: 'Product not found.' }
      });
    }

    res.json({
      success: true,
      data: { message: 'Product deactivated.' }
    });
  } catch (e) {
    next(e);
  }
});

r.post('/orders', requireAuth, async (req, res) => {
  let connection;
  let transactionStarted = false;

  try {
    connection = await pool.getConnection();

    const {
      items,
      deliveryAddress,
      customerNote
    } = req.body;

    if (
      !Array.isArray(items) ||
      items.length === 0 ||
      items.length > 50
    ) {
      return res.status(422).json({
        success: false,
        error: { message: 'Your cart is empty or invalid.' }
      });
    }

    const quantities = new Map();

    for (const item of items) {
      const id = Number(item.productId);
      const quantity = Number(item.quantity);

      if (
        !Number.isInteger(id) ||
        id <= 0 ||
        !Number.isInteger(quantity) ||
        quantity <= 0 ||
        quantity > 100
      ) {
        return res.status(422).json({
          success: false,
          error: { message: 'Invalid product or quantity.' }
        });
      }

      quantities.set(
        id,
        (quantities.get(id) || 0) + quantity
      );
    }

    if ([...quantities.values()].some(q => q > 100)) {
      return res.status(422).json({
        success: false,
        error: {
          message: 'Maximum quantity per product is 100.'
        }
      });
    }

    await connection.beginTransaction();
    transactionStarted = true;

    const ids = [...quantities.keys()];
    const placeholders = ids.map(() => '?').join(',');

    const [products] = await connection.execute(
      `SELECT id, name, price, stock, is_available
       FROM store_products
       WHERE id IN (${placeholders})
       FOR UPDATE`,
      ids
    );

    if (products.length !== ids.length) {
      throw new Error('One or more products no longer exist.');
    }

    let total = 0;

    for (const product of products) {
      const quantity = quantities.get(Number(product.id));

      if (!product.is_available || product.stock < quantity) {
        throw new Error(
          `Insufficient stock for ${product.name}.`
        );
      }

      total += Number(product.price) * quantity;
    }

    total = Number(total.toFixed(2));

    const [order] = await connection.execute(
      `INSERT INTO customer_orders
       (user_id, total_amount, payment_method, payment_status,
        order_status, delivery_address, customer_note)
       VALUES (?, ?, 'demo', 'paid', 'confirmed', ?, ?)`,
      [
        req.user.id,
        total,
        deliveryAddress || null,
        customerNote || null
      ]
    );

    for (const product of products) {
      const quantity = quantities.get(Number(product.id));
      const price = Number(product.price);
      const subtotal = Number(
        (price * quantity).toFixed(2)
      );

      await connection.execute(
        `INSERT INTO order_items
         (order_id, product_id, product_name,
          quantity, unit_price, subtotal)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          order.insertId,
          product.id,
          product.name,
          quantity,
          price,
          subtotal
        ]
      );

      await connection.execute(
        'UPDATE store_products SET stock=stock-? WHERE id=?',
        [quantity, product.id]
      );
    }

    await connection.commit();
    transactionStarted = false;

    res.status(201).json({
      success: true,
      data: {
        orderId: order.insertId,
        total,
        paymentStatus: 'paid',
        paymentMethod: 'demo',
        message: 'Demo checkout successful. No real payment was collected.'
      }
    });
  } catch (e) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Order rollback failed:', rollbackError);
      }
    }

    res.status(400).json({
      success: false,
      error: {
        message: e.message || 'Order could not be completed.'
      }
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
});

r.get('/orders', requireAuth, async (req, res, next) => {
  try {
    const [orders] = await pool.execute(
      `SELECT id, total_amount, payment_method, payment_status,
              order_status, delivery_address, created_at
       FROM customer_orders
       WHERE user_id=?
       ORDER BY created_at DESC`,
      [req.user.id]
    );

    res.json({
      success: true,
      data: { orders }
    });
  } catch (e) {
    next(e);
  }
});

r.get('/admin/orders', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const [orders] = await pool.execute(
      `SELECT o.*,
              u.name AS customer_name,
              u.email AS customer_email
       FROM customer_orders o
       JOIN users u ON u.id=o.user_id
       ORDER BY o.created_at DESC`
    );

    res.json({
      success: true,
      data: { orders }
    });
  } catch (e) {
    next(e);
  }
});

r.patch('/admin/orders/:id/status', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const allowed = [
      'confirmed',
      'preparing',
      'ready',
      'completed',
      'cancelled'
    ];

    const status = req.body.status;

    if (!allowed.includes(status)) {
      return res.status(422).json({
        success: false,
        error: { message: 'Invalid order status.' }
      });
    }

    const [result] = await pool.execute(
      'UPDATE customer_orders SET order_status=? WHERE id=?',
      [status, req.params.id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        error: { message: 'Order not found.' }
      });
    }

    res.json({
      success: true,
      data: { message: 'Order status updated.' }
    });
  } catch (e) {
    next(e);
  }
});

export default r;
