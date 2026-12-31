import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BusyIndicator,
  Button,
  Card,
  Dialog,
  FlexBox,
  FlexBoxAlignItems,
  FlexBoxDirection,
  FlexBoxJustifyContent,
  Icon,
  IllustratedMessage,
  Input,
  Label,
  MessageStrip,
  Option,
  Popover,
  SegmentedButton,
  SegmentedButtonItem,
  Select,
  Title,
  Toast,
  type IconDomRef
} from '@ui5/webcomponents-react';
import '@ui5/webcomponents-fiori/dist/illustrations/NoData.js';
import '@ui5/webcomponents-fiori/dist/illustrations/UnableToLoad.js';
import '@ui5/webcomponents-icons/dist/shield.js';
import '@ui5/webcomponents-icons/dist/key.js';
import '@ui5/webcomponents-icons/dist/key-user-settings.js';
import '@ui5/webcomponents-icons/dist/chain-link.js';
import '@ui5/webcomponents-icons/dist/hint.js';
import '@ui5/webcomponents-icons/dist/sys-add.js';
import '@ui5/webcomponents-icons/dist/collapse-all.js';
import '@ui5/webcomponents-icons/dist/expand-all.js';
import '@ui5/webcomponents-icons/dist/accept.js';
import '@ui5/webcomponents-icons/dist/decline.js';
import '@ui5/webcomponents-icons/dist/edit.js';
import '@ui5/webcomponents-icons/dist/locked.js';
import '@ui5/webcomponents-icons/dist/message-warning.js';
import '@ui5/webcomponents-icons/dist/copy.js';
import '@ui5/webcomponents-icons/dist/broken-link.js';
import '@ui5/webcomponents-icons/dist/slim-arrow-down.js';
import '@ui5/webcomponents-icons/dist/nav-back.js';
import '@ui5/webcomponents-icons/dist/navigation-right-arrow.js';

import { rootKeyConfig, type ConfigRow } from './lib/rootKeys';
import { FormField, inputValue } from './components/FormField';
import { ProviderIcon, providerIconName, providerVisual } from './components/ProviderIcon';
import { RootKeyWizard, type AwsRootKeyValues } from './components/RootKeyWizard';
import { NAME_HINT, RFC_1123 } from './lib/names';
import { L1KeyManagers } from './components/L1KeyManagers';
import { useL1Permission } from './lib/l1Permission';
import { copyText } from './lib/clipboard';
import {
  emptyRuntimeContext,
  navigateToDomainKey,
  navigateToKeys,
  subscribeToLuigi,
  type RuntimeContext
} from './lib/luigi';
import {
  conditionByType,
  createAWSRootKey,
  createDataEncryptionKey,
  createDomainKey,
  createServiceKey,
  deleteDataEncryptionKey,
  deleteDomainKey,
  deleteRootKey,
  deleteServiceKey,
  listAllDataEncryptionKeys,
  listAllDomainKeys,
  listAllServiceKeys,
  listDataEncryptionKeys,
  listDomainKeys,
  listRootKeys,
  listServiceKeys,
  listTenants,
  setDataEncryptionKeyLifecycle,
  activateDomainKey,
  setDomainKeyLifecycle,
  setServiceKeyLifecycle,
  subscribeDataEncryptionKeys,
  subscribeDomainKeys,
  subscribeRootKeys,
  subscribeServiceKeys,
  linkDomainKeyRoot,
  unlinkDomainKeyRoot,
  type DesiredLifecycle,
  type KcpClientOptions
} from './lib/kcp';
import {
  activationStage,
  domainKeyScope,
  isRootKeyLinked,
  linkedRootKeyRef,
  mintableDomainKeys,
  namespaceDomainKey,
  orderedDomainKeys,
  parentNamespace,
  scopeLabel,
  serviceKeysOn
} from './lib/domainKeys';
import { isDeleting, keyLifecycle } from './lib/lifecycle';
import {
  readyProblem,
  rootKeyChangeProblem,
  type Problem,
  type ProblemContext,
  type ReadyCondition
} from './lib/conditions';
import type { DataEncryptionKey, DomainKey, DomainKeyScope, RootKey, ServiceKey, Tenant } from './types';

const DIALOG_WIDTH = 'min(28rem, 80vw)';
const ROOT_KEY_DETAILS_WIDTH = 'min(36rem, 85vw)';
const CONFIRM_DIALOG_WIDTH = 'min(26rem, 80vw)';
const SYSTEM_KEY_HINT = 'To change a System key, select all namespaces.';
const ROOT_KEY_DELETE_HINT = 'Only L1 Key Managers can delete Root Keys.';
const ROOT_KEY_LOCKED_HINT = 'To change a Root Key, select all namespaces.';
const COPY_FEEDBACK_MS = 1500;
const ID_HEAD = 8;
const ID_TAIL = 6;
type SectionTier = 'L1' | 'L2' | 'L3';
const SECTION_TIERS: SectionTier[] = ['L1', 'L2', 'L3'];
const COLLAPSE_MS = 200;
const NONE_COLLAPSED: Record<SectionTier, boolean> = { L1: false, L2: false, L3: false };
const sectionStorageKey = (tier: SectionTier) => `openkcm.section.${tier}.collapsed`;

const readCollapsedSections = (): Record<SectionTier, boolean> => {
  try {
    return {
      L1: sessionStorage.getItem(sectionStorageKey('L1')) === '1',
      L2: sessionStorage.getItem(sectionStorageKey('L2')) === '1',
      L3: sessionStorage.getItem(sectionStorageKey('L3')) === '1'
    };
  } catch {
    return NONE_COLLAPSED;
  }
};

const writeCollapsedSections = (sections: Record<SectionTier, boolean>) => {
  try {
    for (const tier of SECTION_TIERS) sessionStorage.setItem(sectionStorageKey(tier), sections[tier] ? '1' : '0');
  } catch {
    return;
  }
};
const DOMAIN_KEY_SCOPES: DomainKeyScope[] = ['System', 'Namespace', 'Instance'];
const SCOPE_HINTS: Partial<Record<DomainKeyScope, string>> = {
  System: 'Shared by every namespace in this account.',
  Namespace: 'Shared by every service in this namespace. One per namespace.',
  Instance: 'Dedicated to one service. Serves exactly one Service Key.'
};
const CRITICAL_STATES = ['preactive', 'suspended', 'deactivated', 'initializing', 'processing', 'deleting'];

const lifecycleObjectState = (
  state?: string
): 'Positive' | 'Negative' | 'Critical' | 'None' => {
  const v = (state ?? '').toLowerCase();
  if (v === 'active') return 'Positive';
  if (v.includes('fail') || v.includes('error') || v === 'destroyed' || v === 'compromised') return 'Negative';
  if (CRITICAL_STATES.includes(v)) return 'Critical';
  return 'None';
};

// A state is a soft pill: tinted background, dark text of the same hue, and a dot.
const StatusPill = ({
  state, className, children
}: {
  state: ReturnType<typeof lifecycleObjectState>;
  className?: string;
  children: React.ReactNode;
}) => (
  <span className={`status-pill status-${state.toLowerCase()}${className ? ` ${className}` : ''}`}>{children}</span>
);

const selectedValue = (
  e: { detail: { selectedOption: { dataset: DOMStringMap } | null } }
): string => e.detail.selectedOption?.dataset?.value ?? '';

const rootKeyListId = (rk: RootKey): string =>
  `${rk.kind}/${rk.metadata.namespace ?? ''}/${rk.metadata.name}`;

const mergeRootKeys = (roots: RootKey[]): RootKey[] => {
  const seen = new Set<string>();
  const out: RootKey[] = [];
  for (const rk of roots) {
    const id = rootKeyListId(rk);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(rk);
  }
  return out;
};

type Tier = 'L1' | 'L2' | 'L3' | 'L4';

const TIER_LABEL: Record<Tier, string> = {
  L1: 'Root Key',
  L2: 'Domain Key',
  L3: 'Service Key',
  L4: 'Data Key'
};

// A tier is told by a hue, a level glyph (the filled bar is the level) and its name; see .tier-badge.
const TierBadge = ({ tier }: { tier: Tier }) => (
  <span title={`${tier} · ${TIER_LABEL[tier]}`} className={`tier-badge tier-${tier.toLowerCase()}`}>
    {tier}
  </span>
);

type BusyActionKind = 'delete' | 'lifecycle' | 'activate' | null;

type DeleteTarget =
  | { kind: 'RootKey'; rootKey: RootKey }
  | { kind: 'DomainKey'; name: string; namespace: string }
  | { kind: 'ServiceKey'; name: string; namespace: string }
  | { kind: 'DEK'; name: string; namespace: string };

type LifecycleTarget = Exclude<DeleteTarget, { kind: 'RootKey' }>;

type DependentWarning = { kindLabel: string; names: string[]; unknown?: boolean; linked?: boolean };

const lifecycleActionLabel = (current?: string): 'Resume' | 'Suspend' | null => {
  if (current === 'Active') return 'Suspend';
  if (current === 'Suspended') return 'Resume';
  return null;
};

// Child cannot be more active than parent. When the parent isn't Active,
// the UI mirrors what the controller enforces by disabling the Resume
// button on the child.
const canActivateUnderParent = (parentLifecycle?: string): boolean =>
  parentLifecycle === 'Active';

const blockingParent = (key: { spec: { lifecycle?: string } }, parentActive: boolean, parentKind: string) =>
  key.spec.lifecycle !== 'Suspended' && !parentActive ? parentKind : undefined;

const deleteKindLabel = (kind: DeleteTarget['kind']): string => {
  if (kind === 'RootKey') return 'Root Key';
  if (kind === 'DomainKey') return 'Domain Key';
  if (kind === 'ServiceKey') return 'Service Key';
  return 'Data Key';
};

/* ------------------------------- Account header ----------------------------- */

const TierTile = ({
  tier,
  count,
  activeCount,
  pendingCount
}: {
  tier: Tier;
  count: number;
  activeCount?: number;
  pendingCount?: number;
}) => {
  const dotState = (() => {
    if (count === 0) return 'None';
    if (activeCount !== undefined && activeCount === 0) return 'Critical';
    if (activeCount !== undefined && activeCount < count) return 'Critical';
    return 'Positive';
  })() as 'Positive' | 'Critical' | 'None';

  return (
    <FlexBox direction={FlexBoxDirection.Column} style={{ gap: 2, minWidth: 96 }}>
      <FlexBox alignItems={FlexBoxAlignItems.Center} style={{ gap: '0.4rem' }}>
        <TierBadge tier={tier} />
        <Label style={{ color: 'var(--sapContent_LabelColor)' }}>{TIER_LABEL[tier]}</Label>
      </FlexBox>
      <FlexBox alignItems={FlexBoxAlignItems.Center} style={{ gap: '0.5rem' }}>
        <span style={{ fontSize: '1.5rem', fontWeight: 600 }}>{count}</span>
        {activeCount !== undefined && count > 0 && (
          <StatusPill state={dotState}>
            {activeCount}/{count} active
          </StatusPill>
        )}
        {pendingCount !== undefined && pendingCount > 0 && (
          <StatusPill state="Critical">
            {pendingCount} pending
          </StatusPill>
        )}
      </FlexBox>
    </FlexBox>
  );
};

const TierConnector = () => (
  <Icon
    name="chain-link"
    className="tier-connector"
    style={{
      color: 'var(--sapContent_NonInteractiveIconColor)',
      flexShrink: 0,
      width: '0.85rem',
      height: '0.85rem'
    }}
  />
);

