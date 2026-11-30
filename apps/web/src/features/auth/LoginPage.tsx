import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Compass, Lock, Mail } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { ApiRequestError, api } from '../../lib/api';
import { Button, Card, Input, Label } from '../../components/ui/primitives';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('superadmin@orvexa.in');
  const [password, setPassword] = useState('OrvexaAdmin!2026');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotMessage(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setForgotMessage(null);
    if (!email.trim()) {
      setError('Enter your email address first to request a reset.');
      return;
    }
    try {
      const res = await api.post<{ message: string }>('/auth/forgot-password', {
        email: email.trim(),
      });
      setForgotMessage(res.message);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Could not submit reset request.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-blue-700 text-white">
            <Compass className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            ORVEXA Architect
          </h1>
          <p className="text-sm text-slate-600">
            Residential Architectural Planning, Setback Validation & 2D CAD Studio
          </p>
        </div>

        <Card className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="login-email">Email Address</Label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                <Input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9"
                  placeholder="superadmin@orvexa.in"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="login-password">Password</Label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
                <Input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9"
                  placeholder="Enter password"
                />
              </div>
            </div>

            {error && (
              <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5">
                {error}
              </div>
            )}

            {forgotMessage && (
              <div className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-md p-2.5">
                {forgotMessage}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Signing in...' : 'Sign in to Workspace'}
            </Button>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={handleForgotPassword}
                className="text-xs text-blue-700 hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmail('admin1@orvexa.in');
                  setPassword('OrvexaPlan!2026');
                }}
                className="text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Use Admin 1 credentials
              </button>
            </div>
          </form>
        </Card>

        <div className="text-xs text-slate-500 text-center space-y-1">
          <div>ORVEXA Technologies · Tamil Nadu Residential Planning Suite</div>
          <div className="font-mono text-[11px] text-slate-500">
            Super Admin: superadmin@orvexa.in · Admin 1–5: admin1@orvexa.in
          </div>
        </div>
      </div>
    </div>
  );
}
