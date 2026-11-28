
import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './net';
import './style.css';

const money = value =>
  new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP'
  }).format(Number(value || 0));

const statuses = [
  'confirmed',
  'preparing',
  'ready',
  'completed',
  'cancelled'
];

function App() {
  // Authentication
  const [token, setToken] = useState(
    localStorage.getItem('ecobite_token') || ''
  );
  const [user, setUser] = useState(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // General
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  // Food scanner and AI
  const [barcode, setBarcode] = useState('');
  const [food, setFood] = useState(null);
  const [answer, setAnswer] = useState('');

  // Food diary
  const [entries, setEntries] = useState([]);
  const [manualName, setManualName] = useState('');
  const [manualServings, setManualServings] = useState('1');
  const [manualNotes, setManualNotes] = useState('');

  // Store
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [cart, setCart] = useState([]);

  // Checkout
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [showCheckout, setShowCheckout] = useState(false);

  // Orders
  const [orders, setOrders] = useState([]);
  const [adminOrders, setAdminOrders] = useState([]);

  // Admin product form
  const emptyProduct = {
    name: '',
    description: '',
    category: '',
    price: '',
    imageUrl: '',
    stock: ''
  };

  const [productForm, setProductForm] = useState(emptyProduct);
  const [editingProduct, setEditingProduct] = useState(null);

  const isAdmin = user?.role === 'admin';

  // Restore login session when the page opens
  useEffect(() => {
    if (token) {
      restoreSession();
    } else {
      loadProducts();
    }
    // Initial session restoration only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function restoreSession() {
    try {
      const result = await api('/auth/me', { token });
      setUser(result.user);
      await loadProducts();
      await loadDiary(token);
      await loadOrders(token);

      if (result.user?.role === 'admin') {
        await loadAdminOrders(token);
      }
    } catch (error) {
      logout();
      setMessage('Your session expired. Please sign in again.');
    }
  }

  // Authentication
  async function auth(mode) {
    setLoading(true);
    setMessage('');

    try {
      const body = mode === 'register'
        ? { name, email, password }
        : { email, password };

      const result = await api('/auth/' + mode, {
        method: 'POST',
        body: JSON.stringify(body)
      });

      if (mode === 'register') {
        setMessage('Account created! Please sign in.');
        setPassword('');
        return;
      }

      localStorage.setItem('ecobite_token', result.token);
      setToken(result.token);
      setUser(result.user);
      setPassword('');

      await loadProducts();
      await loadDiary(result.token);
      await loadOrders(result.token);

      if (result.user?.role === 'admin') {
        await loadAdminOrders(result.token);
      }

      setMessage('Welcome to EcoBite, ' + result.user.name + '!');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    localStorage.removeItem('ecobite_token');
    setToken('');
    setUser(null);
    setEntries([]);
    setOrders([]);
    setAdminOrders([]);
    setCart([]);
    setMessage('You have signed out.');
  }

  // Food scanner
  async function lookup() {
    if (!barcode.trim()) {
      setMessage('Please enter a barcode.');
      return;
    }

    try {
      const result = await api(
        '/foods/barcode/' + encodeURIComponent(barcode.trim())
      );

      setFood(result.food);
      setAnswer('');
      setMessage('Food found successfully.');
    } catch (error) {
      setFood(null);
      setMessage(error.message);
    }
  }

  async function explain() {
    if (!food) return;

    try {
      const result = await api('/ai/explain', {
        method: 'POST',
        body: JSON.stringify({ food })
      });

      setAnswer(result.answer);
    } catch (error) {
      setAnswer(error.message);
    }
  }

  async function saveScannedFood() {
    if (!token || !food) {
      setMessage('Please sign in first.');
      return;
    }

    try {
      await api('/diary', {
        token,
        method: 'POST',
        body: JSON.stringify({
          foodName: food.name,
          barcode: food.barcode,
          servings: 1
        })
      });

      await loadDiary();
      setMessage('Scanned food saved to your diary!');
    } catch (error) {
      setMessage(error.message);
    }
  }

  // Food diary
  async function loadDiary(authToken = token) {
    if (!authToken) return;

    try {
      const result = await api('/diary', { token: authToken });
      setEntries(result.entries || []);
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function saveManualFood(event) {
    event.preventDefault();

    if (!token) {
      setMessage('Please sign in to use your diary.');
      return;
    }

    const quantity = Number(manualServings);

    if (
      !manualName.trim() ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity > 20
    ) {
      setMessage('Enter a food name and a quantity between 0 and 20.');
      return;
    }

    try {
      await api('/diary', {
        token,
        method: 'POST',
        body: JSON.stringify({
          foodName: manualName.trim(),
          servings: quantity,
          notes: manualNotes.trim()
        })
      });

      setManualName('');
      setManualServings('1');
      setManualNotes('');

      await loadDiary();
      setMessage('Food added to your diary!');
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function deleteDiaryEntry(id) {
    if (!window.confirm('Delete this diary entry?')) return;

    try {
      await api('/diary/' + id, {
        token,
        method: 'DELETE'
      });

      await loadDiary();
      setMessage('Diary entry deleted.');
    } catch (error) {
      setMessage(error.message);
    }
  }

  // Store
  async function loadProducts() {
    try {
      const result = await api('/store/products');
      setProducts(result.products || []);
    } catch (error) {
      setMessage(error.message);
    }
  }

  const categories = useMemo(() => {
    return [
      'All',
      ...new Set(
        products
          .map(product => product.category)
          .filter(Boolean)
      )
    ];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();

    return products.filter(product => {
      const matchesSearch =
        !term ||
        product.name.toLowerCase().includes(term) ||
        (product.category || '').toLowerCase().includes(term) ||
        (product.description || '').toLowerCase().includes(term);

      const matchesCategory =
        category === 'All' || product.category === category;

      return matchesSearch && matchesCategory;
    });
  }, [products, search, category]);

  function addToCart(product) {
    setCart(current => {
      const existing = current.find(
        item => Number(item.id) === Number(product.id)
      );

      if (existing) {
        return current.map(item =>
          Number(item.id) === Number(product.id)
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }

      return [...current, { ...product, quantity: 1 }];
    });

    setMessage(product.name + ' added to cart.');
  }

  function changeCartQuantity(id, amount) {
    setCart(current =>
      current
        .map(item =>
          Number(item.id) === Number(id)
            ? { ...item, quantity: item.quantity + amount }
            : item
        )
        .filter(item => item.quantity > 0)
    );
  }

  function removeFromCart(id) {
    setCart(current =>
      current.filter(item => Number(item.id) !== Number(id))
    );
  }

  const cartTotal = cart.reduce(
    (total, item) =>
      total + Number(item.price) * item.quantity,
    0
  );

  const cartCount = cart.reduce(
    (total, item) => total + item.quantity,
    0
  );

  // Checkout - the backend calculates the real order total
  async function checkout(event) {
    event.preventDefault();

    if (!token) {
      setMessage('Please sign in before checking out.');
      return;
    }

    if (cart.length === 0) {
      setMessage('Your cart is empty.');
      return;
    }

    setLoading(true);

    try {
      const result = await api('/orders', {
        token,
        method: 'POST',
        body: JSON.stringify({
          items: cart.map(item => ({
            productId: item.id,
            quantity: item.quantity
          })),
          deliveryAddress: deliveryAddress.trim(),
          customerNote: customerNote.trim()
        })
      });

      setCart([]);
      setDeliveryAddress('');
      setCustomerNote('');
      setShowCheckout(false);

      await loadProducts();
      await loadOrders();

      setMessage(
        'Order #' + result.orderId +
        ' placed successfully! Total: ' + money(result.total) +
        '. Demo payment accepted. No real payment was collected.'
      );
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  // Customer order history
  async function loadOrders(authToken = token) {
    if (!authToken) return;

    try {
      const result = await api('/orders', { token: authToken });
      setOrders(result.orders || []);
    } catch (error) {
      setMessage(error.message);
    }
  }

  // Admin product management
  function updateProductForm(field, value) {
    setProductForm(current => ({
      ...current,
      [field]: value
    }));
  }

  function startEditProduct(product) {
    setEditingProduct(product.id);

    setProductForm({
      name: product.name || '',
      description: product.description || '',
      category: product.category || '',
      price: product.price ?? '',
      imageUrl: product.image_url || '',
      stock: product.stock ?? ''
    });

    document.getElementById('admin-products')?.scrollIntoView({
      behavior: 'smooth'
    });
  }

  function cancelProductEdit() {
    setEditingProduct(null);
    setProductForm(emptyProduct);
  }

  async function saveProduct(event) {
    event.preventDefault();

    if (!token || !isAdmin) {
      setMessage('Administrator access required.');
      return;
    }

    const price = Number(productForm.price);
    const stock = Number(productForm.stock);

    if (
      !productForm.name.trim() ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isInteger(stock) ||
      stock < 0
    ) {
      setMessage('Enter a valid product name, price, and stock quantity.');
      return;
    }

    const payload = {
      ...productForm,
      name: productForm.name.trim(),
      price,
      stock
    };

    try {
      if (editingProduct) {
        await api('/admin/products/' + editingProduct, {
          token,
          method: 'PUT',
          body: JSON.stringify({
            ...payload,
            isAvailable: true
          })
        });

        setMessage('Product updated successfully.');
      } else {
        await api('/admin/products', {
          token,
          method: 'POST',
          body: JSON.stringify(payload)
        });

        setMessage('New product added successfully.');
      }

      cancelProductEdit();
      await loadProducts();
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function deactivateProduct(id) {
    if (!window.confirm('Deactivate this product?')) return;

    try {
      await api('/admin/products/' + id, {
        token,
        method: 'DELETE'
      });

      await loadProducts();
      setMessage('Product deactivated.');
    } catch (error) {
      setMessage(error.message);
    }
  }

  // Admin order management
  async function loadAdminOrders(authToken = token) {
    if (!authToken) return;

    try {
      const result = await api('/admin/orders', {
        token: authToken
      });

      setAdminOrders(result.orders || []);
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function updateOrderStatus(id, status) {
    try {
      await api('/admin/orders/' + id + '/status', {
        token,
        method: 'PATCH',
        body: JSON.stringify({ status })
      });

      await loadAdminOrders();
      await loadOrders();
      setMessage('Order status updated.');
    } catch (error) {
      setMessage(error.message);
    }
  }

  return (
    <main>
      <header>
        <b>eco<span>bite</span> ✳</b>

        <nav>
          <a href="#store">Store</a>
          <a href="#scan">Scanner</a>
          <a href="#diary">Diary</a>
          <a href="#orders">Orders</a>
          <a href="#account">Account</a>
          {isAdmin && <a href="#admin-products">Admin</a>}
        </nav>
      </header>

      {/* HERO */}
      <section className="hero">
        <small>UNDERSTAND WHAT'S ON YOUR PLATE</small>

        <h1>
          Know your food.<br />
          <i>Know your nutrition.</i>
        </h1>

        <p>
          Discover food products, explore nutrition facts,
          and manage your orders with EcoBite.
        </p>

        <a href="#store" className="cta">
          Explore store →
        </a>
      </section>

      {/* GENERAL MESSAGE */}
      {message && (
        <div className="notice" role="status">
          {message}
          <button
            className="secondary"
            onClick={() => setMessage('')}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* STORE */}
      <section id="store">
        <small>01 / ONLINE STORE</small>
        <h2>Explore our products</h2>

        <p>
          Browse available products and add your favorites to your cart.
        </p>

        <div className="store-toolbar">
          <input
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Search products..."
          />

          <select
            value={category}
            onChange={event => setCategory(event.target.value)}
          >
            {categories.map(item => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>

          <button
            className="secondary"
            onClick={loadProducts}
          >
            Refresh products
          </button>
        </div>

        <div className="store-grid">
          {filteredProducts.length === 0 ? (
            <p>No products found. Try another search.</p>
          ) : (
            filteredProducts.map(product => (
              <article className="product-card" key={product.id}>
                {product.image_url ? (
                  <img
                    className="product-image"
                    src={product.image_url}
                    alt={product.name}
                  />
                ) : (
                  <div className="product-placeholder">
                    <span>EcoBite</span>
                    <small>Food product</small>
                  </div>
                )}

                <small>{product.category || 'Food product'}</small>
                <h3>{product.name}</h3>

                <p>{product.description || 'Fresh product from EcoBite.'}</p>

                <b className="product-price">
                  {money(product.price)}
                </b>

                <small>Stock: {product.stock}</small>

                <button
                  onClick={() => addToCart(product)}
                  disabled={Number(product.stock) <= 0}
                >
                  Add to cart
                </button>
              </article>
            ))
          )}
        </div>
      </section>

      {/* SHOPPING CART */}
      <section id="cart">
        <small>02 / SHOPPING CART</small>
        <h2>Your shopping cart</h2>

        <p>
          Items in cart: <b>{cartCount}</b>
        </p>

        {cart.length === 0 ? (
          <p>Your cart is empty. Browse the store to add products.</p>
        ) : (
          <>
            {cart.map(item => (
              <article className="cart-item" key={item.id}>
                <div>
                  <h3>{item.name}</h3>
                  <p>{money(item.price)} each</p>
                  <b>
                    Subtotal: {money(Number(item.price) * item.quantity)}
                  </b>
                </div>

                <div className="cart-controls">
                  <button
                    className="secondary"
                    onClick={() => changeCartQuantity(item.id, -1)}
                  >
                    −
                  </button>

                  <b>{item.quantity}</b>

                  <button
                    className="secondary"
                    onClick={() => changeCartQuantity(item.id, 1)}
                    disabled={item.quantity >= 100}
                  >
                    +
                  </button>

                  <button
                    className="secondary"
                    onClick={() => removeFromCart(item.id)}
                  >
                    Remove
                  </button>
                </div>
              </article>
            ))}

            <h3>Estimated total: {money(cartTotal)}</h3>

            <small>
              Final total is calculated by the server using current product prices.
            </small>

            {!token ? (
              <p>Please sign in before checking out.</p>
            ) : (
              <button onClick={() => setShowCheckout(!showCheckout)}>
                {showCheckout ? 'Close checkout' : 'Proceed to checkout'}
              </button>
            )}
          </>
        )}

        {showCheckout && cart.length > 0 && (
          <article className="checkout-card">
            <h3>Checkout</h3>

            <p>
              Review your cart and enter your delivery information.
            </p>

            <form onSubmit={checkout}>
              <label htmlFor="deliveryAddress">
                Delivery address
              </label>

              <textarea
                id="deliveryAddress"
                value={deliveryAddress}
                onChange={event => setDeliveryAddress(event.target.value)}
                placeholder="Enter your delivery address (optional)"
                rows="3"
              />

              <label htmlFor="customerNote">
                Order notes (optional)
              </label>

              <textarea
                id="customerNote"
                value={customerNote}
                onChange={event => setCustomerNote(event.target.value)}
                placeholder="Additional instructions"
                rows="2"
              />

              <div className="payment-notice">
                <b>Payment method: Demo payment</b>
                <p>
                  This is a simulated school-project checkout.
                  No actual payment will be collected.
                </p>
              </div>

              <h3>Order total: {money(cartTotal)}</h3>

              <button type="submit" disabled={loading}>
                {loading ? 'Processing...' : 'Confirm order and simulate payment'}
              </button>
            </form>
          </article>
        )}
      </section>

      {/* BARCODE SCANNER */}
      <section id="scan">
        <small>03 / FOOD LOOKUP</small>
        <h2>Food scanner</h2>

        <div className="search">
          <input
            value={barcode}
            onChange={event => setBarcode(event.target.value)}
            placeholder="Enter barcode number"
          />

          <button onClick={lookup}>
            Look up food
          </button>
        </div>

        {food && (
          <article>
            <small>{food.source} · {food.basis}</small>
            <h3>{food.name}</h3>

            <div className="grid">
              {Object.entries(food.nutrition || {}).map(([key, value]) => (
                <div key={key}>
                  <small>{key}</small>
                  <b>{value ?? 'Unavailable'}</b>
                </div>
              ))}
            </div>

            <p>
              <b>Ingredients:</b> {food.ingredients || 'Not available'}
            </p>

            <p>
              <b>Allergens:</b> {food.allergens || 'Not supplied; check the package label'}
            </p>

            <button onClick={explain}>
              Explain with AI
            </button>

            {token && (
              <button
                className="secondary"
                onClick={saveScannedFood}
              >
                Save to diary
              </button>
            )}

            {answer && <p className="answer">{answer}</p>}

            <small>
              Nutrition values may be incomplete. Always check the package label.
            </small>
          </article>
        )}
      </section>

      {/* FOOD DIARY */}
      <section id="diary">
        <small>04 / PERSONAL FOOD DIARY</small>
        <h2>My food diary</h2>

        {!token ? (
          <p>Please sign in to add and view your personal food diary.</p>
        ) : (
          <>
            <article className="manual-entry">
              <h3>Add food manually</h3>

              <form onSubmit={saveManualFood}>
                <label htmlFor="manualName">Food name</label>

                <input
                  id="manualName"
                  value={manualName}
                  onChange={event => setManualName(event.target.value)}
                  placeholder="Example: Boiled egg"
                  required
                />

                <label htmlFor="manualServings">
                  Number of servings
                </label>

                <input
                  id="manualServings"
                  type="number"
                  min="0.1"
                  max="20"
                  step="0.1"
                  value={manualServings}
                  onChange={event => setManualServings(event.target.value)}
                  required
                />

                <label htmlFor="manualNotes">Notes (optional)</label>

                <textarea
                  id="manualNotes"
                  value={manualNotes}
                  onChange={event => setManualNotes(event.target.value)}
                  placeholder="Add a note"
                  rows="3"
                />

                <button type="submit">
                  Add food to diary
                </button>
              </form>
            </article>

            <div className="diary-heading">
              <h3>Saved foods</h3>

              <button
                className="secondary"
                onClick={() => loadDiary()}
              >
                Refresh diary
              </button>
            </div>

            {entries.length === 0 ? (
              <p>Your diary is empty.</p>
            ) : (
              entries.map(entry => (
                <article className="diary-entry" key={entry.id}>
                  <h3>{entry.food_name}</h3>

                  <p>{entry.servings} serving(s)</p>

                  {entry.barcode && (
                    <p>Barcode: {entry.barcode}</p>
                  )}

                  {entry.notes && <p>Notes: {entry.notes}</p>}

                  <small>
                    Added: {new Date(entry.logged_at).toLocaleString()}
                  </small>

                  <button
                    className="secondary"
                    onClick={() => deleteDiaryEntry(entry.id)}
                  >
                    Delete entry
                  </button>
                </article>
              ))
            )}
          </>
        )}
      </section>

      {/* CUSTOMER ORDERS */}
      <section id="orders">
        <small>05 / ORDER HISTORY</small>
        <h2>My orders</h2>

        {!token ? (
          <p>Sign in to view your order history.</p>
        ) : (
          <>
            <button
              className="secondary"
              onClick={() => loadOrders()}
            >
              Refresh orders
            </button>

            {orders.length === 0 ? (
              <p>You haven't placed any orders yet.</p>
            ) : (
              orders.map(order => (
                <article className="order-card" key={order.id}>
                  <h3>Order #{order.id}</h3>

                  <p>
                    Total: <b>{money(order.total_amount)}</b>
                  </p>

                  <p>
                    Order status: <b>{order.order_status}</b>
                  </p>

                  <p>
                    Payment status: <b>{order.payment_status}</b>
                  </p>

                  <p>
                    Payment method: Demo payment
                  </p>

                  {order.delivery_address && (
                    <p>
                      Delivery address: {order.delivery_address}
                    </p>
                  )}

                  <small>
                    Ordered: {new Date(order.created_at).toLocaleString()}
                  </small>
                </article>
              ))
            )}
          </>
        )}
      </section>

      {/* ADMIN PRODUCT MANAGEMENT */}
      {isAdmin && (
        <section id="admin-products">
          <small>06 / ADMINISTRATION</small>
          <h2>Manage store products</h2>

          <article>
            <h3>
              {editingProduct ? 'Edit product' : 'Add a new product'}
            </h3>

            <form onSubmit={saveProduct}>
              <label htmlFor="productName">Product name</label>

              <input
                id="productName"
                value={productForm.name}
                onChange={event =>
                  updateProductForm('name', event.target.value)
                }
                placeholder="Product name"
                required
              />

              <label htmlFor="productDescription">Description</label>

              <textarea
                id="productDescription"
                value={productForm.description}
                onChange={event =>
                  updateProductForm('description', event.target.value)
                }
                placeholder="Product description"
                rows="3"
              />

              <label htmlFor="productCategory">Category</label>

              <input
                id="productCategory"
                value={productForm.category}
                onChange={event =>
                  updateProductForm('category', event.target.value)
                }
                placeholder="Example: Snacks"
              />

              <label htmlFor="productPrice">Price (PHP)</label>

              <input
                id="productPrice"
                type="number"
                min="0"
                step="0.01"
                value={productForm.price}
                onChange={event =>
                  updateProductForm('price', event.target.value)
                }
                placeholder="0.00"
                required
              />

              <label htmlFor="productStock">Stock quantity</label>

              <input
                id="productStock"
                type="number"
                min="0"
                step="1"
                value={productForm.stock}
                onChange={event =>
                  updateProductForm('stock', event.target.value)
                }
                placeholder="0"
                required
              />

              <label htmlFor="productImage">Image URL (optional)</label>

              <input
                id="productImage"
                type="url"
                value={productForm.imageUrl}
                onChange={event =>
                  updateProductForm('imageUrl', event.target.value)
                }
                placeholder="https://example.com/product.jpg"
              />

              <button type="submit" disabled={loading}>
                {editingProduct ? 'Save product changes' : 'Add product'}
              </button>

              {editingProduct && (
                <button
                  type="button"
                  className="secondary"
                  onClick={cancelProductEdit}
                >
                  Cancel editing
                </button>
              )}
            </form>
          </article>

          <h3>Current products</h3>

          {products.map(product => (
            <article className="admin-product" key={product.id}>
              <h3>{product.name}</h3>

              <p>{money(product.price)}</p>
              <p>Stock: {product.stock}</p>

              <button
                className="secondary"
                onClick={() => startEditProduct(product)}
              >
                Edit
              </button>

              <button
                onClick={() => deactivateProduct(product.id)}
              >
                Deactivate
              </button>
            </article>
          ))}
        </section>
      )}

      {/* ADMIN ORDER MANAGEMENT */}
      {isAdmin && (
        <section id="admin-orders">
          <small>07 / ADMIN ORDER MANAGEMENT</small>
          <h2>Customer orders</h2>

          <button
            className="secondary"
            onClick={() => loadAdminOrders()}
          >
            Refresh all orders
          </button>

          {adminOrders.length === 0 ? (
            <p>No customer orders found.</p>
          ) : (
            adminOrders.map(order => (
              <article className="order-card" key={order.id}>
                <h3>Order #{order.id}</h3>

                <p>
                  Customer: <b>{order.customer_name}</b>
                </p>

                <p>Email: {order.customer_email}</p>

                <p>Total: <b>{money(order.total_amount)}</b></p>

                <p>Payment: {order.payment_status} (demo)</p>

                <p>
                  Delivery address: {order.delivery_address || 'Not provided'}
                </p>

                <label htmlFor={'status-' + order.id}>
                  Update order status
                </label>

                <select
                  id={'status-' + order.id}
                  value={order.order_status}
                  onChange={event =>
                    updateOrderStatus(order.id, event.target.value)
                  }
                >
                  {statuses.map(status => (
                    <option key={status} value={status}>
                      {status.charAt(0).toUpperCase() + status.slice(1)}
                    </option>
                  ))}
                </select>

                <small>
                  Ordered: {new Date(order.created_at).toLocaleString()}
                </small>
              </article>
            ))
          )}
        </section>
      )}

      {/* ACCOUNT */}
      <section id="account">
        <small>08 / ACCOUNT</small>
        <h2>My account</h2>

        {user ? (
          <article>
            <h3>Welcome, {user.name}!</h3>

            <p>Email: {user.email}</p>
            <p>Account type: {user.role}</p>

            <button onClick={logout}>
              Sign out
            </button>
          </article>
        ) : (
          <article>
            <h3>Create an account or sign in</h3>

            <form
              onSubmit={event => {
                event.preventDefault();
                auth('login');
              }}
            >
              <label htmlFor="accountEmail">Email</label>

              <input
                id="accountEmail"
                type="email"
                value={email}
                onChange={event => setEmail(event.target.value)}
                placeholder="Email address"
                required
              />

              <label htmlFor="accountPassword">Password</label>

              <input
                id="accountPassword"
                type="password"
                value={password}
                onChange={event => setPassword(event.target.value)}
                placeholder="Password (8+ characters)"
                required
              />

              <button type="submit" disabled={loading}>
                {loading ? 'Please wait...' : 'Sign in'}
              </button>
            </form>

            <hr />

            <h3>New to EcoBite?</h3>

            <form
              onSubmit={event => {
                event.preventDefault();
                auth('register');
              }}
            >
              <label htmlFor="registerName">Full name</label>

              <input
                id="registerName"
                value={name}
                onChange={event => setName(event.target.value)}
                placeholder="Your name"
                required
              />

              <label htmlFor="registerEmail">Email</label>

              <input
                id="registerEmail"
                type="email"
                value={email}
                onChange={event => setEmail(event.target.value)}
                placeholder="Email address"
                required
              />

              <label htmlFor="registerPassword">Password</label>

              <input
                id="registerPassword"
                type="password"
                minLength="8"
                value={password}
                onChange={event => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                required
              />

              <button type="submit" disabled={loading}>
                Register
              </button>
            </form>
          </article>
        )}
      </section>

      <footer>
        EcoBite · Individual ITPE101 Project · Educational nutrition information only
        <br />
        Demo checkout only. No real payments are collected.
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
