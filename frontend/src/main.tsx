import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { AppErrorBoundary } from '@/app/AppErrorBoundary';
import { AppProvider } from '@/app/AppContext';
import { router } from '@/app/router';
import '@/styles/layers.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <AppProvider>
        <RouterProvider router={router} />
      </AppProvider>
    </AppErrorBoundary>
  </React.StrictMode>
);
