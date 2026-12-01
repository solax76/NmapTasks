import { useT } from '../i18n';
import { APP_NAME, APP_VERSION } from '../appInfo';

/** Notice required by the Nmap Public Source License (Section 6, External Deployment). */
export function NmapCredit({ className = '' }: { className?: string }) {
  const { t } = useT();
  return (
    <div className={`small text-body-secondary ${className}`}>
      {t('credit.nmap')}{' '}
      <a href="https://nmap.org/" target="_blank" rel="noopener noreferrer">https://nmap.org/</a>
      <span className="ms-2">· {APP_NAME} v{APP_VERSION}</span>
    </div>
  );
}
