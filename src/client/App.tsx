import React from 'react';
import { Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { OrganizerGuard } from './components/OrganizerGuard';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { MyTicketsPage } from './pages/MyTicketsPage';
import { OrganizerEventsPage } from './pages/OrganizerEventsPage';
import { EventManagePage } from './pages/EventManagePage';

export function App() {
  return (
    <AuthProvider>
      <div style={{ fontFamily: 'system-ui, sans-serif', minHeight: '100vh' }}>
        <Navbar />
        <main style={{ maxWidth: 960, margin: '0 auto', padding: '0 24px 48px' }}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/my-tickets" element={<MyTicketsPage />} />
            <Route
              path="/organizer"
              element={
                <OrganizerGuard>
                  <OrganizerEventsPage />
                </OrganizerGuard>
              }
            />
            <Route
              path="/organizer/events/:eventId"
              element={
                <OrganizerGuard>
                  <EventManagePage />
                </OrganizerGuard>
              }
            />
          </Routes>
        </main>
      </div>
    </AuthProvider>
  );
}
