import { useState } from 'react';
import { Alert, Badge, Button, Card, Col, Form, Row } from 'react-bootstrap';
import { useQueryClient } from '@tanstack/react-query';
import { IconRefresh } from '@tabler/icons-react';
import { api } from '../api/client';
import { notifyError, notifyOk, useCapabilities } from '../api/hooks';
import type { Capabilities } from '../api/types';
import { fmtDate } from '../components/common';
import { LanguageSelect } from '../components/LanguageSelect';
import { useT } from '../i18n';

export function SettingsPage() {
  const caps = useCapabilities();
  const qc = useQueryClient();
  const { t } = useT();
  const [refreshing, setRefreshing] = useState(false);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });

  const refresh = async () => {
    setRefreshing(true);
    try {
      qc.setQueryData(['capabilities'], await api<Capabilities>('/meta/capabilities/refresh', { body: {} }));
      ['options', 'scripts', 'profiles'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      notifyOk(t('settings.refreshed'));
    } catch (e) {
      notifyError(e);
    } finally {
      setRefreshing(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.newPassword !== pw.confirm) return notifyError(new Error(t('settings.pwMismatch')));
    try {
      await api('/auth/password', { body: { currentPassword: pw.currentPassword, newPassword: pw.newPassword } });
      setPw({ currentPassword: '', newPassword: '', confirm: '' });
      notifyOk(t('settings.pwUpdated'));
    } catch (err) {
      notifyError(err);
    }
  };

  const c = caps.data;
  return (
    <>
      <h2 className="mb-3">{t('settings.title')}</h2>
      <Card body className="mb-3">
        <div className="d-flex align-items-center gap-3">
          <strong>{t('settings.language')}</strong>
          <LanguageSelect width={160} />
        </div>
      </Card>
      <Row className="g-3">
        <Col md={6}>
          <Card className="h-100">
            <Card.Header className="d-flex justify-content-between align-items-center">
              <h5 className="mb-0">{t('settings.nmap')}</h5>
              <Button size="sm" variant="outline-primary" className="d-flex align-items-center gap-1" disabled={refreshing} onClick={refresh}>
                <IconRefresh size={14} /> {t('settings.redetect')}
              </Button>
            </Card.Header>
            {c && (
              <Card.Body>
                <p className="mb-2"><strong>{t('settings.version')}</strong> {c.version ?? t('settings.unknown')} <span className="small-muted">({c.path})</span></p>
                <p className="mb-2"><strong>{t('settings.scripts')}</strong> {c.scriptCount}</p>
                <p className="mb-2">
                  <strong>{t('settings.privileges')}</strong>{' '}
                  {c.privileged ? <Badge bg="success">{t('settings.active')}</Badge> : <Badge bg="danger">{t('settings.unavailable')}</Badge>}
                </p>
                {!c.privileged && <Alert variant="warning" className="small">{c.privilegeError}</Alert>}
                {c.unavailableOptions.length > 0 && (
                  <p className="mb-2"><strong>{t('settings.unsupported')}</strong> {c.unavailableOptions.join(', ')}</p>
                )}
                <pre className="code-block bg-body-tertiary border rounded p-2">{c.versionText}</pre>
                <div className="small-muted">{t('settings.detectedAt', { date: fmtDate(c.detectedAt) })}</div>
              </Card.Body>
            )}
          </Card>
        </Col>
        <Col md={6}>
          <Card className="h-100">
            <Card.Header as="h5">{t('settings.password')}</Card.Header>
            <Card.Body as="form" onSubmit={changePassword}>
              <Form.Group className="mb-3" controlId="cur-pw">
                <Form.Label>{t('settings.currentPw')}</Form.Label>
                <Form.Control type="password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.currentTarget.value })} autoComplete="current-password" />
              </Form.Group>
              <Form.Group className="mb-3" controlId="new-pw">
                <Form.Label>{t('settings.newPw')}</Form.Label>
                <Form.Control type="password" required minLength={8} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.currentTarget.value })} autoComplete="new-password" />
                <Form.Text>{t('settings.minChars')}</Form.Text>
              </Form.Group>
              <Form.Group className="mb-3" controlId="confirm-pw">
                <Form.Label>{t('settings.confirmPw')}</Form.Label>
                <Form.Control type="password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.currentTarget.value })} autoComplete="new-password" />
              </Form.Group>
              <Button type="submit">{t('settings.updatePw')}</Button>
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </>
  );
}
