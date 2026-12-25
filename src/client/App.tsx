import React from 'react';
import { Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { OrganizerGuard } from './components/OrganizerGuard';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';

function HomePlaceholder() {
  return (
    <section>
      <h2>Vitrine de Eventos</h2>
      <p>Nenhum evento disponível no momento.</p>
    </section>
  );
}

function OrganizerPlaceholder() {
  return (
    <section>
      <h2>Área do Organizador</h2>
      <p>Seus eventos aparecerão aqui.</p>
    </section>
  );
}

export function App() {
  return (
    <AuthProvider>
      <div style={{ fontFamily: 'system-ui, sans-serif', minHeight: '100vh' }}>
        <Navbar />
        <main style={{ maxWidth: 960, margin: '0 auto', padding: '0 24px 48px' }}>
          <Routes>
            <Route path="/" element={<HomePlaceholder />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              path="/organizer/*"
              element={
                <OrganizerGuard>
                  <OrganizerPlaceholder />
                </OrganizerGuard>
              }
            />
          </Routes>
        </main>
      </div>
    </AuthProvider>
  );
}