const AccountHeader = ({
  tenant,
  path,
  rootKeys,
  domainKeys,
  serviceKeys,
  dataEncryptionKeys
}: {
  tenant?: Tenant;
  path?: string | null;
  rootKeys: RootKey[];
  domainKeys: DomainKey[];
  serviceKeys: ServiceKey[];
  dataEncryptionKeys: DataEncryptionKey[];
}) => {
  const tenantReady = tenant ? conditionByType(tenant.status?.conditions, 'Ready') : undefined;
  const activeDomains = domainKeys.filter((d) => keyLifecycle(d) === 'Active').length;
  const activeServices = serviceKeys.filter((s) => keyLifecycle(s) === 'Active').length;
  const activeDeks = dataEncryptionKeys.filter((d) => keyLifecycle(d) === 'Active').length;

  return (
    <FlexBox
      direction={FlexBoxDirection.Column}
      style={{
        background: 'var(--sapObjectHeader_Background)',
        border: '1px solid var(--sapGroup_ContentBorderColor)',
        boxShadow: '0 1px 2px rgba(34, 53, 72, 0.1)',
        borderRadius: 'var(--sapElement_BorderCornerRadius)',
        padding: '1rem 1.25rem',
        gap: '0.85rem'
      }}
    >
      <FlexBox alignItems={FlexBoxAlignItems.Center} style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
        <span className="key-lead" style={{ width: '2rem', flex: 'none' }}>
          <Icon name="shield" style={{ color: 'var(--sapContent_IconColor)' }} />
        </span>
        <FlexBox direction={FlexBoxDirection.Column} style={{ minWidth: 0, gap: 2 }}>
          <Label style={{ color: 'var(--sapContent_LabelColor)' }}>Tenant</Label>
          <FlexBox alignItems={FlexBoxAlignItems.Center} style={{ gap: '0.5rem' }}>
            <Title level="H4" style={{ margin: 0 }}>
              {tenant?.metadata.name ?? '-'}
            </Title>
            {tenantReady && (
              <StatusPill state={tenantReady.status === 'True' ? 'Positive' : 'Critical'}>
                {tenantReady.status === 'True' ? 'Registered' : tenantReady.status}
              </StatusPill>
            )}
            {tenant?.spec.region && (
              <span style={{ fontSize: '0.75rem', color: 'var(--sapContent_LabelColor)' }}>
                · {tenant.spec.region}
              </span>
            )}
          </FlexBox>
          {path && (
            <span
              style={{
                fontSize: '0.7rem',
                color: 'var(--sapContent_LabelColor)',
                fontFamily: 'var(--sapContent_MonospaceFontFamily)'
              }}
            >
              {path}
            </span>
          )}
        </FlexBox>
      </FlexBox>
      <FlexBox
        alignItems={FlexBoxAlignItems.Center}
        style={{
          gap: '0.85rem',
          flexWrap: 'wrap',
          paddingTop: '0.6rem',
          borderTop: '1px solid var(--sapGroup_ContentBorderColor)'
        }}
      >
        <TierTile tier="L1" count={rootKeys.length} />
        <TierConnector />
        <TierTile tier="L2" count={domainKeys.length} activeCount={activeDomains} />
        <TierConnector />
        <TierTile tier="L3" count={serviceKeys.length} activeCount={activeServices} />
        <TierConnector />
        <TierTile tier="L4" count={dataEncryptionKeys.length} activeCount={activeDeks} />
      </FlexBox>
    </FlexBox>
  );
};

/* ----------------------------------- Cards --------------------------------- */

const keyCount = (count: number) => `${count} ${count === 1 ? 'key' : 'keys'}`;

const Truncate = ({
  text,
  title,
  className,
  style
}: {
  text: string;
  title?: string;
  className?: string;
  style?: React.CSSProperties;
}) => (
  <span title={title ?? text} className={className ? `ellipsis ${className}` : 'ellipsis'} style={style}>
    {text}
  </span>
);

const shortId = (id: string): string =>
  id.length > ID_HEAD + ID_TAIL + 1 ? `${id.slice(0, ID_HEAD)}…${id.slice(-ID_TAIL)}` : id;

const CopyableId = ({ id, full }: { id?: string; full?: boolean }) => {
  const icon = useRef<IconDomRef>(null);
  const [copied, setCopied] = useState<boolean | null>(null);

  useEffect(() => {
    if (copied === null) return;
    const timer = window.setTimeout(() => setCopied(null), COPY_FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (!id) return <span>-</span>;
  return (
    <div className={full ? 'copyable copyable-full' : 'copyable'}>
      {full
        ? <span className="mono detail-wrap">{id}</span>
        : <Truncate text={shortId(id)} title={id} className="mono" />}
      <Icon
        ref={icon}
        name="copy"
        mode="Interactive"
        accessibleName="Copy"
        showTooltip
        onClick={async () => setCopied(await copyText(id))}
      />
      {copied !== null && (
        <Popover opener={icon.current ?? undefined} open placement="Top" onClose={() => setCopied(null)}>
          <span className="copied">
            <Icon
              name={copied ? 'accept' : 'decline'}
              style={{ color: copied ? 'var(--sapPositiveColor)' : 'var(--sapNegativeColor)' }}
            />
            {copied ? 'Copied' : 'Copy failed'}
          </span>
        </Popover>
      )}
    </div>
  );
};

type FactArea = 'primary' | 'child';

const Fact = ({ area, label, children }: { area: FactArea; label: string; children: React.ReactNode }) => (
  <div className={`key-fact key-fact-${area}`}>
    <span className="muted">{label}</span>
    {children}
  </div>
);

const KeyRef = ({ lead, name, detail }: { lead: React.ReactNode; name: string; detail?: string }) => (
  <div className="key-ref">
    {lead}
    <div className="key-ref-text">
      <Truncate text={name} />
      {detail && <Truncate text={detail} className="muted" />}
    </div>
  </div>
);

const MissingRef = ({ name }: { name: string }) => (
  <Truncate text={`${name} is missing`} style={{ color: 'var(--sapNegativeTextColor)' }} />
);

type ClickTarget = { currentTarget: HTMLElement | null };
type Explained = { opener: HTMLElement; verb: string };

const useLockedExplanation = () => {
  const [explained, setExplained] = useState<Explained | null>(null);
  const explain = (verb: string) => (event: ClickTarget) => {
    if (event.currentTarget) setExplained({ opener: event.currentTarget, verb });
  };
  return { explained, explain, close: () => setExplained(null) };
};

const LockedReason = ({
  explained,
  subject,
  onClose
}: {
  explained: Explained | null;
  subject: string;
  onClose: () => void;
}) => (
  <Popover opener={explained?.opener} open={Boolean(explained)} placement="Bottom" onClose={onClose}>
    <span className="locked-reason">
      <Icon name="message-warning" />
      {`To ${explained?.verb ?? 'change'} ${subject}, select all namespaces.`}
    </span>
  </Popover>
);

const LifecycleToggle = ({
  lifecycle,
  busyAction,
  blockedReason,
  lockedReason,
  onLocked,
  onToggle
}: {
  lifecycle: string;
  busyAction: BusyActionKind;
  blockedReason?: string;
  lockedReason?: string;
  onLocked?: (event: ClickTarget) => void;
  onToggle: () => void;
}) => {
  const label = lifecycleActionLabel(lifecycle);
  if (!label) return null;
  const locked = Boolean(lockedReason);
  const reason = lockedReason ?? (label === 'Resume' ? blockedReason : undefined);
  return (
    <Button
      design={label === 'Resume' && !reason ? 'Emphasized' : 'Default'}
      className={locked ? 'locked-action' : undefined}
      disabled={busyAction !== null || (Boolean(reason) && !locked)}
      onClick={locked ? onLocked : onToggle}
      tooltip={reason}
    >
      {busyAction === 'lifecycle' ? '…' : label}
    </Button>
  );
};

const KeyHeader = ({
  lead,
  name,
  subtitle,
  namespaceLabel,
  lifecycle,
  actions
}: {
  lead: React.ReactNode;
  name: string;
  subtitle?: string;
  namespaceLabel?: string;
  lifecycle?: string;
  actions: React.ReactNode;
}) => (
  <div className="key-header">
    <div className="key-lead">{lead}</div>
    <div className="key-title">
      <Truncate text={name} className="key-name" />
      {subtitle && <Truncate text={subtitle} className="muted" />}
      {namespaceLabel && <Truncate text={`Namespace: ${namespaceLabel}`} className="muted" />}
    </div>
    {lifecycle && (
      <StatusPill className="key-status" state={lifecycleObjectState(lifecycle)}>
        {lifecycle}
      </StatusPill>
    )}
    <div className="key-actions">{actions}</div>
  </div>
);

const KeyNote = ({ children }: { children: React.ReactNode }) => (
  <div className="key-note">
    <Icon name="locked" />
    <span>{children}</span>
  </div>
);

const KeyCard = ({
  tier,
  note,
  children,
  ...header
}: React.ComponentProps<typeof KeyHeader> & { tier: Tier; note?: string; children?: React.ReactNode }) => (
  <Card data-tier={tier} className="key-card">
    <div className="key-card-content">
      <div className="key-card-header">
        <KeyHeader {...header} />
        {note && <KeyNote>{note}</KeyNote>}
      </div>
      {children && <div className="key-card-body">{children}</div>}
    </div>
  </Card>
);

const Strip = ({ problem }: { problem: Problem | null }) =>
  problem ? (
    <MessageStrip design={problem.design} hideCloseButton>
      {problem.text}
    </MessageStrip>
  ) : null;

const ProblemStrip = ({ ready, context }: { ready?: ReadyCondition; context: ProblemContext }) => (
  <Strip problem={readyProblem(ready, context)} />
);

const RootKeyChangeStrip = ({ domainKey }: { domainKey: DomainKey }) => (
  <Strip problem={rootKeyChangeProblem(conditionByType(domainKey.status?.conditions, 'RootKeyChangeSupported'))} />
);

const Chip = ({ text, kind }: { text: string; kind?: string }) => (
  <span
    title={kind ? `${kind}/${text}` : text}
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      padding: '0.1rem 0.5rem',
      borderRadius: '0.6rem',
      background: 'var(--sapList_GroupHeaderBackground)',
      border: '1px solid var(--sapGroup_TitleBorderColor)',
      fontSize: '0.75rem',
      maxWidth: '100%'
    }}
  >
    {kind && (
      <span style={{ marginRight: '0.3rem', color: 'var(--sapContent_LabelColor)' }}>
        {kind}
      </span>
    )}
    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: 'var(--sapContent_MonospaceFontFamily)' }}>
      {text}
    </span>
  </span>
);

