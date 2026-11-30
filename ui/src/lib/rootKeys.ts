import type { RootKey } from '../types';

export const emptyRootKey = (root: RootKey): boolean =>
  root.spec.configured === false && !root.status?.cryptoState;

export type ConfigRow = { label: string; value: string; copy?: boolean };
export type ConfigGroup = { title: string; rows: ConfigRow[] };

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined;

const required = (label: string, value: unknown, copy = false): ConfigRow => {
  const shown = text(value);
  return { label, value: shown ?? '-', copy: copy && Boolean(shown) };
};

const optional = (label: string, value: unknown, copy = false): ConfigRow[] =>
  text(value) ? [required(label, value, copy)] : [];

const credentialsRow = (secretRef: { name?: unknown } | undefined): ConfigRow => {
  const secret = text(secretRef?.name);
  return { label: 'Credentials', value: secret ? `Stored in Secret ${secret}` : '-' };
};

const awsAuthConfig = (auth: Record<string, any> | undefined): ConfigGroup => {
  if (auth?.method === 'WebIdentity') {
    const webIdentity = auth.webIdentity;
    return {
      title: 'Identity provider (OIDC)',
      rows: [
        required('Auth method', auth.method),
        required('Role ARN', webIdentity?.roleArn, true),
        required('Token URL', webIdentity?.tokenEndpoint, true),
        ...optional('Scope', webIdentity?.scope),
        ...optional('Audience', webIdentity?.audience),
        credentialsRow(webIdentity?.secretRef)
      ]
    };
  }
  const accessKey = auth?.accessKey;
  return {
    title: 'Access key',
    rows: [
      required('Auth method', auth?.method),
      required('Role ARN', accessKey?.roleArn, true),
      credentialsRow(accessKey?.secretRef)
    ]
  };
};

export const rootKeyConfig = (root: RootKey): ConfigGroup[] => {
  const spec = root.spec as Record<string, any>;
  if (root.kind === 'AWSRootKey') {
    return [
      {
        title: 'KMS',
        rows: [
          required('Region', spec.region),
          required('Key URI', spec.keyUri, true),
          ...optional('Endpoint URL', spec.endpointUrl, true)
        ]
      },
      awsAuthConfig(spec.auth)
    ];
  }
  if (root.kind === 'AzureRootKey') {
    return [
      {
        title: 'Key Vault',
        rows: [
          required('Vault URL', spec.vaultUrl, true),
          required('Key name', spec.keyName),
          ...optional('Key version', spec.keyVersion)
        ]
      },
      {
        title: 'Federated Identity',
        rows: [
          required('Azure tenant ID', spec.federatedIdentity?.tenantId, true),
          required('Client ID', spec.federatedIdentity?.clientId, true)
        ]
      }
    ];
  }
  if (root.kind === 'OpenBaoRootKey') {
    return [
      {
        title: 'Transit Engine',
        rows: [
          required('Server address', spec.serverAddress, true),
          required('Engine path', spec.enginePath),
          required('Key name', spec.keyName)
        ]
      },
      {
        title: 'mTLS Cert Auth',
        rows: [
          required('Auth mount path', spec.certAuth?.authMountPath),
          required('Role name', spec.certAuth?.roleName)
        ]
      }
    ];
  }
  return [];
};
