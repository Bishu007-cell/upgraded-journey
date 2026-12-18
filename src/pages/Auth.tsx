import { useState, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Database,
  Eye,
  EyeOff,
  ArrowLeft,
  Mail,
  Phone,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import { authAPI } from '@/services/api';
import ThemeToggle from '@/components/theme-toggle';
import LanguageToggle from '@/components/language-toggle';
import { ProgressButton, TapPillGlide } from '@/components/motion';

type AuthMode = 'login' | 'signup' | 'forgot';

const Auth = () => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [signupChannel, setSignupChannel] = useState<'email' | 'sms'>('email');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [signupOtpCode, setSignupOtpCode] = useState('');
  const [signupVerificationId, setSignupVerificationId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const { handleError, handleSuccess } = useApiErrorHandler();

  const getPasswordStrength = (value: string): { label: string; score: number } => {
    if (!value) return { label: 'Empty', score: 0 };
    let score = 0;
    if (value.length >= 8) score += 1;
    if (/[A-Z]/.test(value)) score += 1;
    if (/[a-z]/.test(value)) score += 1;
    if (/\d/.test(value)) score += 1;
    if (/[^A-Za-z0-9]/.test(value)) score += 1;

    if (score <= 1) return { label: 'Weak', score: 1 };
    if (score <= 3) return { label: 'Medium', score: 2 };
    if (score === 4) return { label: 'Strong', score: 3 };
    return { label: 'Very Strong', score: 4 };
  };

  const resetSignupOtpState = () => {
    setSignupOtpCode('');
    setSignupVerificationId(null);
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError('');
    if (nextMode !== 'signup') {
      resetSignupOtpState();
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    if (mode === 'signup') {
      if (!name.trim()) {
        setError('Name is required');
        setIsLoading(false);
        return;
      }

      if (signupChannel === 'email' && !email.trim()) {
        setError('Email is required');
        setIsLoading(false);
        return;
      }

      if (signupChannel === 'sms' && !/^\+?[1-9]\d{7,14}$/.test(phoneNumber.replace(/[\s().-]/g, ''))) {
        setError('Enter a valid phone number in international format');
        setIsLoading(false);
        return;
      }

      if (password.length < 6) {
        setError('Password must be at least 6 characters long');
        setIsLoading(false);
        return;
      }

      if (!signupVerificationId && password !== confirmPassword) {
        setError('Passwords do not match');
        setIsLoading(false);
        return;
      }

      try {
        if (!signupVerificationId) {
          const contact = signupChannel === 'sms' ? phoneNumber.replace(/[\s().-]/g, '') : email;
          const response = await authAPI.requestSignupOtp(contact, password, name, signupChannel);
          setSignupVerificationId(Number(response?.verificationId));
          handleSuccess('Verification code sent to your email.', 'OTP Sent');
        } else {
          if (!/^\d{6}$/.test(signupOtpCode.trim())) {
            setError('Enter a valid 6-digit OTP code');
            setIsLoading(false);
            return;
          }
          await authAPI.verifySignupOtp(signupVerificationId, signupOtpCode.trim());
          handleSuccess('Account verified successfully. Please sign in.', 'Account Ready');
          switchMode('login');
          setPassword('');
          setConfirmPassword('');
        }
      } catch (err: any) {
        setError(err?.message || 'Registration failed');
        handleError({ message: err?.message || 'Registration failed' }, 'Registration failed');
      } finally {
        setIsLoading(false);
      }
      return;
    }

    if (mode === 'forgot') {
      if (!email.trim()) {
        setError('Email is required');
        setIsLoading(false);
        return;
      }

      try {
        const response = await authAPI.forgotPassword(email);
        setError('');
        handleSuccess(response?.message || 'If an account exists, a reset link has been sent.', 'Reset requested');
      } catch (err: any) {
        setError(err?.message || 'Unable to process request');
      } finally {
        setIsLoading(false);
      }
      return;
    }

    if (!email.trim()) {
      setError('Email is required');
      setIsLoading(false);
      return;
    }

    if (!password.trim()) {
      setError('Password is required');
      setIsLoading(false);
      return;
    }

    const result = await login(email, password);
    setIsLoading(false);

    if (result.success) {
      handleSuccess('Login successful! Redirecting...', 'Welcome back!');
      setTimeout(() => navigate('/'), 500);
    } else {
      setError(result.error || 'Login failed');
      handleError({ message: result.error || 'Login failed' }, 'Login failed');
    }
  };

  const passwordStrength = getPasswordStrength(password);
  const isSignup = mode === 'signup';

  const panelTitle =
    mode === 'login'
      ? 'Welcome back'
      : mode === 'forgot'
        ? 'Reset password'
        : signupVerificationId
          ? 'Verify your account'
          : 'Create account';

  const panelSubtitle =
    mode === 'forgot'
      ? 'Enter your email to receive recovery instructions'
      : mode === 'signup' && signupVerificationId
        ? 'Enter the 6-digit verification code sent to you'
        : mode === 'signup'
          ? 'Sign up for your Data Portal account'
          : 'Sign in to your Data Portal account';

  const submitLabel = isLoading
    ? 'Processing...'
    : mode === 'forgot'
      ? 'Send Reset Link'
      : mode === 'login'
        ? 'Sign in'
        : signupVerificationId
          ? 'Verify & Create Account'
          : 'Create account';

  const showcasePanel = (
    <div
      className="hidden lg:flex flex-col items-center justify-center p-12 text-center bg-muted/40 dark:bg-card/50"
      style={{
        backgroundImage:
          'linear-gradient(145deg, hsl(221 40% 98%) 0%, hsl(221 65% 96%) 38%, hsl(221 80% 94% / 0.85) 72%, hsl(221 85% 92% / 0.7) 100%)',
      }}
    >
      <div className="max-w-md flex flex-col items-center">
        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl text-blue-600 dark:text-blue-400">
          <Database className="h-12 w-12 stroke-[1.75]" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Enterprise Data Management
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
          Streamline your organization's registration workflows, automated approval queues, and comprehensive analytics across all departments and offices.
        </p>
        <div className="mt-6 flex items-center justify-center gap-2.5">
          {['Secure', 'Fast', 'Reliable'].map((pill) => (
            <span
              key={pill}
              className="rounded-full border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-white/5 px-3.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 shadow-sm"
            >
              {pill}
            </span>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative min-h-[100svh] w-full overflow-x-hidden bg-background text-foreground grid lg:grid-cols-2">
      {/* Discreet top-right theme & language toggles */}
      <div className="fixed right-4 top-4 z-20 flex items-center gap-1.5">
        <LanguageToggle />
        <ThemeToggle />
      </div>

      {/* Left Column: Showcase in Login/Forgot mode, Sign Up form in Sign Up mode */}
      {!isSignup && showcasePanel}

      {/* Form Panel: Renders on the Right for Login/Forgot, and on the Left for Sign Up */}
      <div className="flex items-center justify-center p-6 sm:p-10 w-full animate-in fade-in duration-200">
        <div className="w-full max-w-[360px]">
          {/* Centered Brand Icon + Title */}
          <div className="mb-7 flex flex-col items-center text-center">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Database className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{panelTitle}</h1>
            <p className="mt-1 text-xs text-muted-foreground">{panelSubtitle}</p>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label htmlFor="name" className="block text-xs font-medium text-foreground mb-1.5">
                  Full name
                </label>
                <input
                  id="name"
                  type="text"
                  placeholder="John Doe"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  disabled={!!signupVerificationId}
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:opacity-50"
                />
              </div>
            )}

            <div>
              {mode === 'signup' && (
                <div className="mb-3">
                  <TapPillGlide
                    size="sm"
                    fullWidth
                    value={signupChannel}
                    onChange={(next) => {
                      setSignupChannel(next as 'email' | 'sms');
                      if (next === 'email') setPhoneNumber('');
                      else setEmail('');
                    }}
                    items={[
                      { value: 'email', label: 'Email', icon: <Mail className="h-3.5 w-3.5" /> },
                      { value: 'sms', label: 'Phone', icon: <Phone className="h-3.5 w-3.5" /> },
                    ]}
                  />
                </div>
              )}

              <label htmlFor="email" className="block text-xs font-medium text-foreground mb-1.5">
                {mode === 'signup' && signupChannel === 'sms'
                  ? 'Phone number'
                  : mode === 'login'
                    ? 'Email address'
                    : 'Email address'}
              </label>
              <input
                id="email"
                type={mode === 'signup' && signupChannel === 'sms' ? 'tel' : mode === 'login' ? 'text' : 'email'}
                placeholder={
                  mode === 'signup' && signupChannel === 'sms'
                    ? '+251911234567'
                    : 'name@organization.gov'
                }
                value={mode === 'signup' && signupChannel === 'sms' ? phoneNumber : email}
                onChange={(e) =>
                  mode === 'signup' && signupChannel === 'sms'
                    ? setPhoneNumber(e.target.value)
                    : setEmail(e.target.value)
                }
                required
                disabled={mode === 'signup' && !!signupVerificationId}
                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:opacity-50"
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="password" className="text-xs font-medium text-foreground">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    disabled={mode === 'signup' && !!signupVerificationId}
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 pr-10 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {mode === 'signup' && !signupVerificationId && (
                  <div className="mt-2">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[11px] text-muted-foreground">Password strength</span>
                      <span
                        className={`text-[11px] font-semibold ${
                          passwordStrength.score >= 3
                            ? 'text-success'
                            : passwordStrength.score === 2
                              ? 'text-amber-500'
                              : 'text-destructive'
                        }`}
                      >
                        {passwordStrength.label}
                      </span>
                    </div>
                    <div className="flex h-1 gap-1">
                      {[1, 2, 3, 4].map((bar) => (
                        <div
                          key={bar}
                          className={`flex-1 rounded-full transition-colors ${
                            passwordStrength.score >= bar
                              ? passwordStrength.score >= 3
                                ? 'bg-success'
                                : passwordStrength.score === 2
                                  ? 'bg-amber-500'
                                  : 'bg-destructive'
                              : 'bg-muted'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {mode === 'login' && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-input text-blue-600 focus:ring-blue-600/30"
                />
                <span>Remember me</span>
              </label>
            )}

            {mode === 'signup' && !signupVerificationId && (
              <div>
                <label htmlFor="confirmPassword" className="block text-xs font-medium text-foreground mb-1.5">
                  Confirm password
                </label>
                <div className="relative">
                  <input
                    id="confirmPassword"
                    type={showConfirmPassword ? 'text' : 'password'}
                    placeholder="Confirm your password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 pr-10 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground"
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'signup' && !!signupVerificationId && (
              <div>
                <label htmlFor="signupOtpCode" className="block text-xs font-medium text-foreground mb-1.5">
                  Verification code
                </label>
                <input
                  id="signupOtpCode"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  placeholder="Enter 6-digit code"
                  value={signupOtpCode}
                  onChange={(e) => setSignupOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 text-center text-sm font-bold tracking-[0.25em] placeholder:tracking-normal placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                <div className="mt-1.5 flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      setError('');
                      setIsLoading(true);
                      try {
                        const contact = signupChannel === 'sms' ? phoneNumber.replace(/[\s().-]/g, '') : email;
                        const response = await authAPI.requestSignupOtp(contact, password, name, signupChannel);
                        setSignupVerificationId(Number(response?.verificationId));
                        setSignupOtpCode('');
                        handleSuccess('A new OTP code was sent to your email.', 'OTP Resent');
                      } catch (err: any) {
                        setError(err?.message || 'Could not resend OTP');
                      } finally {
                        setIsLoading(false);
                      }
                    }}
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    Didn't receive it? Resend
                  </button>
                </div>
              </div>
            )}

            <ProgressButton
              type="submit"
              loading={isLoading}
              loadingLabel="Processing..."
              className="h-10 w-full rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-none"
            >
              {submitLabel}
            </ProgressButton>

            {mode === 'forgot' && (
              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to sign in
                </button>
              </div>
            )}
          </form>

          {/* Bottom Sign up / Sign in link */}
          {mode !== 'forgot' && (
            <p className="mt-6 text-center text-xs text-muted-foreground">
              {mode === 'login' ? (
                <>
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    Sign up
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </p>
          )}
        </div>
      </div>

      {/* Right Column: Showcase in Sign Up mode */}
      {isSignup && showcasePanel}
    </div>
  );
};

export default Auth;
