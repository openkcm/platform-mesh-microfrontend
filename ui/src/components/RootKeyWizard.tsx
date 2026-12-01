import { useState, type ReactNode } from 'react';
import { Bar, Button, Dialog, Icon } from '@ui5/webcomponents-react';
import '@ui5/webcomponents-icons/dist/accept.js';
import '@ui5/webcomponents-icons/dist/badge.js';
import '@ui5/webcomponents-icons/dist/key.js';
import type { RootKey } from '../types';
import type { AWSRootKeyAuth, CreateAWSRootKeyInput } from '../lib/kcp';
import { NAME_HINT, RFC_1123 } from '../lib/names';
import { FormField } from './FormField';
import { ProviderIcon } from './ProviderIcon';

export type AwsRootKeyValues = Omit<CreateAWSRootKeyInput, 'namespace' | 'tenantNameRef'>;

type Method = AWSRootKeyAuth['method'];

interface FormValues {
  name: string;
  keyUri: string;
  region: string;
  roleArn: string;
  accessKeyId: string;
  secretAccessKey: string;
  tokenEndpoint: string;
  clientId: string;
  clientSecret: string;
  scope: string;
  audience: string;
}

const EMPTY_VALUES: FormValues = {
  name: '', keyUri: '', region: '', roleArn: '', accessKeyId: '', secretAccessKey: '',
  tokenEndpoint: '', clientId: '', clientSecret: '', scope: '', audience: ''
};

const STEPS = [
  { title: 'Provider', hint: 'Where the key lives' },
  { title: 'Method', hint: 'How OpenKCM signs in' },
  { title: 'Key', hint: 'KMS key and region' },
  { title: 'Credentials', hint: 'Access key and role' },
  { title: 'Review', hint: 'Check and create' }
];
const PROVIDER_STEP = 0;
const METHOD_STEP = 1;
const KEY_STEP = 2;
const CREDENTIALS_STEP = 3;
const REVIEW_STEP = 4;

const PROVIDERS: { kind: RootKey['kind']; name: string; product: string }[] = [
  { kind: 'AWSRootKey', name: 'AWS', product: 'AWS KMS' },
  { kind: 'AzureRootKey', name: 'Azure', product: 'Azure Key Vault' },
  { kind: 'GCPRootKey', name: 'GCP', product: 'Cloud KMS' },
  { kind: 'HSMRootKey', name: 'HSM', product: 'Hardware module' },
  { kind: 'VaultRootKey', name: 'Vault', product: 'Transit engine' },
  { kind: 'OpenBaoRootKey', name: 'OpenBao', product: 'Transit engine' }
];
const AVAILABLE_PROVIDER: RootKey['kind'] = 'AWSRootKey';

const METHODS: { id: Method; name: string; icon: string; fields: string; credentials: string }[] = [
  {
    id: 'AccessKey',
    name: 'Static secret',
    icon: 'key',
    fields: 'Access key ID, secret access key and role ARN',
    credentials: 'Access key and role'
  },
  {
    id: 'WebIdentity',
    name: 'Identity provider (OIDC)',
    icon: 'badge',
    fields: 'Token URL, client ID and secret, role ARN',
    credentials: 'Identity provider and role'
  }
];
const methodOf = (id: Method) => METHODS.find((method) => method.id === id) ?? METHODS[0];

const NOT_IMPLEMENTED = 'Not implemented';
const SECRET_MASK = '••••••••••••';
const TAKEN_HINT = 'This name is taken.';
const ARN_REGION_PART = 3;

const HTTPS_HINT = 'Use an https address.';

const arnRegion = (arn: string): string => arn.trim().split(':')[ARN_REGION_PART] ?? '';

const httpsUrl = (value: string): boolean => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

const trimmed = (values: FormValues): FormValues =>
  Object.fromEntries(Object.entries(values).map(([field, value]) => [field, value.trim()])) as FormValues;

const authOf = (method: Method, v: FormValues): AWSRootKeyAuth =>
  method === 'AccessKey'
    ? { method, roleArn: v.roleArn, accessKeyId: v.accessKeyId, secretAccessKey: v.secretAccessKey }
    : {
        method,
        roleArn: v.roleArn,
        tokenEndpoint: v.tokenEndpoint,
        clientId: v.clientId,
        clientSecret: v.clientSecret,
        scope: v.scope || undefined,
        audience: v.audience || undefined
      };

