import { useState } from 'react';
import type { WarungProfile } from '../../types/api';
import { AuthScreen } from './AuthScreen';
import { RecoveryCodeScreen } from './RecoveryCodeScreen';
import { ResetPasswordScreen } from './ResetPasswordScreen';
import type { AuthTab } from './validation';

type AuthStep = 'auth' | 'recovery' | 'reset';

export interface AuthFlowProps {
  onAuthenticated: (warung: WarungProfile) => void | Promise<void>;
}

export function AuthFlow({ onAuthenticated }: AuthFlowProps) {
  const [step, setStep] = useState<AuthStep>('auth');
  const [authTab, setAuthTab] = useState<AuthTab>('login');
  const [prefillNamaWarung, setPrefillNamaWarung] = useState('');
  const [pendingWarung, setPendingWarung] = useState<WarungProfile | null>(null);
  const [recoveryCode, setRecoveryCode] = useState('');

  if (step === 'recovery' && pendingWarung && recoveryCode) {
    return (
      <RecoveryCodeScreen
        recoveryCode={recoveryCode}
        namaWarung={pendingWarung.namaWarung}
        onContinue={() => onAuthenticated(pendingWarung)}
      />
    );
  }

  if (step === 'reset') {
    return (
      <ResetPasswordScreen
        initialNamaWarung={prefillNamaWarung}
        onBack={() => {
          setAuthTab('login');
          setStep('auth');
        }}
        onResetSuccess={(namaWarung) => {
          setPrefillNamaWarung(namaWarung);
          setAuthTab('login');
          setStep('auth');
        }}
      />
    );
  }

  return (
    <AuthScreen
      initialTab={authTab}
      initialNamaWarung={prefillNamaWarung}
      onLoginSuccess={onAuthenticated}
      onRegisterSuccess={(warung, code) => {
        setPendingWarung(warung);
        setRecoveryCode(code);
        setStep('recovery');
      }}
      onForgotPassword={(namaWarung) => {
        setPrefillNamaWarung(namaWarung);
        setStep('reset');
      }}
    />
  );
}
