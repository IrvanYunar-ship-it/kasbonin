import { AppLogo, AvatarSquircle, Badge, ClayButton, ClayCard, Modal } from '../../components/ui';
import { APP_DESCRIPTION, APP_VERSION, DEVELOPER_TEAM } from './settingsUtils';

export interface AboutAppModalProps {
  open: boolean;
  onClose: () => void;
}

export function AboutAppModal({ open, onClose }: AboutAppModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      hideCloseButton
      footer={
        <ClayButton variant="primary" size="md" fullWidth onClick={onClose}>
          Tutup
        </ClayButton>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3.5">
          <AppLogo size="md" />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                className="m-0 text-base font-extrabold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Kasbonin
              </h2>
              <Badge variant="brand" label={APP_VERSION} />
            </div>
            <p className="m-0 mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {APP_DESCRIPTION}
            </p>
          </div>
        </div>

        <ClayCard variant="subtle" padding="sm" className="flex flex-col gap-2.5">
          <div
            className="text-[11px] font-extrabold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            Tim Pengembang · Kelompok 2 RPL
          </div>

          <ul className="m-0 p-0 list-none flex flex-col gap-2">
            {DEVELOPER_TEAM.map((member) => (
              <li key={member.name} className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AvatarSquircle name={member.name} tone={member.tone} size="xs" />
                  <span
                    className="text-xs font-semibold truncate"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {member.name}
                  </span>
                </div>

                {member.role ? <Badge variant="brand" label={member.role} /> : null}
              </li>
            ))}
          </ul>
        </ClayCard>
      </div>
    </Modal>
  );
}
