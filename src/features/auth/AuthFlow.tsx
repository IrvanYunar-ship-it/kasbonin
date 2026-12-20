import type { AuthLoginResponse } from '../../types/api';
import { AuthScreen } from './AuthScreen';

export interface AuthFlowProps {
  onAuthenticated: (result: AuthLoginResponse) => void | Promise<void>;
}

export function AuthFlow({ onAuthenticated }: AuthFlowProps) {
  return <AuthScreen onLoginSuccess={onAuthenticated} />;
}
