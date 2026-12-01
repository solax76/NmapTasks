import { describe, expect, it } from 'vitest';
import { tcpOnlyPorts, validatePorts, validateTargets, ValidationError } from '../src/nmap/validate.js';

describe('validateTargets', () => {
  it('accepts IPs, CIDR, ranges, hostnames and IPv6', () => {
    expect(validateTargets('192.168.1.1, 10.0.0.0/24\n10.0.0.1-50 scanme.nmap.org ::1 fe80::/120', 16)).toHaveLength(6);
    expect(validateTargets('10.0.0-3.1-254', 16)).toEqual(['10.0.0-3.1-254']);
  });
  it.each([
    '-iL /etc/passwd',
    '--script=evil',
    '10.0.0.1&rm',
    'a|b',
    '$(id)',
    '`id`',
    '10.0.0.256',
    '10.0.0.0/8',
    'host/24',
    '1.2.3',
    '',
  ])('rejects %j', (t) => {
    expect(() => validateTargets(t, 16)).toThrow(ValidationError);
  });
});

describe('validatePorts', () => {
  it('accepts valid specifications', () => {
    expect(validatePorts('22, 80,443,1000-2000')).toBe('22,80,443,1000-2000');
    expect(validatePorts('U:53,T:21-25,80')).toBe('U:53,T:21-25,80');
    expect(validatePorts('-')).toBe('1-65535');
  });
  it.each(['70000', '80-22', 'abc', '22;id', '-oN /tmp/x', 'X:22'])('rejects %j', (p) => {
    expect(() => validatePorts(p)).toThrow(ValidationError);
  });
  it('extracts the TCP ports only', () => {
    expect(tcpOnlyPorts('T:1-100,U:53,161')).toBe('1-100');
    expect(tcpOnlyPorts('22,U:53,T:80')).toBe('22,80');
  });
});