const ServiceKeyCard = ({
  sk,
  namespaceLabel,
  parent,
  deks,
  busyAction,
  onDelete,
  onLifecycleToggle,
  onAddDek,
  onDeleteDek,
  onDekLifecycleToggle,
  busyDekActionFor,
  canAddDek
}: {
  sk: ServiceKey;
  namespaceLabel?: string;
  parent?: DomainKey;
  deks: DataEncryptionKey[];
  busyAction: BusyActionKind;
  onDelete: () => void;
  onLifecycleToggle: () => void;
  onAddDek: () => void;
  onDeleteDek: (dek: DataEncryptionKey) => void;
  onDekLifecycleToggle: (dek: DataEncryptionKey) => void;
  busyDekActionFor: (name: string) => BusyActionKind;
  canAddDek: boolean;
}) => {
  const lifecycle = keyLifecycle(sk);
  const parentActive = canActivateUnderParent(parent && keyLifecycle(parent));
  return (
    <KeyCard
      tier="L3"
      lead={<TierBadge tier="L3" />}
      name={sk.metadata.name}
      namespaceLabel={namespaceLabel}
      lifecycle={lifecycle}
      actions={
        <>
          <LifecycleToggle
            lifecycle={lifecycle}
            busyAction={busyAction}
            blockedReason={parentActive ? undefined : 'Cannot resume while the Domain Key is not Active.'}
            onToggle={onLifecycleToggle}
          />
          <Button
            design="Transparent"
            icon="delete"
            disabled={busyAction !== null || isDeleting(sk)}
            onClick={onDelete}
            tooltip="Delete Service Key"
          />
        </>
      }
    >
      <ProblemStrip
        ready={conditionByType(sk.status?.conditions, 'Ready')}
        context={{
          kind: 'Service Key',
          inactiveParent: blockingParent(sk, parentActive, 'Domain Key'),
          lifecycle: sk.spec.lifecycle
        }}
      />
      <div className="key-facts">
        <Fact area="primary" label="Parent Domain Key">
          {parent ? (
            <KeyRef lead={<TierBadge tier="L2" />} name={parent.metadata.name} detail={scopeLabel(parent)} />
          ) : (
            <MissingRef name={sk.spec.domainKeyRef} />
          )}
        </Fact>
      </div>
      <div className="key-children">
        <div className="key-children-header">
          <span className="key-children-title">
            <TierBadge tier="L4" />
            <Label>Child Data Keys</Label>
            <span className="muted">{keyCount(deks.length)}</span>
          </span>
          <Button
            design="Transparent"
            icon="sys-add"
            disabled={!canAddDek}
            onClick={onAddDek}
            tooltip={canAddDek ? undefined : 'Service Key cannot take new Data Keys'}
          >
            Add Data Key
          </Button>
        </div>
        {deks.length === 0 ? (
          <span className="key-child muted">No Data Keys yet.</span>
        ) : (
          deks.map((dek) => {
            const dekLifecycle = keyLifecycle(dek);
            const dekBusy = busyDekActionFor(dek.metadata.name);
            return (
              <div key={dek.metadata.name} className="key-child" data-tier="L4">
                <KeyHeader
                  lead={null}
                  name={dek.metadata.name}
                  lifecycle={dekLifecycle}
                  actions={
                    <>
                      <LifecycleToggle
                        lifecycle={dekLifecycle}
                        busyAction={dekBusy}
                        blockedReason={
                          lifecycle === 'Active' ? undefined : 'Cannot resume while the Service Key is not Active.'
                        }
                        onToggle={() => onDekLifecycleToggle(dek)}
                      />
                      <Button
                        design="Transparent"
                        icon="delete"
                        disabled={dekBusy !== null || isDeleting(dek)}
                        onClick={() => onDeleteDek(dek)}
                        tooltip="Delete Data Key"
                      />
                    </>
                  }
                />
                <ProblemStrip
                  ready={conditionByType(dek.status?.conditions, 'Ready')}
                  context={{ kind: 'Data Key', lifecycle: dek.spec.lifecycle }}
                />
              </div>
            );
          })
        )}
      </div>
    </KeyCard>
  );
};

/* ------------------------------- Root and domain keys ---------------------- */

const findLinkedRootKey = (
  domainKey: DomainKey,
  rootKeys: RootKey[],
  namespace: string,
  accountNamespace: string
): RootKey | undefined => {
  const primary = linkedRootKeyRef(domainKey);
  return primary
    ? rootKeys.find(
        (rk) =>
          rk.kind === primary.kind &&
          (rk.metadata.namespace || accountNamespace) === (primary.namespace || namespace) &&
          rk.metadata.name === primary.name
      )
    : undefined;
};

const AddRootKeyButton = ({ locked, onAdd }: { locked: boolean; onAdd: () => void }) => {
  const { explained, explain, close } = useLockedExplanation();
  return (
    <>
      <Button
        design="Transparent"
        icon="sys-add"
        className={locked ? 'locked-action' : undefined}
        onClick={locked ? explain('add') : onAdd}
        tooltip={locked ? ROOT_KEY_LOCKED_HINT : undefined}
      >
        Add Root Key
      </Button>
      <LockedReason explained={explained} subject="a Root Key" onClose={close} />
    </>
  );
};

const RootKeyCard = ({
  rk, busyAction, canManage, readOnly, onDelete, onDetails
}: {
  rk: RootKey;
  busyAction: BusyActionKind;
  canManage: boolean;
  readOnly: boolean;
  onDelete: () => void;
  onDetails: () => void;
}) => {
  const writeInFlight = busyAction !== null || isDeleting(rk);
  const locked = canManage && readOnly;
  const { explained, explain, close } = useLockedExplanation();
  const region = typeof rk.spec.region === 'string' && rk.spec.region ? rk.spec.region : undefined;
  const keyUri = typeof rk.spec.keyUri === 'string' && rk.spec.keyUri ? rk.spec.keyUri : undefined;
  return (
    <KeyCard
      tier="L1"
      lead={<ProviderIcon kind={rk.kind} size="M" />}
      name={rk.metadata.name}
      subtitle={region ? `${providerVisual(rk.kind).label} · ${region}` : providerVisual(rk.kind).label}
      lifecycle={isDeleting(rk) ? 'Deleting' : undefined}
      note={locked ? ROOT_KEY_LOCKED_HINT : undefined}
      actions={
        <>
          <Button
            design="Transparent"
            icon="delete"
            className={locked ? 'locked-action' : undefined}
            disabled={writeInFlight || !canManage}
            onClick={locked ? explain('delete') : onDelete}
            tooltip={!canManage ? ROOT_KEY_DELETE_HINT : locked ? ROOT_KEY_LOCKED_HINT : 'Delete Root Key'}
          />
        </>
      }
    >
      <LockedReason explained={explained} subject="a Root Key" onClose={close} />
      <div className="key-facts">
        {keyUri && <Fact area="primary" label="Key ARN"><CopyableId id={keyUri} /></Fact>}
        <Button
          className="key-details-link"
          design="Transparent"
          endIcon="navigation-right-arrow"
          accessibleName={`View details of ${rk.metadata.name}`}
          onClick={onDetails}
        >
          View details
        </Button>
      </div>
    </KeyCard>
  );
};

const RootKeyDetailsDialog = ({ rk, onClose }: { rk: RootKey | null; onClose: () => void }) => {
  const general: ConfigRow[] = rk
    ? [
        { label: 'Provider', value: providerVisual(rk.kind).label },
        { label: 'Tenant', value: rk.spec.tenantNameRef || '-' },
        { label: 'Created', value: formatTimestamp(rk.metadata.creationTimestamp) ?? '-' }
      ]
    : [];
  const groups = rk ? [{ title: 'General', rows: general }, ...rootKeyConfig(rk)] : [];
  return (
    <Dialog
      open={Boolean(rk)}
      headerText={rk ? `Root Key details: ${rk.metadata.name}` : 'Root Key details'}
      initialFocus="root-key-details-close"
      onClose={onClose}
      footer={
        <Bar
          design="Footer"
          endContent={<Button id="root-key-details-close" design="Transparent" onClick={onClose}>Close</Button>}
        />
      }
    >
      <FlexBox
        direction={FlexBoxDirection.Column}
        style={{ gap: '1rem', width: ROOT_KEY_DETAILS_WIDTH, padding: '0.5rem 0' }}
      >
        {groups.map((group) => (
          <section key={group.title} className="detail-group">
            <h4 className="detail-group-title">{group.title}</h4>
            <dl className="detail-panel detail-list">
              {group.rows.map((row) => (
                <Fragment key={row.label}>
                  <dt>{row.label}</dt>
                  <dd>
                    {row.copy
                      ? <CopyableId id={row.value} full />
                      : <span className="detail-wrap">{row.value}</span>}
                  </dd>
                </Fragment>
              ))}
            </dl>
          </section>
        ))}
      </FlexBox>
    </Dialog>
  );
};

const DomainKeyCard = ({
  domainKey,
  namespace,
  namespaceLabel,
  rootKeys,
  accountNamespace,
  busyAction,
  onEditDk,
  onActivateDk,
  onLifecycleToggleDk,
  onDeleteDk,
  onDetailsDk,
  readOnly
}: {
  domainKey: DomainKey;
  namespace: string;
  namespaceLabel?: string;
  rootKeys: RootKey[];
  accountNamespace: string;
  busyAction: BusyActionKind;
  onEditDk: () => void;
  onActivateDk: () => void;
  onLifecycleToggleDk: () => void;
  onDeleteDk: () => void;
  onDetailsDk: () => void;
  readOnly?: boolean;
}) => {
  const lifecycle = keyLifecycle(domainKey);
  const locked = busyAction !== null || isDeleting(domainKey);
  const { explained, explain, close } = useLockedExplanation();
  const primary = linkedRootKeyRef(domainKey);
  const primaryRk = findLinkedRootKey(domainKey, rootKeys, namespace, accountNamespace);
  const linked = isRootKeyLinked(domainKey);
  const activation = activationStage(domainKey);
  const activating = activation === 'running' || busyAction === 'activate';

  return (
    <KeyCard
      tier="L2"
      lead={<TierBadge tier="L2" />}
      name={domainKey.metadata.name}
      subtitle={scopeLabel(domainKey)}
      namespaceLabel={namespaceLabel}
      lifecycle={lifecycle}
      note={readOnly ? SYSTEM_KEY_HINT : undefined}
      actions={
        <>
          {activation ? (
            <Button
              design={activating || readOnly || !linked ? 'Default' : 'Emphasized'}
              className={readOnly ? 'locked-action' : undefined}
              disabled={activating || locked || (!readOnly && !linked)}
              onClick={readOnly ? explain('activate') : onActivateDk}
              tooltip={
                readOnly
                  ? SYSTEM_KEY_HINT
                  : activating
                    ? 'Activating this Domain Key, then the keys below it.'
                    : linked
                      ? 'Activate this Domain Key and the keys below it.'
                      : 'Link a Root Key with Edit first.'
              }
            >
              {activating ? 'Activating…' : 'Activate'}
            </Button>
          ) : (
            <LifecycleToggle
              lifecycle={lifecycle}
              busyAction={busyAction}
              lockedReason={readOnly ? SYSTEM_KEY_HINT : undefined}
              onLocked={explain((lifecycleActionLabel(lifecycle) ?? 'change').toLowerCase())}
              onToggle={onLifecycleToggleDk}
            />
          )}
          <Button
            design="Transparent"
            icon="edit"
            className={readOnly ? 'locked-action' : undefined}
            disabled={locked}
            onClick={readOnly ? explain('edit') : onEditDk}
            tooltip={readOnly ? SYSTEM_KEY_HINT : 'Edit Domain Key'}
          />
          <Button
            design="Transparent"
            icon="delete"
            className={readOnly ? 'locked-action' : undefined}
            disabled={locked}
            onClick={readOnly ? explain('delete') : onDeleteDk}
            tooltip={readOnly ? SYSTEM_KEY_HINT : 'Delete Domain Key'}
          />
        </>
      }
    >
      <LockedReason explained={explained} subject="a System key" onClose={close} />
      <ProblemStrip
        ready={conditionByType(domainKey.status?.conditions, 'Ready')}
        context={{ kind: 'Domain Key', linked: Boolean(primary), lifecycle: domainKey.spec.lifecycle }}
      />
      <RootKeyChangeStrip domainKey={domainKey} />
      <div className="key-facts">
        <Fact area="primary" label="Parent Root Key">
          {primaryRk ? (
            <KeyRef
              lead={<ProviderIcon kind={primaryRk.kind} size="S" />}
              name={primaryRk.metadata.name}
              detail={providerVisual(primaryRk.kind).label}
            />
          ) : primary ? (
            <MissingRef name={primary.name} />
          ) : (
            'Not linked'
          )}
        </Fact>
        <Button
          className="key-details-link"
          design="Transparent"
          endIcon="navigation-right-arrow"
          accessibleName={`View details of ${domainKey.metadata.name}`}
          onClick={onDetailsDk}
        >
          View details
        </Button>
      </div>
    </KeyCard>
  );
};