const credentialsReady = (method: Method, v: FormValues): boolean =>
  method === 'AccessKey'
    ? Boolean(v.roleArn && v.accessKeyId && v.secretAccessKey)
    : Boolean(v.roleArn && httpsUrl(v.tokenEndpoint) && v.clientId && v.clientSecret);

const Choice = ({
  group,
  title,
  detail,
  icon,
  checked,
  available,
  onSelect
}: {
  group: string;
  title: string;
  detail: string;
  icon: ReactNode;
  checked: boolean;
  available: boolean;
  onSelect?: () => void;
}) => (
  <label className={`rk-choice${checked ? ' rk-choice-selected' : ''}${available ? '' : ' rk-choice-off'}`}>
    <span className="rk-choice-top">
      <span className="rk-choice-icon">{icon}</span>
      <input
        type="radio"
        name={group}
        checked={checked}
        disabled={!available}
        onChange={() => onSelect?.()}
        aria-label={available ? title : `${title}, ${NOT_IMPLEMENTED.toLowerCase()}`}
      />
    </span>
    <span className="rk-choice-title">{title}</span>
    <span className="rk-choice-detail">{detail}</span>
    <span className="rk-choice-state">{available ? '' : NOT_IMPLEMENTED}</span>
  </label>
);

const StepHeader = ({ title, subtitle }: { title: string; subtitle?: string }) => (
  <div className="rk-step-header">
    <h3>{title}</h3>
    {subtitle && <p>{subtitle}</p>}
  </div>
);

