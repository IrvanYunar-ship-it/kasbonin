import type { ReactNode } from 'react';
import { MoreVertical, PlusSquare, Share, Smartphone } from 'lucide-react';
import { ClayButton, ClayCard, Modal } from '../../components/ui';
import type { PwaPlatform } from '../../hooks';

export interface InstallGuideModalProps {
  open: boolean;
  onClose: () => void;
  platform: PwaPlatform;
  isSafariIos: boolean;
}

interface GuideStep {
  number: number;
  title: string;
  description: string;
  icon: ReactNode;
}

function getGuideContent(platform: PwaPlatform, isSafariIos: boolean): {
  subtitle: string;
  notice?: string;
  steps: GuideStep[];
} {
  if (platform === 'ios') {
    return {
      subtitle: 'Tambahkan Kasbonin ke layar utama iPhone/iPad dalam 2 langkah:',
      notice: !isSafariIos
        ? 'Pintasan layar utama iOS hanya tersedia melalui browser Safari. Buka halaman ini di Safari terlebih dahulu.'
        : undefined,
      steps: [
        {
          number: 1,
          title: 'Ketuk ikon Bagikan',
          description: 'Pilih tombol kotak dengan panah ke atas di bilah bawah atau atas Safari.',
          icon: <Share className="w-4 h-4" />,
        },
        {
          number: 2,
          title: 'Pilih Tambah ke Layar Utama',
          description: 'Gulir menu ke bawah, ketuk "Tambah ke Layar Utama", lalu tekan "Tambah".',
          icon: <PlusSquare className="w-4 h-4" />,
        },
      ],
    };
  }

  if (platform === 'android') {
    return {
      subtitle: 'Tambahkan Kasbonin ke layar utama HP Android dalam 2 langkah:',
      steps: [
        {
          number: 1,
          title: 'Buka menu browser',
          description: 'Ketuk ikon titik tiga di pojok kanan atas browser.',
          icon: <MoreVertical className="w-4 h-4" />,
        },
        {
          number: 2,
          title: 'Pilih Instal aplikasi',
          description: 'Ketuk "Instal aplikasi" atau "Tambahkan ke layar utama", lalu konfirmasi.',
          icon: <Smartphone className="w-4 h-4" />,
        },
      ],
    };
  }

  return {
    subtitle: 'Pasang Kasbonin di perangkat Anda dalam 2 langkah:',
    steps: [
      {
        number: 1,
        title: 'Buka menu atau bilah alamat',
        description: 'Klik ikon instal di bilah alamat atau buka menu titik tiga di pojok kanan atas.',
        icon: <MoreVertical className="w-4 h-4" />,
      },
      {
        number: 2,
        title: 'Pilih Instal aplikasi',
        description: 'Klik "Instal Kasbonin" atau "Buat pintasan", lalu konfirmasi pemasangan.',
        icon: <Smartphone className="w-4 h-4" />,
      },
    ],
  };
}

export function InstallGuideModal({
  open,
  onClose,
  platform,
  isSafariIos,
}: InstallGuideModalProps) {
  const content = getGuideContent(platform, isSafariIos);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pintasan Layar Utama"
      subtitle={content.subtitle}
      footer={
        <ClayButton variant="primary" size="md" fullWidth onClick={onClose}>
          Mengerti
        </ClayButton>
      }
    >
      <div className="flex flex-col gap-2.5">
        {content.notice ? (
          <ClayCard
            variant="subtle"
            padding="sm"
            className="text-xs leading-relaxed"
            style={{
              background: 'var(--debt-tint)',
              border: '1px solid var(--debt-border)',
              color: 'var(--debt)',
            }}
          >
            {content.notice}
          </ClayCard>
        ) : null}

        {content.steps.map((step) => (
          <ClayCard key={step.number} variant="subtle" padding="sm">
            <div className="flex items-start gap-3">
              <span
                className="w-9 h-9 rounded-[12px] inline-flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--primary-tint)',
                  color: 'var(--primary)',
                }}
              >
                {step.icon}
              </span>
              <div className="min-w-0 flex-1">
                <div
                  className="text-xs font-extrabold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {`${step.number}. ${step.title}`}
                </div>
                <p
                  className="m-0 mt-0.5 text-xs leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {step.description}
                </p>
              </div>
            </div>
          </ClayCard>
        ))}
      </div>
    </Modal>
  );
}
