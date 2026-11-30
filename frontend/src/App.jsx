import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import {
  AdminRoute,
  ProtectedRoute,
  PublicOnlyRoute,
} from './components/auth/ProtectedRoute';
import AppLayout from './components/layout/AppLayout';
import AdvancedAnalyticsPage from './pages/AdvancedAnalyticsPage';
import AlertsPage from './pages/AlertsPage';
import AnomalyDetectionPage from './pages/AnomalyDetectionPage';
import DashboardPage from './pages/DashboardPage';
import ForecastPage from './pages/ForecastPage';
import LoginPage from './pages/LoginPage';
import ProfilePage from './pages/ProfilePage';
import RecommendationsPage from './pages/RecommendationsPage';
import ReportsPage from './pages/ReportsPage';
import SalesComparisonPage from './pages/SalesComparisonPage';
import UploadDataPage from './pages/UploadDataPage';
import UsersPage from './pages/UsersPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            <PublicOnlyRoute>
              <LoginPage />
            </PublicOnlyRoute>
          }
        />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/comparison" element={<SalesComparisonPage />} />
            <Route path="/analytics" element={<AdvancedAnalyticsPage />} />
            <Route path="/anomalies" element={<AnomalyDetectionPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route
              path="/upload-data"
              element={
                <AdminRoute>
                  <UploadDataPage />
                </AdminRoute>
              }
            />
            <Route path="/forecast" element={<ForecastPage />} />
            <Route path="/recommendations" element={<RecommendationsPage />} />
            <Route
              path="/users"
              element={
                <AdminRoute>
                  <UsersPage />
                </AdminRoute>
              }
            />
            <Route path="/profile" element={<ProfilePage />} />
            <Route
              path="/settings"
              element={<ProfilePage defaultSection="settings" />}
            />
          </Route>
        </Route>

        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
