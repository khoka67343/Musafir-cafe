import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { CartProvider } from './state/CartContext.jsx';
import './styles/tokens.css';
import './styles/base.css';
import './styles/sections.css';
import './styles/intro.css';
import './styles/menu-book.css';
import './styles/order.css';
import './styles/checkout.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <CartProvider>
      <App />
    </CartProvider>
  </React.StrictMode>
);
