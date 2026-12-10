import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { extractApiError } from '../api/client';
import {
  BrandLogoIcon,
  EyeIcon,
  EyeOffIcon,
  ShieldCheckIcon,
} from '../components/common/Icons';
import { Alert, Button } from '../components/common/UI';
import { useAuthStore } from '../store/authStore';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PLATFORM_HIGHLIGHTS = [
  {
    title: 'Multi-Store Intelligence',
    description:
      'Monitor store-level performance across Indore, Bhopal, and Jabalpur from one unified command center.',
  },
  {
    title: 'Role-Based Access Control',
    description:
      'Enterprise JWT authentication with automatic store scoping for Store Managers and global visibility for Admins.',
  },
  {
    title: 'Forecasting & Recommendations',
    description:
      'AI-powered demand projections and product affinity insights built directly into store workflows.',
  },
];

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const login = useAuthStore((state) => state.login);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validateForm = () => {
    const errors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!password) {
      errors.password = 'Password is required.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleEmailChange = (event) => {
    setEmail(event.target.value);
    if (fieldErrors.email) {
      setFieldErrors((prev) => ({ ...prev, email: '' }));
    }
    if (apiError) setApiError('');
  };

  const handlePasswordChange = (event) => {
    setPassword(event.target.value);
    if (fieldErrors.password) {
      setFieldErrors((prev) => ({ ...prev, password: '' }));
    }
    if (apiError) setApiError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setApiError('');

    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      const redirectTo = location.state?.from?.pathname || '/dashboard';
      navigate(redirectTo, { replace: true });
    } catch (error) {
      if (error.response?.status === 401) {
        setApiError(
          'Incorrect email or password. Please verify your credentials and try again.'
        );
      } else {
        setApiError(
          extractApiError(error, 'Unable to sign in. Please try again.')
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-[#11131a]">
      {/* Left Analytical Brand Panel */}
      <aside className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-slate-950 p-12 text-white dark:bg-[#0b0d12] lg:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(37,99,235,0.22),transparent_55%),radial-gradient(circle_at_bottom_left,rgba(6,182,212,0.16),transparent_50%)]"
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/20 text-blue-400 ring-1 ring-blue-400/30">
            <BrandLogoIcon className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-sm font-semibold tracking-wide text-white">
              Retail Intelligence
            </span>
            <span className="block text-xs text-slate-400">
              Enterprise Analytics Platform
            </span>
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-8">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/15 px-3 py-1 text-xs font-medium text-blue-300 ring-1 ring-blue-400/25">
              <ShieldCheckIcon className="h-3.5 w-3.5" />
              Role-Scoped Retail Operations
            </span>
            <h1 className="text-3xl font-semibold tracking-tight text-white xl:text-4xl">
              Turn store transactions into clear, actionable decisions.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Sign in to access your store intelligence workspace, track sales
              trends, inspect demand forecasts, and review product
              recommendations.
            </p>
          </div>

          <div className="space-y-4">
            {PLATFORM_HIGHLIGHTS.map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-4 backdrop-blur-xs"
              >
                <h2 className="text-sm font-semibold text-white">
                  {item.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-slate-800/80 pt-6 text-xs text-slate-400">
          <span>Retail Intelligence Platform</span>
          <span>Secured by JWT Authentication</span>
        </div>
      </aside>

      {/* Right Sign-in Form Panel */}
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex items-center justify-center gap-2.5 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <BrandLogoIcon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Retail Intelligence
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Enterprise Analytics Platform
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-7 shadow-sm dark:border-[#2e3446] dark:bg-[#1a1d27] sm:p-8">
            <div className="mb-6 space-y-1.5">
              <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                Sign in to your account
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Enter your work email and password to continue.
              </p>
            </div>

            {apiError && (
              <Alert variant="error" className="mb-5">
                {apiError}
              </Alert>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div className="space-y-1.5">
                <label
                  htmlFor="email"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Email address
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={handleEmailChange}
                  disabled={isSubmitting}
                  placeholder="name@company.com"
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                  className={`block w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-500 dark:bg-[#222634] dark:text-slate-50 dark:placeholder:text-slate-500 dark:disabled:bg-[#1a1d27] ${
                    fieldErrors.email
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/20 dark:border-[#2e3446] dark:focus:border-blue-400'
                  }`}
                />
                {fieldErrors.email && (
                  <p id="email-error" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={handlePasswordChange}
                    disabled={isSubmitting}
                    placeholder="Enter your password"
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={
                      fieldErrors.password ? 'password-error' : undefined
                    }
                    className={`block w-full rounded-xl border bg-white py-2.5 pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-500 dark:bg-[#222634] dark:text-slate-50 dark:placeholder:text-slate-500 dark:disabled:bg-[#1a1d27] ${
                      fieldErrors.password
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                        : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/20 dark:border-[#2e3446] dark:focus:border-blue-400'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={isSubmitting}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-slate-400 transition-colors hover:text-slate-600 focus:outline-none disabled:cursor-not-allowed dark:text-slate-500 dark:hover:text-slate-300"
                  >
                    {showPassword ? (
                      <EyeOffIcon className="h-4 w-4" />
                    ) : (
                      <EyeIcon className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p
                    id="password-error"
                    className="text-xs font-medium text-rose-600 dark:text-rose-400"
                  >
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={isSubmitting}
                className="w-full"
              >
                {isSubmitting ? 'Signing in...' : 'Sign in'}
              </Button>
            </form>
          </div>

          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            Access is restricted to authorized Retail Intelligence personnel.
          </p>
        </div>
      </main>
    </div>
  );
}
