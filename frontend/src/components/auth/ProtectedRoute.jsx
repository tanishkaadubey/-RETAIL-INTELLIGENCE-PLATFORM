import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { isAdminUser } from '../../utils/roleUtils';
import { LockIcon } from '../common/Icons';
import { Button, Card, EmptyState, Spinner } from '../common/UI';

/**
 * Protects private routes; redirects unauthenticated users to /login.
 */
export function ProtectedRoute({ children }) {
  const location = useLocation();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const accessToken = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);

  if (!isAuthenticated || !accessToken || !user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return children || <Outlet />;
}

/**
 * Restricts routes intended strictly for Admin users.
 */
export function AdminRoute({ children }) {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const isHydrating = useAuthStore((state) => state.isHydrating);

  if (isHydrating) {
    return (
      <div className="flex min-h-[280px] items-center justify-center">
        <Spinner size="lg" className="text-indigo-600" />
      </div>
    );
  }

  if (!isAdminUser(user)) {
    return (
      <Card className="mx-auto max-w-xl">
        <EmptyState
          icon={LockIcon}
          title="Administrator Access Required"
          description="Sales data ingestion is restricted to Platform Administrators. Store Managers can view analytics, forecasts, and recommendations for their assigned store."
          action={
            <Button variant="primary" onClick={() => navigate('/dashboard')}>
              Return to Dashboard
            </Button>
          }
        />
      </Card>
    );
  }

  return children || <Outlet />;
}

/**
 * Redirects already-authenticated users away from /login to /dashboard.
 */
export function PublicOnlyRoute({ children }) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const accessToken = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);

  if (isAuthenticated && accessToken && user) {
    return <Navigate to="/dashboard" replace />;
  }

  return children || <Outlet />;
}
