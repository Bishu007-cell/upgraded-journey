import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { authAPI } from '@/services/api';
import AppBackground from '@/components/app-background';
import { Button } from '@/components/ui/button';
import { ProgressButton, SkeletonHandoff, VelocityTilt } from '@/components/motion';

const ResetPassword = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = useMemo(() => searchParams.get('token') || '', [searchParams]);

  const [isChecking, setIsChecking] = useState(true);
  const [isValidToken, setIsValidToken] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const run = async () => {
      if (!token) {
        setIsValidToken(false);
        setIsChecking(false);
        return;
      }

      try {
        const response = await authAPI.validateResetToken(token);
        setIsValidToken(!!response?.valid);
      } catch {
        setIsValidToken(false);
      } finally {
        setIsChecking(false);
      }
    };

    run();
  }, [token]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (password.length < 6) {
      setError('Password must be at least 6 characters long');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await authAPI.resetPassword(token, password);
      setSuccess(response?.message || 'Password reset successful. Redirecting to sign in...');
      setTimeout(() => navigate('/auth'), 1200);
    } catch (err: any) {
      setError(err?.message || 'Unable to reset password');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100svh] flex items-center justify-center p-4 relative overflow-hidden bg-background">
      <AppBackground className="absolute inset-0" />
      <VelocityTilt maxTilt={4} className="w-full max-w-md relative z-10 surface-panel shadow-2xl p-8">
        <div className="mb-6">
          <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary border border-primary/15">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Reset Password</h1>
          <p className="text-sm text-muted-foreground mt-1">Set a new password for your account.</p>
        </div>

        <SkeletonHandoff
          loading={isChecking}
          skeleton={
            <div className="space-y-3 py-2">
              <div className="h-10 rounded-xl bg-muted animate-pulse" />
              <div className="h-10 rounded-xl bg-muted animate-pulse" />
              <div className="h-11 rounded-xl bg-muted animate-pulse" />
            </div>
          }
        >
          {!isValidToken ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                This reset link is invalid or has expired.
              </div>
              <Button
                type="button"
                onClick={() => navigate('/auth')}
                className="w-full"
                size="lg"
              >
                Back to Sign In
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
                  {error}
                </div>
              )}
              {success && (
                <div className="rounded-xl border border-success/30 bg-success/10 px-4 py-2.5 text-sm text-success">
                  {success}
                </div>
              )}

              <div>
                <label className="form-label">New Password</label>
                <div className="relative">
                  <div className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="form-input pl-10"
                    placeholder="Enter new password"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="form-label">Confirm Password</label>
                <div className="relative">
                  <div className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="form-input pl-10"
                    placeholder="Confirm new password"
                    required
                  />
                </div>
              </div>

              <ProgressButton
                type="submit"
                loading={isSubmitting}
                loadingLabel="Updating..."
                className="w-full"
                size="lg"
              >
                Update Password
              </ProgressButton>
            </form>
          )}
        </SkeletonHandoff>
      </VelocityTilt>
    </div>
  );
};

export default ResetPassword;