export const RootKeyWizard = ({
  busy,
  takenNames,
  onCancel,
  onCreate
}: {
  busy: boolean;
  takenNames: string[];
  onCancel: () => void;
  onCreate: (values: AwsRootKeyValues) => Promise<boolean>;
}) => {
  const [step, setStep] = useState(PROVIDER_STEP);
  const [method, setMethod] = useState<Method>('AccessKey');
  const [values, setValues] = useState(EMPTY_VALUES);
  const [regionEdited, setRegionEdited] = useState(false);

  const set = (field: keyof FormValues) => (value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  const setKeyUri = (keyUri: string) =>
    setValues((current) => ({ ...current, keyUri, region: regionEdited ? current.region : arnRegion(keyUri) }));

  const setRegion = (region: string) => {
    setRegionEdited(true);
    set('region')(region);
  };

  const clean = trimmed(values);
  const nameTaken = takenNames.includes(clean.name);
  const stepReady = [
    true,
    true,
    RFC_1123.test(clean.name) && !nameTaken && Boolean(clean.keyUri && clean.region),
    credentialsReady(method, clean),
    true
  ];
  const tokenUrlInvalid = clean.tokenEndpoint !== '' && !httpsUrl(clean.tokenEndpoint);

  const create = async () => {
    const created = await onCreate({
      name: clean.name,
      keyUri: clean.keyUri,
      region: clean.region,
      auth: authOf(method, clean)
    });
    if (!created) {
      setValues((current) => ({ ...current, accessKeyId: '', secretAccessKey: '', clientSecret: '' }));
      setStep(CREDENTIALS_STEP);
    }
  };

  const stepSummary = (index: number): string => {
    if (index === CREDENTIALS_STEP) return methodOf(method).credentials;
    if (index >= step) return STEPS[index].hint;
    if (index === PROVIDER_STEP) return 'AWS';
    if (index === METHOD_STEP) return methodOf(method).name;
    if (index === KEY_STEP) return clean.region;
    return STEPS[index].hint;
  };

  const last = step === REVIEW_STEP;

  return (
    <Dialog
      open
      className="rk-wizard"
      headerText="Add Root Key"
      onClose={onCancel}
      footer={
        <Bar
          design="Footer"
          endContent={
            <>
              <Button design="Transparent" onClick={onCancel}>
                Cancel
              </Button>
              {step > PROVIDER_STEP && (
                <Button disabled={busy} onClick={() => setStep(step - 1)}>
                  Back
                </Button>
              )}
              <Button
                design="Emphasized"
                disabled={busy || !stepReady[step]}
                onClick={last ? create : () => setStep(step + 1)}
              >
                {last ? (busy ? 'Creating…' : 'Create root key') : 'Next'}
              </Button>
            </>
          }
        />
      }
    >
      <div className="rk-wizard-layout">
        <ol className="rk-steps">
          {STEPS.map((item, index) => (
            <li
              key={item.title}
              className={index < step ? 'rk-step-done' : index === step ? 'rk-step-current' : undefined}
              aria-current={index === step ? 'step' : undefined}
            >
              <span className="rk-step-dot" aria-hidden="true">
                {index < step ? <Icon name="accept" /> : index + 1}
              </span>
              <span className="rk-step-text">
                <span className="rk-step-title">{item.title}</span>
                <span className="rk-step-hint">{stepSummary(index)}</span>
              </span>
            </li>
          ))}
        </ol>

        <div className="rk-step-body">
          <span className="rk-step-count">
            Step {step + 1} of {STEPS.length}
          </span>

          {step === PROVIDER_STEP && (
            <>
              <StepHeader title="Choose where the root key lives" />
              <div className="rk-choices rk-choices-3">
                {PROVIDERS.map((provider) => (
                  <Choice
                    key={provider.kind}
                    group="rk-provider"
                    title={provider.name}
                    detail={provider.product}
                    icon={<ProviderIcon kind={provider.kind} size="M" />}
                    checked={provider.kind === AVAILABLE_PROVIDER}
                    available={provider.kind === AVAILABLE_PROVIDER}
                  />
                ))}
              </div>
            </>
          )}

          {step === METHOD_STEP && (
            <>
              <StepHeader title="Authentication method" subtitle="How OpenKCM signs in to your AWS account." />
              <div className="rk-choices rk-choices-2">
                {METHODS.map((item) => (
                  <Choice
                    key={item.id}
                    group="rk-method"
                    title={item.name}
                    detail={item.fields}
                    icon={<Icon name={item.icon} />}
                    checked={item.id === method}
                    available
                    onSelect={() => setMethod(item.id)}
                  />
                ))}
              </div>
            </>
          )}

          {step === KEY_STEP && (
            <>
              <StepHeader title="Your AWS KMS key" subtitle="Tell OpenKCM which key in your AWS account to use." />
              <div className="rk-fields">
                <FormField
                  id="rk-name"
                  label="Name"
                  required
                  hint={nameTaken ? TAKEN_HINT : NAME_HINT}
                  placeholder="aws-prod-eu"
                  value={values.name}
                  onChange={set('name')}
                />
                <FormField
                  id="rk-key-uri"
                  label="Key URI"
                  required
                  monospace
                  hint="ARN of the KMS key."
                  placeholder="arn:aws:kms:eu-central-1:123456789012:key/..."
                  value={values.keyUri}
                  onChange={setKeyUri}
                />
                <FormField
                  id="rk-region"
                  label="Region"
                  required
                  hint={regionEdited ? undefined : 'Read from the key URI.'}
                  placeholder="eu-central-1"
                  value={values.region}
                  onChange={setRegion}
                />
              </div>
            </>
          )}

          {step === CREDENTIALS_STEP && method === 'AccessKey' && (
            <>
              <StepHeader
                title="Give OpenKCM access to the key"
                subtitle="Set up access in your AWS account, then enter it here."
              />
              <div className="rk-columns">
                <section className="rk-card">
                  <h4>In your AWS account</h4>
                  <ul>
                    <li>An IAM role that may encrypt, decrypt and describe with this key.</li>
                    <li>An IAM user with an access key that may only assume this role.</li>
                  </ul>
                </section>
                <section className="rk-card rk-fields">
                  <h4>{methodOf(method).name}</h4>
                  <FormField
                    id="rk-role-arn"
                    label="Role ARN"
                    required
                    monospace
                    placeholder="arn:aws:iam::123456789012:role/..."
                    value={values.roleArn}
                    onChange={set('roleArn')}
                  />
                  <FormField
                    id="rk-access-key-id"
                    label="Access key ID"
                    required
                    monospace
                    placeholder="AKIA..."
                    value={values.accessKeyId}
                    onChange={set('accessKeyId')}
                  />
                  <FormField
                    id="rk-secret-access-key"
                    label="Secret access key"
                    required
                    password
                    value={values.secretAccessKey}
                    onChange={set('secretAccessKey')}
                  />
                </section>
              </div>
            </>
          )}

          {step === CREDENTIALS_STEP && method === 'WebIdentity' && (
            <>
              <StepHeader
                title="Give OpenKCM access to the key"
                subtitle="Set up access in your identity provider and AWS account, then enter it here."
              />
              <div className="rk-columns">
                <section className="rk-card">
                  <h4>Before you start</h4>
                  <p className="rk-card-group">In your identity provider</p>
                  <ul>
                    <li>An application for OpenKCM that may get tokens with client credentials.</li>
                  </ul>
                  <p className="rk-card-group">In your AWS account</p>
                  <ul>
                    <li>An identity provider for your issuer URL and audience.</li>
                    <li>An IAM role that trusts it and may encrypt, decrypt and describe with this key.</li>
                  </ul>
                </section>
                <section className="rk-card rk-fields">
                  <h4>{methodOf(method).name}</h4>
                  <FormField
                    id="rk-role-arn"
                    label="Role ARN"
                    required
                    monospace
                    placeholder="arn:aws:iam::123456789012:role/..."
                    value={values.roleArn}
                    onChange={set('roleArn')}
                  />
                  <FormField
                    id="rk-token-url"
                    label="Token URL"
                    required
                    monospace
                    hint={tokenUrlInvalid ? HTTPS_HINT : 'Token endpoint of your identity provider.'}
                    placeholder="https://login.example.com/oauth2/token"
                    value={values.tokenEndpoint}
                    onChange={set('tokenEndpoint')}
                  />
                  <FormField
                    id="rk-client-id"
                    label="Client ID"
                    required
                    monospace
                    value={values.clientId}
                    onChange={set('clientId')}
                  />
                  <FormField
                    id="rk-client-secret"
                    label="Client secret"
                    required
                    password
                    value={values.clientSecret}
                    onChange={set('clientSecret')}
                  />
                  <span className="rk-optional">Optional</span>
                  <FormField
                    id="rk-scope"
                    label="Scope"
                    monospace
                    hint="Entra ID and Okta need it."
                    placeholder="api://openkcm/.default"
                    value={values.scope}
                    onChange={set('scope')}
                  />
                  <FormField
                    id="rk-audience"
                    label="Audience"
                    monospace
                    hint="Sent in the token request. Auth0 needs it."
                    value={values.audience}
                    onChange={set('audience')}
                  />
                </section>
              </div>
            </>
          )}

          {step === REVIEW_STEP && (
            <>
              <StepHeader title="Review and create" subtitle="Check the values." />
              <dl className="rk-review">
                <dt>Provider</dt>
                <dd>AWS</dd>
                <dt>Method</dt>
                <dd>{methodOf(method).name}</dd>
                <dt>Name</dt>
                <dd className="rk-mono">{clean.name}</dd>
                <dt>Key URI</dt>
                <dd className="rk-mono">{clean.keyUri}</dd>
                <dt>Region</dt>
                <dd className="rk-mono">{clean.region}</dd>
                <dt>Role ARN</dt>
                <dd className="rk-mono">{clean.roleArn}</dd>
                {method === 'AccessKey' ? (
                  <>
                    <dt>Access key ID</dt>
                    <dd className="rk-mono">{clean.accessKeyId}</dd>
                    <dt>Secret access key</dt>
                    <dd className="rk-mono">{SECRET_MASK}</dd>
                  </>
                ) : (
                  <>
                    <dt>Token URL</dt>
                    <dd className="rk-mono">{clean.tokenEndpoint}</dd>
                    <dt>Client ID</dt>
                    <dd className="rk-mono">{clean.clientId}</dd>
                    <dt>Client secret</dt>
                    <dd className="rk-mono">{SECRET_MASK}</dd>
                    {clean.scope && (
                      <>
                        <dt>Scope</dt>
                        <dd className="rk-mono">{clean.scope}</dd>
                      </>
                    )}
                    {clean.audience && (
                      <>
                        <dt>Audience</dt>
                        <dd className="rk-mono">{clean.audience}</dd>
                      </>
                    )}
                  </>
                )}
              </dl>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
};
