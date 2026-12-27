import { randomBytes } from 'crypto';
import { md, pki } from 'node-forge';

export interface TestCertificate {
  key: string;
  cert: string;
}

/** Makes a certificate for tests, signed by `issuer` or by itself. */
export function issueCertificate(
  name: string,
  issuer?: TestCertificate,
): TestCertificate {
  const keys = pki.rsa.generateKeyPair(2048);
  const certificate = pki.createCertificate();
  certificate.publicKey = keys.publicKey;
  // Not `00` first: with another `00` after it, Node.js rejects the certificate.
  certificate.serialNumber = `01${randomBytes(8).toString('hex')}`;
  certificate.validity.notBefore = new Date(Date.now() - 3600_000);
  certificate.validity.notAfter = new Date(Date.now() + 3600_000);
  certificate.setSubject([{ name: 'commonName', value: name }]);
  certificate.setIssuer(
    issuer
      ? pki.certificateFromPem(issuer.cert).subject.attributes
      : certificate.subject.attributes,
  );
  if (!issuer) {
    certificate.setExtensions([{ name: 'basicConstraints', cA: true }]);
  }
  certificate.sign(
    issuer ? pki.privateKeyFromPem(issuer.key) : keys.privateKey,
    md.sha256.create(),
  );
  return {
    key: pki.privateKeyToPem(keys.privateKey),
    cert: pki.certificateToPem(certificate),
  };
}
