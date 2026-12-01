import { Form } from 'react-bootstrap';
import { LANGUAGES, useT, type Lang } from '../i18n';

export function LanguageSelect({ size = 'sm', width = 120 }: { size?: 'sm' | 'lg'; width?: number }) {
  const { lang, setLang, t } = useT();
  return (
    <Form.Select
      size={size}
      aria-label={t('lang.label')}
      value={lang}
      onChange={(e) => setLang(e.currentTarget.value as Lang)}
      style={{ width }}
    >
      {(Object.keys(LANGUAGES) as Lang[]).map((l) => (
        <option key={l} value={l}>{t(`lang.${l}`)}</option>
      ))}
    </Form.Select>
  );
}