const formatTimestamp = (value?: string): string | undefined => {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const DETAIL_FILTER_MIN = 6;

const DetailSectionHeader = ({
  tier,
  title,
  count,
  rightContent
}: {
  tier: Tier;
  title: string;
  count?: number;
  rightContent?: React.ReactNode;
}) => (
  <div className="section-header">
    <div className="key-lead">
      <TierBadge tier={tier} />
    </div>
    <div className="section-title">
      <Title level="H3" style={{ margin: 0 }}>
        {title}
      </Title>
      {count !== undefined && <span style={{ color: 'var(--sapContent_LabelColor)' }}>{keyCount(count)}</span>}
    </div>
    <div className="section-actions">{rightContent}</div>
  </div>
);

const DomainKeyDetails = ({
  domainKey,
  namespace,
  rootKeys,
  serviceKeys,
  dataEncryptionKeys,
  accountNamespace
}: {
  domainKey: DomainKey;
  namespace: string;
  rootKeys: RootKey[];
  serviceKeys: ServiceKey[];
  dataEncryptionKeys: DataEncryptionKey[];
  accountNamespace: string;
}) => {
  const [filter, setFilter] = useState('');
  const lifecycle = keyLifecycle(domainKey);
  const crypto = domainKey.status?.cryptoState;
  const primary = linkedRootKeyRef(domainKey);
  const primaryRk = findLinkedRootKey(domainKey, rootKeys, namespace, accountNamespace);
  const rootRegion =
    typeof primaryRk?.spec.region === 'string' && primaryRk.spec.region ? primaryRk.spec.region : undefined;
  const children = useMemo(
    () => serviceKeysOn(domainKey, serviceKeys).sort((a, b) =>
      (a.metadata.namespace ?? '').localeCompare(b.metadata.namespace ?? '') ||
      a.metadata.name.localeCompare(b.metadata.name)),
    [domainKey, serviceKeys]
  );
  const query = filter.trim().toLowerCase();
  const visible = query
    ? children.filter((sk) =>
      sk.metadata.name.toLowerCase().includes(query) || (sk.metadata.namespace ?? '').toLowerCase().includes(query))
    : children;
  const dataKeyCount = (sk: ServiceKey) =>
    dataEncryptionKeys.filter((dek) =>
      dek.spec.serviceKeyRef === sk.metadata.name && dek.metadata.namespace === sk.metadata.namespace).length;

  return (
    <>
      <div className="detail-header">
        <TierBadge tier="L2" />
        <div className="detail-title">
          <Truncate text={domainKey.metadata.name} className="detail-name" />
          <Truncate
            text={namespace === accountNamespace
              ? `Domain Key · ${scopeLabel(domainKey)}`
              : `Domain Key · ${scopeLabel(domainKey)} · Namespace: ${namespace}`}
            className="muted"
          />
        </div>
        <StatusPill className="detail-status" state={lifecycleObjectState(lifecycle)}>
          {lifecycle}
        </StatusPill>
      </div>
      <ProblemStrip
        ready={conditionByType(domainKey.status?.conditions, 'Ready')}
        context={{ kind: 'Domain Key', linked: Boolean(primary), lifecycle: domainKey.spec.lifecycle }}
      />
      <RootKeyChangeStrip domainKey={domainKey} />
      <dl className="detail-panel detail-list">
        <dt>Parent Root Key</dt>
        <dd>
          {primaryRk ? (
            <span className="detail-root">
              <ProviderIcon kind={primaryRk.kind} size="S" />
              <Truncate text={primaryRk.metadata.name} />
              <Truncate
                text={rootRegion
                  ? `${providerVisual(primaryRk.kind).label} · ${rootRegion}`
                  : providerVisual(primaryRk.kind).label}
                className="muted"
              />
            </span>
          ) : primary ? (
            <MissingRef name={primary.name} />
          ) : (
            'Not linked'
          )}
        </dd>
        <dt>Version</dt>
        <dd>{crypto?.version ?? '-'}</dd>
        <dt>Last rotated</dt>
        <dd>{formatTimestamp(crypto?.lastRotatedAt) ?? 'Never'}</dd>
        <dt>Created</dt>
        <dd>{formatTimestamp(domainKey.metadata.creationTimestamp) ?? '-'}</dd>
      </dl>

      <DetailSectionHeader
        tier="L3"
        title="Service Keys"
        count={children.length}
        rightContent={children.length >= DETAIL_FILTER_MIN && (
          <Input
            className="detail-filter"
            value={filter}
            placeholder="Filter by name or namespace"
            showClearIcon
            onInput={(e) => setFilter(inputValue(e))}
          />
        )}
      />
      {children.length === 0 ? (
        <MessageStrip design="Information" hideCloseButton>
          No Service Keys use this Domain Key yet.
        </MessageStrip>
      ) : (
        <div className="detail-panel detail-table-wrap">
          <table className="detail-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Namespace</th>
                <th>Status</th>
                <th className="detail-table-count">Data Keys</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((sk) => {
                const skLifecycle = keyLifecycle(sk);
                const skNamespace = sk.metadata.namespace ?? '';
                return (
                  <tr key={`${skNamespace}/${sk.metadata.name}`}>
                    <td><Truncate text={sk.metadata.name} className="detail-table-name" /></td>
                    <td>
                      {skNamespace && skNamespace !== accountNamespace
                        ? <Truncate text={skNamespace} />
                        : <span className="muted">Account</span>}
                    </td>
                    <td><StatusPill state={lifecycleObjectState(skLifecycle)}>{skLifecycle}</StatusPill></td>
                    <td className="detail-table-count">{dataKeyCount(sk)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visible.length === 0 && (
            <div className="detail-table-empty muted">No Service Keys match "{filter.trim()}".</div>
          )}
        </div>
      )}
    </>
  );
};

/* ----------------------------------- Sections ------------------------------ */

const Collapse = ({
  open,
  offset = '0px',
  children
}: {
  open: boolean;
  offset?: string;
  children: React.ReactNode;
}) => {
  const [rendered, setRendered] = useState(open);
  const [hidden, setHidden] = useState(!open);
  const [shown, setShown] = useState(open);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setHidden(false);
      return undefined;
    }
    setShown(false);
    const timer = window.setTimeout(() => setHidden(true), COLLAPSE_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open || hidden || shown) return;
    ref.current?.getBoundingClientRect();
    setShown(true);
  }, [open, hidden, shown]);

  if (!rendered) return null;
  return (
    <div
      ref={ref}
      hidden={hidden}
      className={`collapse${shown ? ' collapse-open' : ''}`}
      style={{ '--collapse-offset': offset } as React.CSSProperties}
    >
      <div className="collapse-clip">
        <div className="collapse-body">{children}</div>
      </div>
    </div>
  );
};

const SectionHeader = ({
  tier,
  title = `${TIER_LABEL[tier]}s`,
  count,
  collapsed,
  onToggle,
  rightContent
}: {
  tier: Tier;
  title?: string;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
  rightContent?: React.ReactNode;
}) => (
  <div className="section-header">
    <div className="key-lead">
      <TierBadge tier={tier} />
    </div>
    <button
      type="button"
      className="section-title section-toggle"
      aria-expanded={!collapsed}
      aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${title}`}
      title={`${collapsed ? 'Expand' : 'Collapse'} ${title}`}
      onClick={onToggle}
    >
      <Icon name="slim-arrow-down" />
      <Title level="H3" style={{ margin: 0 }}>
        {title}
      </Title>
      <span style={{ color: 'var(--sapContent_LabelColor)' }}>{keyCount(count)}</span>
    </button>
    <div className="section-actions">{rightContent}</div>
  </div>
);

/* ------------------------------------ App ---------------------------------- */

const App = () => {
  const [ctx, setCtx] = useState<RuntimeContext>(emptyRuntimeContext);
  const [l1PermissionRevision, setL1PermissionRevision] = useState(0);
  const refreshL1Permission = useCallback(() => setL1PermissionRevision((value) => value + 1), []);
  const canManageL1 = useL1Permission(ctx, 'manage_l1', l1PermissionRevision);
  const canManageL1Roles = useL1Permission(ctx, 'manage_iam_roles');
  const [tenant, setTenant] = useState<Tenant | undefined>();
  const [rootKeys, setRootKeys] = useState<RootKey[]>([]);
  const [serviceKeys, setServiceKeys] = useState<ServiceKey[]>([]);
  const [dataEncryptionKeys, setDataEncryptionKeys] = useState<DataEncryptionKey[]>([]);
  const [domainKeys, setDomainKeys] = useState<DomainKey[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [collapsedSections, setCollapsedSections] = useState<Record<SectionTier, boolean>>(readCollapsedSections);
  const [serviceKeyResourceVersion, setServiceKeyResourceVersion] = useState<string | null>(null);
  const [domainKeyResourceVersion, setDomainKeyResourceVersion] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);
  const reloadGenerationRef = useRef(0);

  const [pendingAction, setPendingAction] = useState<{
    target: DeleteTarget['kind'];
    name: string;
    namespace: string;
    kind: BusyActionKind;
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DeleteTarget | null>(null);
  const [confirmSuspend, setConfirmSuspend] = useState<LifecycleTarget | null>(null);
  const [confirmActivate, setConfirmActivate] = useState<{ name: string; namespace: string } | null>(null);

  const [skOpen, setSkOpen] = useState(false);
  const [skBusy, setSkBusy] = useState(false);
  const [skName, setSkName] = useState('');
  const [skDomainKeyName, setSkDomainKeyName] = useState('');

  const [rkOpen, setRkOpen] = useState(false);
  const [rkBusy, setRkBusy] = useState(false);
  const [rkDetails, setRkDetails] = useState<RootKey | null>(null);

  const [dkOpen, setDkOpen] = useState(false);
  const [dkBusy, setDkBusy] = useState(false);
  const [dkEditing, setDkEditing] = useState<DomainKey | null>(null);
  const [dkScope, setDkScope] = useState<DomainKeyScope>('Namespace');
  const [dkName, setDkName] = useState('');
  const [dkPrimaryId, setDkPrimaryId] = useState<string>('');

  const [dekOpen, setDekOpen] = useState(false);
  const [dekBusy, setDekBusy] = useState(false);
  const [dekName, setDekName] = useState('');
  const [dekParent, setDekParent] = useState<ServiceKey | null>(null);

  useEffect(() => subscribeToLuigi(setCtx), []);

  useEffect(() => {
    setRkOpen(false);
    setConfirmDelete((target) => target?.kind === 'RootKey' ? null : target);
  }, [ctx, canManageL1]);

  const [accountClient, setAccountClient] = useState<KcpClientOptions>({
    graphqlUrl: '', token: null, workspacePath: null
  });
  useEffect(() => {
    const controller = new AbortController();
    setAccountClient({
      graphqlUrl: ctx.graphqlUrl ?? '',
      token: ctx.token,
      workspacePath: ctx.workspacePath,
      signal: controller.signal,
      onL1PermissionDenied: refreshL1Permission
    });
    return () => controller.abort();
  }, [ctx.graphqlUrl, ctx.token, ctx.workspacePath, ctx.namespace, ctx.viewLevel, refreshL1Permission]);

  const accountNamespace = ctx.accountNamespace || 'default';
  const resourceNamespace = ctx.namespace;
  const dataNamespace = ctx.openkcmPage === 'domain-key' ? null : resourceNamespace;
  const rootKeysLocked = Boolean(resourceNamespace);

  const accountName = useMemo(
    () => tenant?.metadata.name ?? ctx.workspacePath?.split(':').pop() ?? '',
    [tenant, ctx.workspacePath]
  );

  useEffect(() => {
    reloadGenerationRef.current += 1;
    hasLoadedRef.current = false;
    setLoading(Boolean(ctx.graphqlUrl && ctx.workspacePath));
    setError(null);
    setSuccess(null);
    setTenant(undefined);
    setRootKeys([]);
    setDomainKeys([]);
    setServiceKeys([]);
    setDataEncryptionKeys([]);
    setDomainKeyResourceVersion(null);
    setServiceKeyResourceVersion(null);
    setConfirmDelete(null);
    setConfirmSuspend(null);
    setConfirmActivate(null);
    setPendingAction(null);
    setRkOpen(false); setDkOpen(false); setSkOpen(false); setDekOpen(false);
    setRkBusy(false); setDkBusy(false); setSkBusy(false); setDekBusy(false);
    setDkEditing(null); setDekParent(null); setRkDetails(null);
  }, [accountNamespace, ctx.graphqlUrl, ctx.viewLevel, ctx.workspacePath, ctx.token, resourceNamespace, dataNamespace]);

  const reload = useCallback(async (options?: { background?: boolean }) => {
    if (ctx.openkcmPage === 'l1-key-managers' || !ctx.graphqlUrl || !ctx.workspacePath || accountClient.signal?.aborted || accountClient.workspacePath !== ctx.workspacePath) return;
    if (options?.background && !hasLoadedRef.current) return;
    const generation = reloadGenerationRef.current;
    const initialLoad = !hasLoadedRef.current && !options?.background;
    if (initialLoad) {
      setLoading(true);
    }
    try {
      const rootNamespaces = [accountNamespace];
      const [tenants, rootLists] = await Promise.all([
        listTenants(accountClient, accountNamespace),
        Promise.all(rootNamespaces.map((namespace) => listRootKeys(accountClient, namespace)))
      ]);
      const roots = mergeRootKeys(rootLists.flat());
      const [dks, sks, deks] =
        dataNamespace
          ? await Promise.all([
              listDomainKeys(accountClient, dataNamespace),
              listServiceKeys(accountClient, dataNamespace),
              listDataEncryptionKeys(accountClient, dataNamespace)
            ])
          : await Promise.all([
              listAllDomainKeys(accountClient),
              listAllServiceKeys(accountClient),
              listAllDataEncryptionKeys(accountClient)
            ]);
      // With one namespace selected, the System Domain Keys of the account namespace are still shown (read-only).
      let systemDks: DomainKey[] = [];
      if (dataNamespace && dataNamespace !== accountNamespace) {
        const account = await listDomainKeys(accountClient, accountNamespace).catch(() => null);
        systemDks = (account?.items ?? []).filter((dk) => domainKeyScope(dk) === 'System' &&
          !dks.items.some((own) => own.metadata.name === dk.metadata.name && own.metadata.namespace === dk.metadata.namespace));
      }
      if (accountClient.signal?.aborted || generation !== reloadGenerationRef.current) return;
      setTenant(tenants[0]);
      setDomainKeys([...dks.items, ...systemDks]);
      setServiceKeys(sks.items);
      setRootKeys(roots);
      setDataEncryptionKeys(deks);
      setDomainKeyResourceVersion(dks.resourceVersion);
      setServiceKeyResourceVersion(sks.resourceVersion);
      setError(null);
    } catch (err) {
      if (accountClient.signal?.aborted || generation !== reloadGenerationRef.current) return;
      setError((err as Error).message);
    } finally {
      if (accountClient.signal?.aborted || generation !== reloadGenerationRef.current) return;
      hasLoadedRef.current = true;
      if (initialLoad) setLoading(false);
    }
  }, [accountClient, accountNamespace, ctx.graphqlUrl, ctx.workspacePath, ctx.openkcmPage, dataNamespace]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (ctx.openkcmPage === 'l1-key-managers' || !ctx.graphqlUrl || !ctx.workspacePath || accountClient.signal?.aborted || accountClient.workspacePath !== ctx.workspacePath) return;
    let reloadTimer: number | null = null;
    const queueReload = () => {
      if (!hasLoadedRef.current) return;
      if (reloadTimer != null) return;
      reloadTimer = window.setTimeout(() => {
        reloadTimer = null;
        void reload({ background: true });
      }, 500);
    };
    const unsubscribers = [subscribeRootKeys(accountClient, accountNamespace, queueReload)];
    unsubscribers.push(
      subscribeServiceKeys(accountClient, dataNamespace, serviceKeyResourceVersion, queueReload),
      subscribeDomainKeys(accountClient, dataNamespace, domainKeyResourceVersion, queueReload),
      subscribeDataEncryptionKeys(accountClient, dataNamespace, queueReload)
    );
    return () => {
      if (reloadTimer != null) window.clearTimeout(reloadTimer);
      for (const unsubscribe of unsubscribers) unsubscribe();
    };
  }, [
    accountClient,
    accountNamespace,
    ctx.graphqlUrl,
    ctx.openkcmPage,
    dataNamespace,
    domainKeyResourceVersion,
    reload,
    serviceKeyResourceVersion
  ]);

  const visibleRootKeys = useMemo(
    () => [...rootKeys].sort((a, b) => a.kind.localeCompare(b.kind) || a.metadata.name.localeCompare(b.metadata.name)),
    [rootKeys]
  );
  const mintable = useMemo(() => mintableDomainKeys(domainKeys, serviceKeys), [domainKeys, serviceKeys]);

  const rootKeyNamespace = useCallback(
    (rk: RootKey) => rk.metadata.namespace || accountNamespace,
    [accountNamespace]
  );
  const rootKeyId = useCallback(
    (rk: RootKey) => `${rk.kind}/${rootKeyNamespace(rk)}/${rk.metadata.name}`,
    [rootKeyNamespace]
  );
  const currentRoot = (root: RootKey) => rootKeys.find((key) => rootKeyListId(key) === rootKeyListId(root));
  const canDeleteRoot = (root: RootKey): boolean => {
    const current = currentRoot(root);
    return Boolean(canManageL1 && current && !isDeleting(current) &&
      !(pendingAction?.target === 'RootKey' && pendingAction.name === root.metadata.name &&
        pendingAction.namespace === root.metadata.namespace));
  };
  const rootRefId = useCallback(
    (ref: { kind: string; namespace?: string; name: string }, fallbackNamespace: string) =>
      `${ref.kind}/${ref.namespace || fallbackNamespace}/${ref.name}`,
    []
  );
  const domainKeyNamespace = useCallback(
    (dk: DomainKey) => dk.metadata.namespace || resourceNamespace || accountNamespace,
    [accountNamespace, resourceNamespace]
  );
  const domainKeysIn = useCallback(
    (namespace: string) => domainKeys.filter((dk) => domainKeyNamespace(dk) === namespace),
    [domainKeyNamespace, domainKeys]
  );

  /* --------------------------- Service key handlers ----------------------- */

  const openSkDialog = () => {
    if (!resourceNamespace) return;
    setSkName('');
    setSkDomainKeyName(mintable[0] ? `${mintable[0].metadata.namespace}/${mintable[0].metadata.name}` : '');
    setSkOpen(true);
  };

  const skDomainKey = mintable.find((dk) => `${dk.metadata.namespace}/${dk.metadata.name}` === skDomainKeyName);
  const skTargetNamespace = resourceNamespace ?? '';

  const handleCreateServiceKey = async () => {
    if (!ctx.workspacePath) return;
    if (!RFC_1123.test(skName)) {
      setError('Name must be a valid RFC 1123 label (lowercase, dashes, digits).');
      return;
    }
    if (!skDomainKey?.metadata.namespace || !RFC_1123.test(skTargetNamespace)) {
      setError('Pick a Domain Key that can take a new Service Key, and a valid namespace.');
      return;
    }
    setSkBusy(true);
    try {
      await createServiceKey(accountClient, {
        namespace: skTargetNamespace,
        name: skName,
        tenantNameRef: skDomainKey.spec.tenantNameRef,
        domainKeyName: skDomainKey.metadata.name,
        domainKeyNamespace: skDomainKey.metadata.namespace === skTargetNamespace ? undefined : skDomainKey.metadata.namespace
      });
      if (accountClient.signal?.aborted) return;
      setSkOpen(false);
      setSkName('');
      setSuccess(`Service Key "${skName}" created.`);
      await reload();
    } catch (err) {
      if (accountClient.signal?.aborted) return;
      setError(`Create Service Key failed: ${(err as Error).message}`);
    } finally {
      if (accountClient.signal?.aborted) return;
      setSkBusy(false);
    }
  };

  /* ----------------------------- Root key handlers ------------------------ */

  const openRkCreateDialog = () => {
    if (!canManageL1) return;
    setRkOpen(true);
  };

  const closeRkDialog = () => setRkOpen(false);

  const handleCreateRootKey = async (input: AwsRootKeyValues): Promise<boolean> => {
    if (!canManageL1) return false;
    if (!accountName) {
      setError('Cannot determine account name for tenantNameRef.');
      return false;
    }
    setRkBusy(true);
    try {
      await createAWSRootKey(accountClient, { ...input, namespace: accountNamespace, tenantNameRef: accountName });
      if (accountClient.signal?.aborted) return false;
      setRkOpen(false);
      setSuccess(`Root Key "${input.name}" added.`);
      await reload();
      return true;
    } catch (err) {
      if (!accountClient.signal?.aborted) setError(`Add Root Key failed: ${(err as Error).message}`);
      return false;
    } finally {
      if (!accountClient.signal?.aborted) setRkBusy(false);
    }
  };

  /* ---------------------------- Domain key handlers ----------------------- */

  const dkNamespace = resourceNamespace ?? accountNamespace;

  const openDkDialog = () => {
    setDkEditing(null);
    if (resourceNamespace) {
      const scope = namespaceDomainKey(domainKeysIn(resourceNamespace)) ? 'Instance' : 'Namespace';
      setDkScope(scope);
      setDkName(scope === 'Namespace' ? resourceNamespace : '');
    } else {
      setDkScope('System');
      setDkName('');
    }
    setDkPrimaryId('');
    setDkOpen(true);
  };

  const changeDkScope = (scope: DomainKeyScope) => {
    setDkScope(scope);
    setDkName((name) => {
      if (scope === 'Instance' && name === dkNamespace) return '';
      if (scope === 'Namespace' && name === '') return dkNamespace;
      return name;
    });
  };

  const openDkEditDialog = (dk: DomainKey) => {
    setDkEditing(dk);
    setDkName(dk.metadata.name);
    const p = linkedRootKeyRef(dk);
    setDkPrimaryId(p ? rootRefId(p, domainKeyNamespace(dk)) : '');
    setDkOpen(true);
  };

  const dkValid = RFC_1123.test(dkName);
  const dkRootKeyLocked = Boolean(dkEditing && isRootKeyLinked(dkEditing));

  const parseRootKeyId = (id: string): { kind: string; namespace: string; name: string } | null => {
    const parts = id.split('/');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    return { kind: parts[0], namespace: parts[1], name: parts[2] };
  };

  const handleCreateDomainKey = async () => {
    if (!accountName) {
      setError('Cannot determine account name for tenantNameRef.');
      return;
    }
    const rootKey = (dkEditing ? parseRootKeyId(dkPrimaryId) : null) ?? undefined;
    if (!dkValid) return;
    setDkBusy(true);
    try {
      if (dkEditing) {
        const target = { namespace: domainKeyNamespace(dkEditing), name: dkEditing.metadata.name };
        const linked = linkedRootKeyRef(dkEditing);
        if (rootKey) {
          await linkDomainKeyRoot(accountClient, { ...target, rootKey });
          if (accountClient.signal?.aborted) return;
        } else if (linked) {
          await unlinkDomainKeyRoot(accountClient, { ...target, rootKey: linked });
          if (accountClient.signal?.aborted) return;
        }
        setDkOpen(false);
        setDkEditing(null);
        setSuccess(`Domain Key "${dkEditing.metadata.name}" updated.`);
        setDkName('');
        await reload();
        return;
      }
      await createDomainKey(accountClient, {
        namespace: dkNamespace,
        name: dkName,
        // Namespace is the CRD default, so it is left out for a gateway that serves the schema without scope.
        scope: dkScope === 'Namespace' ? undefined : dkScope,
        tenantNameRef: accountName,
        primaryRootKey: rootKey
      });
      if (accountClient.signal?.aborted) return;
      setDkOpen(false);
      setSuccess(`Domain Key "${dkName}" created.`);
      setDkName('');
      await reload();
    } catch (err) {
      if (accountClient.signal?.aborted) return;
      setError(`${dkEditing ? 'Update' : 'Create'} Domain Key failed: ${(err as Error).message}`);
    } finally {
      if (accountClient.signal?.aborted) return;
      setDkBusy(false);
    }
  };

  /* ------------------------------ DEK handlers ---------------------------- */

  const openDekDialog = (sk: ServiceKey) => {
    setDekParent(sk);
    setDekName('');
    setDekOpen(true);
  };

  const handleCreateDek = async () => {
    if (!dekParent?.metadata.namespace) return;
    if (!RFC_1123.test(dekName)) {
      setError('Name must be a valid RFC 1123 label (lowercase, dashes, digits).');
      return;
    }
    if (!accountName) {
      setError('Cannot determine account name for tenantNameRef.');
      return;
    }
    setDekBusy(true);
    try {
      await createDataEncryptionKey(accountClient, {
        namespace: dekParent.metadata.namespace,
        name: dekName,
        tenantNameRef: accountName,
        serviceKeyRef: dekParent.metadata.name
      });
      if (accountClient.signal?.aborted) return;
      setDekOpen(false);
      setSuccess(`Data Key "${dekName}" created under ${dekParent.metadata.name}.`);
      setDekName('');
      await reload();
    } catch (err) {
      if (accountClient.signal?.aborted) return;
      setError(`Create Data Key failed: ${(err as Error).message}`);
    } finally {
      if (accountClient.signal?.aborted) return;
      setDekBusy(false);
    }
  };

  /* ------------------------------ Delete handler -------------------------- */

  const targetNamespaceOf = (target: DeleteTarget): string | null => {
    if (target.kind === 'RootKey') return rootKeyNamespace(target.rootKey);
    if (target.kind === 'DomainKey') return target.namespace;
    return target.namespace;
  };

  const rootKeyDependents = useCallback((rk: RootKey): DependentWarning | null => {
    if (resourceNamespace) return { kindLabel: 'Domain Key', names: [], unknown: true };
    const matches = (ref: { kind: string; namespace?: string; name: string }, dk: DomainKey) =>
      ref.kind === rk.kind && (ref.namespace || domainKeyNamespace(dk)) === rootKeyNamespace(rk) &&
      ref.name === rk.metadata.name;
    const refs = domainKeys.filter((dk) => {
      const primary = dk.spec.primaryRootKeyRef;
      return (primary && matches(primary, dk)) || (dk.spec.fallbackRootKeyRefs ?? []).some((ref) => matches(ref, dk));
    });
    return refs.length > 0
      ? { kindLabel: 'Domain Key', names: refs.map((d) => d.metadata.name), linked: refs.some(isRootKeyLinked) }
      : null;
  }, [domainKeyNamespace, domainKeys, resourceNamespace, rootKeyNamespace]);

  const deleteDependents = useMemo<DependentWarning | null>(() => {
    if (!confirmDelete) return null;
    if (confirmDelete.kind === 'RootKey') return rootKeyDependents(confirmDelete.rootKey);
    if (confirmDelete.kind === 'DomainKey') {
      const refs = serviceKeys.filter(
        (sk) => sk.spec.domainKeyRef === confirmDelete.name && parentNamespace(sk) === confirmDelete.namespace
      );
      return refs.length > 0 ? { kindLabel: 'Service Key', names: refs.map((s) => s.metadata.name) } : null;
    }
    if (confirmDelete.kind === 'ServiceKey') {
      const refs = dataEncryptionKeys.filter((d) => d.spec.serviceKeyRef === confirmDelete.name && d.metadata.namespace === confirmDelete.namespace);
      return refs.length > 0
        ? { kindLabel: 'Data Key', names: refs.map((d) => d.metadata.name) }
        : null;
    }
    return null;
  }, [confirmDelete, dataEncryptionKeys, rootKeyDependents, serviceKeys]);

  const activationImpact = useMemo(() => {
    if (!confirmActivate) return '';
    const sks = serviceKeys.filter(
      (sk) => sk.spec.domainKeyRef === confirmActivate.name && parentNamespace(sk) === confirmActivate.namespace
    );
    const deks = dataEncryptionKeys.filter((dek) =>
      sks.some((sk) =>
        sk.metadata.name === dek.spec.serviceKeyRef && sk.metadata.namespace === dek.metadata.namespace));
    const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    const parts = [
      ...(sks.length ? [counted(sks.length, 'Service Key', 'Service Keys')] : []),
      ...(deks.length ? [counted(deks.length, 'Data Key', 'Data Keys')] : [])
    ];
    const later = 'Keys added under it later are activated when they are created.';
    if (parts.length === 0) return later;
    const verb = sks.length + deks.length === 1 ? 'is' : 'are';
    return `Its ${parts.join(' and ')} ${verb} activated right after it. ${later}`;
  }, [confirmActivate, dataEncryptionKeys, serviceKeys]);

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.kind === 'RootKey' && !canDeleteRoot(confirmDelete.rootKey)) return;
    const targetName =
      confirmDelete.kind === 'RootKey'
        ? confirmDelete.rootKey.metadata.name
        : confirmDelete.name;
    const targetNamespace = targetNamespaceOf(confirmDelete);
    if (!targetNamespace) return;
    setPendingAction({ target: confirmDelete.kind, name: targetName, namespace: targetNamespace, kind: 'delete' });
    try {
      if (confirmDelete.kind === 'RootKey') {
        await deleteRootKey(accountClient, confirmDelete.rootKey.kind, targetNamespace, targetName);
        if (accountClient.signal?.aborted) return;
      } else if (confirmDelete.kind === 'DomainKey') {
        await deleteDomainKey(accountClient, targetNamespace, targetName);
        if (accountClient.signal?.aborted) return;
      } else if (confirmDelete.kind === 'ServiceKey') {
        await deleteServiceKey(accountClient, targetNamespace, targetName);
        if (accountClient.signal?.aborted) return;
      } else {
        await deleteDataEncryptionKey(accountClient, targetNamespace, targetName);
        if (accountClient.signal?.aborted) return;
      }
      setConfirmDelete(null);
      setSuccess(`${deleteKindLabel(confirmDelete.kind)} "${targetName}" is being deleted.`);
      await reload();
    } catch (err) {
      if (accountClient.signal?.aborted) return;
      setError(`Delete failed: ${(err as Error).message}`);
    } finally {
      if (accountClient.signal?.aborted) return;
      setPendingAction(null);
    }
  };

  const deleteLabel = confirmDelete ? deleteKindLabel(confirmDelete.kind) : '';
  const deleteTargetName =
    confirmDelete?.kind === 'RootKey'
      ? confirmDelete.rootKey.metadata.name
      : confirmDelete?.name ?? '';
  const deleteBlockedMessage = (() => {
    if (!deleteDependents) return '';
    if (deleteDependents.unknown) return 'To delete a Root Key, select all namespaces.';
    const count = deleteDependents.names.length;
    const keys = `${count} ${count === 1 ? deleteDependents.kindLabel : `${deleteDependents.kindLabel}s`}`;
    const them = count === 1 ? 'it' : 'them';
    const remedy = deleteDependents.linked ? 'Delete' : 'Unlink or delete';
    return confirmDelete?.kind === 'RootKey'
      ? `${deleteTargetName} is linked to ${keys}. ${remedy} ${them} first.`
      : `${deleteTargetName} still has ${keys}. Delete ${them} first.`;
  })();

  /* ---------------------------- Lifecycle handlers ----------------------- */

  const setLifecycleFor = async (
    target: LifecycleTarget,
    desired: DesiredLifecycle
  ): Promise<void> => {
    const targetName = target.name;
    const targetNamespace = targetNamespaceOf(target);
    if (!targetNamespace) return;
    setPendingAction({ target: target.kind, name: targetName, namespace: targetNamespace, kind: 'lifecycle' });
    try {
      if (target.kind === 'DomainKey') {
        await setDomainKeyLifecycle(accountClient, targetNamespace, targetName, desired);
        if (accountClient.signal?.aborted) return;
      } else if (target.kind === 'ServiceKey') {
        await setServiceKeyLifecycle(accountClient, targetNamespace, targetName, desired);
        if (accountClient.signal?.aborted) return;
      } else {
        await setDataEncryptionKeyLifecycle(accountClient, targetNamespace, targetName, desired);
        if (accountClient.signal?.aborted) return;
      }
      setSuccess(`${deleteKindLabel(target.kind)} "${targetName}" ${desired === 'Active' ? 'resumed' : 'suspended'}.`);
      await reload();
    } catch (err) {
      if (accountClient.signal?.aborted) return;
      setError(`${desired === 'Active' ? 'Resume' : 'Suspend'} failed: ${(err as Error).message}`);
    } finally {
      if (accountClient.signal?.aborted) return;
      setPendingAction(null);
    }
  };

  const handleLifecycleToggle = async (target: LifecycleTarget, currentState?: string) => {
    const next = lifecycleActionLabel(currentState);
    if (next === 'Resume') {
      await setLifecycleFor(target, 'Active');
      if (accountClient.signal?.aborted) return;
    } else if (next === 'Suspend') {
      setConfirmSuspend(target);
    }
  };

  const handleConfirmActivate = async () => {
    if (!confirmActivate) return;
    const { name, namespace } = confirmActivate;
    setConfirmActivate(null);
    setPendingAction({ target: 'DomainKey', name, namespace, kind: 'activate' });
    try {
      await activateDomainKey(accountClient, namespace, name);
      if (accountClient.signal?.aborted) return;
      setSuccess(`Activating Domain Key "${name}". The keys below it follow.`);
      await reload();
    } catch (err) {
      if (accountClient.signal?.aborted) return;
      setError(`Activate failed: ${(err as Error).message}`);
    } finally {
      if (accountClient.signal?.aborted) return;
      setPendingAction(null);
    }
  };

  const handleConfirmSuspend = async () => {
    if (!confirmSuspend) return;
    const target = confirmSuspend;
    setConfirmSuspend(null);
    await setLifecycleFor(target, 'Suspended');
    if (accountClient.signal?.aborted) return;
  };

  /* --------------------------------- Render ------------------------------- */

  if (ctx.openkcmPage === 'l1-key-managers') return <L1KeyManagers ctx={ctx} allowed={canManageL1Roles} />;

  if (ctx.source === 'pending') {
    return (
      <FlexBox
        direction={FlexBoxDirection.Column}
        alignItems={FlexBoxAlignItems.Center}
        justifyContent={FlexBoxJustifyContent.Center}
        style={{ height: '100vh', gap: '0.75rem' }}
      >
        <BusyIndicator active size="L" />
        <span>Waiting for portal context…</span>
      </FlexBox>
    );
  }

  if (!ctx.graphqlUrl || !ctx.workspacePath) {
    return (
      <IllustratedMessage
        name="UnableToLoad"
        titleText="No GraphQL gateway"
        subtitleText="The portal did not provide crdGatewayApiUrl in the Luigi context."
      />
    );
  }

  if (ctx.openkcmPage === 'domain-key') {
    const target = ctx.domainKey;
    const detailKey = target
      ? domainKeys.find((dk) => domainKeyNamespace(dk) === target.namespace && dk.metadata.name === target.name)
      : undefined;
    const goBack = () => {
      void navigateToKeys(accountClient.signal).catch((err) => {
        if (!accountClient.signal?.aborted) setError((err as Error).message);
      });
    };
    return (
      <FlexBox direction={FlexBoxDirection.Column} style={{ height: '100vh' }}>
        <header className="app-header">
          <div className="app-header-inner page-width">
            <span className="app-title">OpenKCM</span>
            <span className="app-subtitle">Domain Key details</span>
          </div>
        </header>
        <div
          style={{
            flex: 1,
            overflow: 'auto',
            padding: '1.25rem 1.5rem',
            background: 'var(--sapBackgroundColor)'
          }}
        >
          <FlexBox
            direction={FlexBoxDirection.Column}
            className="page page-width"
            style={{ gap: 'var(--page-gap)', '--page-gap': '1.25rem' } as React.CSSProperties}
            data-ui5-compact-size
          >
            {error && (
              <MessageStrip design="Negative" onClose={() => setError(null)}>
                {error}
              </MessageStrip>
            )}
            <section className="keys-box" aria-label="Domain Key details">
              <div className="keys-box-header">
                <Button design="Transparent" icon="nav-back" onClick={goBack}>
                  Back to Keys
                </Button>
              </div>
              {loading ? (
                <FlexBox justifyContent={FlexBoxJustifyContent.Center} style={{ padding: '2rem' }}>
                  <BusyIndicator active size="M" />
                </FlexBox>
              ) : detailKey ? (
                <DomainKeyDetails
                  domainKey={detailKey}
                  namespace={domainKeyNamespace(detailKey)}
                  rootKeys={rootKeys}
                  serviceKeys={serviceKeys}
                  dataEncryptionKeys={dataEncryptionKeys}
                  accountNamespace={accountNamespace}
                />
              ) : (
                <MessageStrip design="Critical" hideCloseButton>
                  {target
                    ? `Domain Key ${target.name} was not found. It may have been deleted.`
                    : 'No Domain Key was selected.'}
                </MessageStrip>
              )}
            </section>
          </FlexBox>
        </div>
      </FlexBox>
    );
  }

  const canCreateDk = Boolean(accountName);
  const canCreateSk = mintable.length > 0;

  const busyActionFor = (target: DeleteTarget['kind'], name: string, namespace?: string): BusyActionKind =>
    pendingAction?.target === target &&
    pendingAction.name === name &&
    (!namespace || pendingAction.namespace === namespace)
      ? pendingAction.kind
      : null;

  const dkRootKeyOptions = visibleRootKeys;

  const dkNamespaceKey = namespaceDomainKey(domainKeysIn(dkNamespace));

  const dkDialogScope = dkEditing ? domainKeyScope(dkEditing) : dkScope;

  // Account level creates System keys only; namespace level creates Namespace and Instance ones.
  const dkScopeAllowed = (scope: DomainKeyScope) =>
    scope === 'System'
      ? !resourceNamespace
      : Boolean(resourceNamespace) && !(scope === 'Namespace' && dkNamespaceKey);

  const allSectionsCollapsed = SECTION_TIERS.every((tier) => collapsedSections[tier]);
  const applyCollapsedSections = (sections: Record<SectionTier, boolean>) => {
    setCollapsedSections(sections);
    writeCollapsedSections(sections);
  };
  const toggleSection = (tier: SectionTier) =>
    applyCollapsedSections({ ...collapsedSections, [tier]: !collapsedSections[tier] });
  const toggleAllSections = () =>
    applyCollapsedSections({ L1: !allSectionsCollapsed, L2: !allSectionsCollapsed, L3: !allSectionsCollapsed });

  const namespaceLabelFor = (namespace?: string) =>
    !resourceNamespace && namespace && namespace !== accountNamespace ? namespace : undefined;

  const renderDomainKeyCard = (dk: DomainKey) => {
    const namespace = domainKeyNamespace(dk);
    return (
      <DomainKeyCard
        key={`${namespace}/${dk.metadata.name}`}
        domainKey={dk}
        namespace={namespace}
        namespaceLabel={namespaceLabelFor(namespace)}
        rootKeys={rootKeys}
        accountNamespace={accountNamespace}
        busyAction={busyActionFor('DomainKey', dk.metadata.name, namespace)}
        onEditDk={() => openDkEditDialog(dk)}
        onActivateDk={() => setConfirmActivate({ name: dk.metadata.name, namespace })}
        onLifecycleToggleDk={() =>
          handleLifecycleToggle(
            { kind: 'DomainKey', name: dk.metadata.name, namespace },
            keyLifecycle(dk)
          )
        }
        onDeleteDk={() => setConfirmDelete({ kind: 'DomainKey', name: dk.metadata.name, namespace })}
        onDetailsDk={() => {
          void navigateToDomainKey(dk.metadata.name, namespace, accountClient.signal).catch((err) => {
            if (!accountClient.signal?.aborted) setError((err as Error).message);
          });
        }}
        readOnly={Boolean(resourceNamespace) && namespace !== resourceNamespace}
      />
    );
  };

  const createDkButton = (
    <Button design="Transparent" icon="sys-add" disabled={!canCreateDk} onClick={openDkDialog}>
      Create Domain Key
    </Button>
  );

  const domainKeyNamespaces = [...new Set(domainKeys.map(domainKeyNamespace))].sort();

  return (
    <FlexBox direction={FlexBoxDirection.Column} style={{ height: '100vh' }}>
      <header className="app-header">
        <div className="app-header-inner page-width">
          <span className="app-title">OpenKCM</span>
          <span className="app-subtitle">
            Account key management
          </span>
        </div>
      </header>
      <div
        style={{
          flex: 1,
          overflow: 'auto',
          padding: '1.25rem 1.5rem',
          background: 'var(--sapBackgroundColor)'
        }}
      >
        <FlexBox
          direction={FlexBoxDirection.Column}
          className="page page-width"
          style={{
            gap: 'var(--page-gap)',
            '--page-gap': '1.25rem',
            '--collapse-ms': `${COLLAPSE_MS}ms`
          } as React.CSSProperties}
          data-ui5-compact-size
        >
          <AccountHeader
            tenant={tenant}
            path={ctx.workspacePath}
            rootKeys={visibleRootKeys}
            domainKeys={domainKeys}
            serviceKeys={serviceKeys}
            dataEncryptionKeys={dataEncryptionKeys}
          />

          {error && (
            <MessageStrip design="Negative" onClose={() => setError(null)}>
              {error}
            </MessageStrip>
          )}
          {loading && (
            <FlexBox justifyContent={FlexBoxJustifyContent.Center} style={{ padding: '2rem' }}>
              <BusyIndicator active size="M" />
            </FlexBox>
          )}

          {!loading && (
            <section className="keys-box" aria-label="Keys">
              <div className="keys-box-header">
                <Button
                  design="Transparent"
                  icon={allSectionsCollapsed ? 'expand-all' : 'collapse-all'}
                  onClick={toggleAllSections}
                >
                  {allSectionsCollapsed ? 'Expand all' : 'Collapse all'}
                </Button>
              </div>
              <SectionHeader
                tier="L1"
                count={visibleRootKeys.length}
                collapsed={collapsedSections.L1}
                onToggle={() => toggleSection('L1')}
                rightContent={canManageL1 ? (
                  <AddRootKeyButton locked={rootKeysLocked} onAdd={openRkCreateDialog} />
                ) : undefined}
              />
              <Collapse open={!collapsedSections.L1} offset="var(--page-gap)">
                {visibleRootKeys.length === 0 ? (
                  <MessageStrip design="Information" hideCloseButton>
                    No Root Keys yet.
                  </MessageStrip>
                ) : (
                  <FlexBox direction={FlexBoxDirection.Column} style={{ gap: '0.75rem' }}>
                    {visibleRootKeys.map((rk) => (
                      <RootKeyCard
                        key={rootKeyId(rk)}
                        rk={rk}
                        canManage={canManageL1}
                        readOnly={rootKeysLocked}
                        busyAction={busyActionFor('RootKey', rk.metadata.name)}
                        onDelete={() => setConfirmDelete({ kind: 'RootKey', rootKey: rk })}
                        onDetails={() => setRkDetails(rk)}
                      />
                    ))}
                  </FlexBox>
                )}
              </Collapse>

              <SectionHeader tier="L2" count={domainKeys.length} collapsed={collapsedSections.L2} onToggle={() => toggleSection('L2')} rightContent={createDkButton} />
              <Collapse open={!collapsedSections.L2} offset="var(--page-gap)">
                {domainKeys.length === 0 ? (
                  <MessageStrip design="Information" hideCloseButton>
                    No Domain Keys yet.
                  </MessageStrip>
                ) : (
                  <FlexBox direction={FlexBoxDirection.Column} style={{ gap: '0.75rem' }}>
                    {domainKeyNamespaces.flatMap((namespace) => orderedDomainKeys(domainKeysIn(namespace))).map(renderDomainKeyCard)}
                  </FlexBox>
                )}
              </Collapse>

              <SectionHeader
                tier="L3"
                count={serviceKeys.length}
                collapsed={collapsedSections.L3}
                onToggle={() => toggleSection('L3')}
                rightContent={
                  resourceNamespace ? (
                    <Button design="Transparent" icon="sys-add" disabled={!canCreateSk} onClick={openSkDialog}>
                      Mint Service Key
                    </Button>
                  ) : (
                    <span className="muted section-hint">Select a namespace to mint Service Keys.</span>
                  )
                }
              />
              <Collapse open={!collapsedSections.L3} offset="var(--page-gap)">
                {serviceKeys.length === 0 ? (
                  <MessageStrip design={canCreateSk ? 'Information' : 'Critical'} hideCloseButton>
                    {canCreateSk ? 'No Service Keys yet.' : 'Waiting for a Domain Key.'}
                  </MessageStrip>
                ) : (
                  <FlexBox direction={FlexBoxDirection.Column} style={{ gap: '0.75rem' }}>
                    {serviceKeys.map((sk) => (
                      <ServiceKeyCard
                        key={`${sk.metadata.namespace}/${sk.metadata.name}`}
                        sk={sk}
                        namespaceLabel={namespaceLabelFor(sk.metadata.namespace)}
                        parent={domainKeys.find((dk) => dk.metadata.name === sk.spec.domainKeyRef && dk.metadata.namespace === parentNamespace(sk))}
                        deks={dataEncryptionKeys.filter((dek) => dek.spec.serviceKeyRef === sk.metadata.name && dek.metadata.namespace === sk.metadata.namespace)}
                        busyAction={busyActionFor('ServiceKey', sk.metadata.name, sk.metadata.namespace)}
                        onDelete={() => setConfirmDelete({ kind: 'ServiceKey', name: sk.metadata.name, namespace: sk.metadata.namespace! })}
                        onLifecycleToggle={() =>
                          handleLifecycleToggle(
                            { kind: 'ServiceKey', name: sk.metadata.name, namespace: sk.metadata.namespace! },
                            keyLifecycle(sk)
                          )
                        }
                        onAddDek={() => openDekDialog(sk)}
                        onDeleteDek={(dek) => setConfirmDelete({ kind: 'DEK', name: dek.metadata.name, namespace: dek.metadata.namespace! })}
                        onDekLifecycleToggle={(dek) =>
                          handleLifecycleToggle(
                            { kind: 'DEK', name: dek.metadata.name, namespace: dek.metadata.namespace! },
                            keyLifecycle(dek)
                          )
                        }
                        busyDekActionFor={(name) => busyActionFor('DEK', name)}
                        canAddDek={['PreActive', 'Active'].includes(keyLifecycle(sk))}
                      />
                    ))}
                  </FlexBox>
                )}
              </Collapse>
            </section>
          )}
        </FlexBox>
      </div>

      <Toast open={Boolean(success)} onClose={() => setSuccess(null)}>
        {success}
      </Toast>

      {/* Root Key dialog */}
      {rkOpen && canManageL1 && (
        <RootKeyWizard
          busy={rkBusy}
          takenNames={rootKeys.filter((rk) => rk.kind === 'AWSRootKey').map((rk) => rk.metadata.name)}
          onCancel={closeRkDialog}
          onCreate={handleCreateRootKey}
        />
      )}

      {/* Domain Key dialog */}
      <Dialog
        open={dkOpen}
        headerText={
          dkEditing
            ? `Edit Domain Key: ${dkEditing.metadata.name}`
            : 'Create Domain Key'
        }
        onClose={() => {
          setDkOpen(false);
          setDkEditing(null);
          setDkName('');
        }}
        footer={
          <Bar
            design="Footer"
            endContent={
              <>
                <Button
                  design="Transparent"
                  onClick={() => {
                    setDkOpen(false);
                    setDkEditing(null);
                    setDkName('');
                  }}
                >
                  Cancel
                </Button>
                <Button
                  design="Emphasized"
                  disabled={dkBusy || !dkValid || dkRootKeyLocked}
                  onClick={handleCreateDomainKey}
                >
                  {dkBusy ? (dkEditing ? 'Saving…' : 'Creating…') : dkEditing ? 'Save' : 'Create'}
                </Button>
              </>
            }
          />
        }
      >
        <FlexBox direction={FlexBoxDirection.Column} style={{ gap: '1rem', width: DIALOG_WIDTH, padding: '0.5rem 0' }}>
          <FlexBox direction={FlexBoxDirection.Column} style={{ gap: 2 }}>
            <Label required>Scope</Label>
            <SegmentedButton
              onSelectionChange={(e) => {
                const value = (e.detail.selectedItems[0] as HTMLElement | undefined)?.dataset.value;
                if (!dkEditing && (value === 'Namespace' || value === 'Instance')) changeDkScope(value);
              }}
            >
              {DOMAIN_KEY_SCOPES.map((scope) => (
                <SegmentedButtonItem
                  key={scope}
                  data-value={scope}
                  selected={dkDialogScope === scope}
                  disabled={dkEditing ? dkDialogScope !== scope : !dkScopeAllowed(scope)}
                >
                  {scope}
                </SegmentedButtonItem>
              ))}
            </SegmentedButton>
            <span style={{ fontSize: '0.7rem', color: 'var(--sapContent_LabelColor)' }}>
              {SCOPE_HINTS[dkDialogScope]}
            </span>
            {dkEditing ? (
              <span style={{ fontSize: '0.7rem', color: 'var(--sapContent_LabelColor)' }}>
                The scope cannot be changed after the key is created.
              </span>
            ) : (
              <>
                {dkScope !== 'System' && dkNamespaceKey && (
                  <span style={{ fontSize: '0.7rem', color: 'var(--sapContent_LabelColor)' }}>
                    Namespace is taken by {dkNamespaceKey.metadata.name}.
                  </span>
                )}
                <span style={{ fontSize: '0.7rem', color: 'var(--sapContent_LabelColor)' }}>
                  {resourceNamespace
                    ? 'To create a System key, select all namespaces.'
                    : 'To create a Namespace or Instance key, select a namespace.'}
                </span>
              </>
            )}
          </FlexBox>
          <FlexBox direction={FlexBoxDirection.Column} style={{ gap: 2 }}>
            <Label for="dk-name" required>Name</Label>
            <Input
              id="dk-name"
              value={dkName}
              readonly={Boolean(dkEditing)}
              placeholder={dkScope === 'Instance' ? 'e.g. mongodb-primary' : dkScope === 'System' ? 'e.g. shared' : `e.g. ${dkNamespace}`}
              onInput={(e) => setDkName(inputValue(e).toLowerCase())}
            />
            {!dkEditing && (
              <span style={{ fontSize: '0.7rem', color: 'var(--sapContent_LabelColor)' }}>{NAME_HINT}</span>
            )}
          </FlexBox>
          <FlexBox direction={FlexBoxDirection.Column} style={{ gap: 2 }}>
            <Label>Parent Root Key</Label>
            <Select disabled={!dkEditing || dkRootKeyLocked} onChange={(e) => setDkPrimaryId(selectedValue(e))}>
              <Option data-value="" icon="broken-link" selected={dkPrimaryId === ''}>
                Not linked
              </Option>
              {(dkEditing ? dkRootKeyOptions : []).map((rk) => {
                const id = rootKeyId(rk);
                return (
                  <Option
                    key={id}
                    data-value={id}
                    icon={providerIconName(rk.kind)}
                    additionalText={rk.provider}
                    selected={dkPrimaryId === id}
                  >
                    {rk.metadata.name}
                  </Option>
                );
              })}
            </Select>
            {!dkEditing && (
              <span style={{ fontSize: '0.7rem', color: 'var(--sapContent_LabelColor)' }}>
                Link a root key later with Edit, then activate the Domain Key.
              </span>
            )}
            {dkEditing && keyLifecycle(dkEditing) === 'PreActive' && (
              <span style={{ fontSize: '0.7rem', color: 'var(--sapContent_LabelColor)' }}>
                After linking a root key, activate this Domain Key. The keys below it follow.
              </span>
            )}
            {dkRootKeyLocked && (
              <span style={{ fontSize: '0.7rem', color: 'var(--sapContent_LabelColor)' }}>
                The root key of a linked Domain Key cannot be changed yet.
              </span>
            )}
          </FlexBox>
        </FlexBox>
      </Dialog>

      {/* Service Key dialog */}
      <Dialog
        open={skOpen}
        headerText="Mint Service Key"
        onClose={() => {
          setSkOpen(false);
          setSkName('');
        }}
        footer={
          <Bar
            design="Footer"
            endContent={
              <>
                <Button
                  design="Transparent"
                  onClick={() => {
                    setSkOpen(false);
                    setSkName('');
                  }}
                >
                  Cancel
                </Button>
                <Button
                  design="Emphasized"
                  disabled={skBusy || !RFC_1123.test(skName) || !canCreateSk || !skDomainKey || !RFC_1123.test(skTargetNamespace)}
                  onClick={handleCreateServiceKey}
                >
                  {skBusy ? 'Creating…' : 'Mint'}
                </Button>
              </>
            }
          />
        }
      >
        <FlexBox direction={FlexBoxDirection.Column} style={{ gap: '1rem', width: DIALOG_WIDTH, padding: '0.5rem 0' }}>
          <FormField
            id="sk-name"
            label="Name"
            required
            value={skName}
            placeholder="e.g. mongodb-primary"
            hint={NAME_HINT}
            onChange={(v) => setSkName(v.toLowerCase())}
          />
          <FlexBox direction={FlexBoxDirection.Column} style={{ gap: 2 }}>
            <Label required>Parent Domain Key</Label>
            {mintable.length === 0 ? (
              <Input value="No Domain Key available" readonly />
            ) : (
              <Select onChange={(e) => setSkDomainKeyName(selectedValue(e))}>
                {!skDomainKey && (
                  <Option data-value="" selected>
                    Pick a Domain Key
                  </Option>
                )}
                {mintable.map((dk) => (
                  <Option
                    key={`${dk.metadata.namespace}/${dk.metadata.name}`}
                    data-value={`${dk.metadata.namespace}/${dk.metadata.name}`}
                    additionalText={scopeLabel(dk)}
                    selected={skDomainKeyName === `${dk.metadata.namespace}/${dk.metadata.name}`}
                  >
                    {dk.metadata.name}
                  </Option>
                ))}
              </Select>
            )}
            {skDomainKey && (
              <span style={{ fontSize: '0.7rem', color: 'var(--sapContent_LabelColor)' }}>
                {scopeLabel(skDomainKey)}
              </span>
            )}
          </FlexBox>
        </FlexBox>
      </Dialog>

      {/* Confirm delete dialog */}
      <Dialog
        open={Boolean(confirmDelete) && (confirmDelete?.kind !== 'RootKey' || canDeleteRoot(confirmDelete.rootKey))}
        headerText={`Delete ${deleteLabel}`}
        onClose={() => setConfirmDelete(null)}
        footer={
          <Bar
            design="Footer"
            endContent={
              <>
                <Button design="Transparent" onClick={() => setConfirmDelete(null)}>
                  Cancel
                </Button>
                <Button
                  design="Negative"
                  disabled={!confirmDelete || Boolean(deleteDependents) || pendingAction?.kind === 'delete'}
                  onClick={handleConfirmDelete}
                >
                  {pendingAction?.kind === 'delete' ? 'Deleting…' : 'Delete'}
                </Button>
              </>
            }
          />
        }
      >
        <FlexBox
          direction={FlexBoxDirection.Column}
          style={{ gap: '0.75rem', width: CONFIRM_DIALOG_WIDTH, padding: '0.5rem 0' }}
        >
          {deleteDependents ? (
            <>
              <MessageStrip design="Negative" hideCloseButton>
                {deleteBlockedMessage}
              </MessageStrip>
              <FlexBox style={{ gap: 4, flexWrap: 'wrap' }}>
                {deleteDependents.names.map((n) => (
                  <Chip key={n} text={n} kind={deleteDependents.kindLabel} />
                ))}
              </FlexBox>
            </>
          ) : (
            <>
              <MessageStrip design="Critical" hideCloseButton>
                Deleting a {deleteLabel} removes it from this account. No other resources currently
                reference it.
              </MessageStrip>
              <div>
                Delete <strong>{deleteTargetName || `this ${deleteLabel}`}</strong>?
              </div>
            </>
          )}
        </FlexBox>
      </Dialog>

      {/* Confirm suspend dialog */}
      <Dialog
        open={Boolean(confirmSuspend)}
        headerText={`Suspend ${confirmSuspend ? deleteKindLabel(confirmSuspend.kind) : ''}`}
        onClose={() => setConfirmSuspend(null)}
        footer={
          <Bar
            design="Footer"
            endContent={
              <>
                <Button design="Transparent" onClick={() => setConfirmSuspend(null)}>
                  Cancel
                </Button>
                <Button
                  design="Negative"
                  disabled={!confirmSuspend || pendingAction?.kind === 'lifecycle'}
                  onClick={handleConfirmSuspend}
                >
                  {pendingAction?.kind === 'lifecycle' ? 'Suspending…' : 'Suspend'}
                </Button>
              </>
            }
          />
        }
      >
        <FlexBox
          direction={FlexBoxDirection.Column}
          style={{ gap: '0.75rem', width: CONFIRM_DIALOG_WIDTH, padding: '0.5rem 0' }}
        >
          <MessageStrip design="Critical" hideCloseButton>
            Suspending turns only this key off. Keys under it are not changed. You can resume it later.
          </MessageStrip>
          <div>
            Suspend{' '}
            <strong>
              {confirmSuspend?.name ?? ''}
            </strong>
            ?
          </div>
        </FlexBox>
      </Dialog>

      <Dialog
        open={Boolean(confirmActivate)}
        headerText="Activate Domain Key"
        onClose={() => setConfirmActivate(null)}
        footer={
          <Bar
            design="Footer"
            endContent={
              <>
                <Button design="Transparent" onClick={() => setConfirmActivate(null)}>
                  Cancel
                </Button>
                <Button
                  design="Emphasized"
                  disabled={!confirmActivate || pendingAction?.kind === 'activate'}
                  onClick={handleConfirmActivate}
                >
                  Activate
                </Button>
              </>
            }
          />
        }
      >
        <FlexBox
          direction={FlexBoxDirection.Column}
          style={{ gap: '0.75rem', width: CONFIRM_DIALOG_WIDTH, padding: '0.5rem 0' }}
        >
          <MessageStrip design="Information" hideCloseButton>
            Activation is permanent. You can suspend an active key later, but it cannot go back to PreActive.
          </MessageStrip>
          <div>
            Activate <strong>{confirmActivate?.name ?? ''}</strong>?
          </div>
          <div style={{ color: 'var(--sapContent_LabelColor)' }}>{activationImpact}</div>
        </FlexBox>
      </Dialog>

      <RootKeyDetailsDialog
        rk={rkDetails && (rootKeys.find((key) => rootKeyListId(key) === rootKeyListId(rkDetails)) ?? null)}
        onClose={() => setRkDetails(null)}
      />

      {/* DEK creation dialog */}
      <Dialog
        open={dekOpen}
        headerText="Add Data Key"
        onClose={() => {
          setDekOpen(false);
          setDekName('');
        }}
        footer={
          <Bar
            design="Footer"
            endContent={
              <>
                <Button
                  design="Transparent"
                  onClick={() => {
                    setDekOpen(false);
                    setDekName('');
                  }}
                >
                  Cancel
                </Button>
                <Button
                  design="Emphasized"
                  disabled={dekBusy || !RFC_1123.test(dekName) || !dekParent}
                  onClick={handleCreateDek}
                >
                  {dekBusy ? 'Creating…' : 'Create'}
                </Button>
              </>
            }
          />
        }
      >
        <FlexBox direction={FlexBoxDirection.Column} style={{ gap: '1rem', width: DIALOG_WIDTH, padding: '0.5rem 0' }}>
          <FormField
            id="dek-name"
            label="Name"
            required
            value={dekName}
            placeholder={dekParent ? `e.g. ${dekParent.metadata.name}-dek` : 'e.g. workload-dek'}
            hint={NAME_HINT}
            onChange={(v) => setDekName(v.toLowerCase())}
          />
          <FlexBox direction={FlexBoxDirection.Column} style={{ gap: 2 }}>
            <Label>Parent Service Key</Label>
            <Input value={dekParent?.metadata.name ?? ''} readonly />
          </FlexBox>
        </FlexBox>
      </Dialog>
    </FlexBox>
  );
};

export default App;
