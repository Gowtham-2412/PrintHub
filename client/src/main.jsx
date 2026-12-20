import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { ShopSocketProvider } from './context/ShopSocketContext.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <ShopSocketProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </ShopSocketProvider>
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>
);
