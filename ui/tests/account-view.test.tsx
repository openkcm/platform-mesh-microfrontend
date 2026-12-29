// @vitest-environment jsdom
import { Children, StrictMode, cloneElement } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RuntimeContext } from '../src/lib/luigi';
const api = vi.hoisted(() => ({
  initialContext: null as RuntimeContext | null,
  context: undefined as undefined | ((context: RuntimeContext) => void),
  rootEvent: undefined as undefined | (() => void),
  createRoot: vi.fn(), removeRoot: vi.fn(),
  services: vi.fn(), all: vi.fn(), list: vi.fn(), roots: vi.fn(), tenants: vi.fn(), remove: vi.fn(),
  createDomain: vi.fn(), createService: vi.fn(), createData: vi.fn(), navigate: vi.fn(), back: vi.fn(), stop: vi.fn(),
  linkRoot: vi.fn(), unlinkRoot: vi.fn(), setDomainLifecycle: vi.fn(), activate: vi.fn()
}));
vi.mock('../src/lib/luigi', async (original) => ({
  ...await original<typeof import('../src/lib/luigi')>(),
  emptyRuntimeContext: () => api.initialContext ?? {source:'pending',graphqlUrl:null,token:null,workspacePath:null,namespace:null,accountNamespace:'default',viewLevel:'account'},
  subscribeToLuigi: (listener: typeof api.context) => { api.context = listener; return () => {}; },
  navigateToDomainKey: api.navigate,
  navigateToKeys: api.back
}));
vi.mock('../src/lib/kcp', async (original) => ({
  ...await original<typeof import('../src/lib/kcp')>(),
  listTenants: api.tenants, listRootKeys: api.roots,
  listAllDomainKeys: api.all, listDomainKeys: api.list,
  listAllServiceKeys: api.services,
  listAllDataEncryptionKeys: async () => [],
  listServiceKeys: async () => ({items:[], resourceVersion:null}), listDataEncryptionKeys: async () => [],
  subscribeDomainKeys: () => api.stop, subscribeServiceKeys: () => api.stop,
  subscribeRootKeys: (_client:unknown,_namespace:unknown,onEvent:()=>void) => { api.rootEvent=onEvent; return api.stop; },
  createAWSRootKey: api.createRoot,
  deleteRootKey: api.removeRoot, subscribeDataEncryptionKeys: () => api.stop,
  setDomainKeyLifecycle: api.setDomainLifecycle, activateDomainKey: api.activate,
  deleteDomainKey: api.remove, linkDomainKeyRoot: api.linkRoot, unlinkDomainKeyRoot: api.unlinkRoot, createDomainKey: api.createDomain, createServiceKey: api.createService, createDataEncryptionKey: api.createData
}));
vi.mock('@ui5/webcomponents-base/dist/asset-registries/Icons.js', () => ({ registerIcon: () => {} }));
vi.mock('@ui5/webcomponents-react', () => {
  const box = ({children}: any) => <div>{children}</div>;
  return {
    FlexBox:box, Card:box, Bar:({children,endContent}:any)=><div>{children}{endContent}</div>,
    Button:({children,onClick,disabled,tooltip,className}:any)=><button disabled={disabled} onClick={onClick} aria-label={tooltip} className={className}>{children || tooltip}</button>,
    Dialog:({open,children,footer,headerText}:any)=>open?<div role="dialog"><h2>{headerText}</h2>{children}{footer}</div>:null,
    CardHeader:({titleText}:any)=><h3>{titleText}</h3>, Title:box, Label:({children,for:id}:any)=><label htmlFor={id}>{children}</label>,
    MessageStrip:box, ObjectStatus:box, Toast:({open,children}:any)=>open?<div>{children}</div>:null,
    Popover:({open,children}:any)=>open?<div data-popover>{children}</div>:null, Icon:()=>null, BusyIndicator:()=>null,
    IllustratedMessage:({titleText}:any)=><div>{titleText}</div>,
    Input:({value,onInput,id,readonly}:any)=><input id={id} value={value} readOnly={readonly} onChange={onInput}/>,
    Select:({children,onChange,disabled}:any)=><select disabled={disabled} value={(Children.toArray(children).find((child:any)=>child.props.selected) as any)?.props['data-value'] ?? ''} onChange={event=>onChange?.({detail:{selectedOption:event.target.selectedOptions[0]}})}>{children}</select>,
    Option:({children,...props}:any)=><option value={props['data-value']} data-value={props['data-value']}>{children}</option>,
    SegmentedButton:({children,onSelectionChange}:any)=><div role="group">{Children.map(children,(child:any)=>cloneElement(child,{onPick:(item:HTMLElement)=>onSelectionChange?.({detail:{selectedItems:[item]}})}))}</div>,
    SegmentedButtonItem:({children,selected,disabled,onPick,...props}:any)=><button type="button" data-value={props['data-value']} aria-pressed={Boolean(selected)} disabled={disabled} onClick={event=>onPick?.(event.currentTarget)}>{children}</button>,
    FlexBoxAlignItems:{}, FlexBoxDirection:{}, FlexBoxJustifyContent:{}
  };
});
import App from '../src/App';
import { extractRuntimeContext } from '../src/lib/luigi';
const context = (account: string, namespace: string | null = null): RuntimeContext => ({
  source:'luigi', graphqlUrl:'https://portal.test/gateway/api/clusters/root:orgs:showroom/graphql',
  token:'test-user', workspacePath:`root:orgs:showroom:${account}`, namespace, accountNamespace:'default', viewLevel:'namespace'
});
const key = (namespace: string, name = 'equal-name') => ({metadata:{name,namespace},spec:{tenantNameRef:'a',scope:'Instance',lifecycle:'Active'},status:{cryptoState:{lifecycleState:'Active'}}});
const snapshot = (items: any[]) => ({items,resourceVersion:null});
const systemKey = (name = 'shared') => ({metadata:{name,namespace:'default'},spec:{tenantNameRef:'a',scope:'System',lifecycle:'Active'},status:{cryptoState:{lifecycleState:'Active'}}});
const listByNamespace = (rows: Record<string, any[]>) => api.list.mockImplementation(async (_client: unknown, namespace: string) => snapshot(rows[namespace] ?? []));
const activeRoot = {kind:'AWSRootKey',provider:'AWS',metadata:{name:'aws',namespace:'default'},
  spec:{tenantNameRef:'a',lifecycle:'Active'},status:{cryptoState:{lifecycleState:'Active'}}};
const change = (next: RuntimeContext) => act(() => api.context?.(next));
const scopeSwitch = (dialog: HTMLElement) => within(within(dialog).getByRole('group'));
const pressed = (button: HTMLElement) => button.getAttribute('aria-pressed') === 'true';
beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ok:true,json:async()=>[{resource:'l1keyaccesses',name:'account-l1',actions:['manage_l1']}]}));
  api.createRoot.mockReset(); api.removeRoot.mockReset();
  vi.clearAllMocks(); api.initialContext = null; api.all.mockResolvedValue(snapshot([])); api.list.mockResolvedValue(snapshot([]));
  api.services.mockResolvedValue(snapshot([])); api.roots.mockResolvedValue([]); api.tenants.mockResolvedValue([]);
  api.remove.mockResolvedValue(undefined); api.createDomain.mockResolvedValue(undefined);
  api.createService.mockResolvedValue(undefined); api.createData.mockResolvedValue(undefined);
  api.navigate.mockResolvedValue(undefined); api.back.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('lists all namespaces and keeps native namespace filters', async () => {
  render(<App/>); change(context('a'));
  await waitFor(() => expect(api.all).toHaveBeenCalled());
  expect(screen.getAllByText('Create Domain Key').every((button) => !(button as HTMLButtonElement).disabled)).toBe(true);
  change(context('a','team-a'));
  await waitFor(() => expect(api.list).toHaveBeenCalledWith(expect.objectContaining({workspacePath:'root:orgs:showroom:a'}),'team-a'));
  expect(screen.getAllByText('Create Domain Key').every((button) => !(button as HTMLButtonElement).disabled)).toBe(true);
});

it('uses the row namespace for delete with equal names across namespaces', async () => {
  api.all.mockResolvedValue(snapshot([key('team-a'),key('team-b')]));
  render(<App/>); change(context('a'));
  await screen.findByText('Namespace: team-b');
  fireEvent.click(screen.getAllByLabelText('Delete Domain Key')[1]);
  fireEvent.click(screen.getByText('Delete', {selector:'button'}));
  await waitFor(() => expect(api.remove).toHaveBeenCalledWith(expect.objectContaining({workspacePath:'root:orgs:showroom:a'}),'team-b','equal-name'));
});

it('prefers the account kcpPath and raw native namespace instead of the account display name', () => {
  const ctx = extractRuntimeContext({kcpPath:'root:orgs:showroom:new-account', entityName:'account-display', openkcmLevel:'namespace', namespaceId:'old',portalContext:{crdGatewayApiUrl:'https://portal.test/gateway/api/clusters/root:orgs:showroom:old-account/graphql'}}, 'luigi', {namespace:'-all-'});
  expect(ctx.workspacePath).toBe('root:orgs:showroom:new-account');
  expect(ctx.namespace).toBeNull();
});

it('aborts the old account and rejects a late list response after an account switch', async () => {
  let finish!: (rows:any) => void;
  api.all.mockImplementationOnce(() => new Promise(resolve => {finish=resolve;}));
  render(<App/>); change({...context('a'), viewLevel:'account'});
  await waitFor(() => expect(api.all).toHaveBeenCalledTimes(1));
  const oldClient=api.all.mock.calls[0][0];
  api.all.mockResolvedValue(snapshot([key('team-b','new-account-key')]));
  change({...context('b'), viewLevel:'account'});
  await screen.findByText('new-account-key');
  expect(oldClient.signal.aborted).toBe(true); expect(api.stop).toHaveBeenCalled();
  await act(async () => finish(snapshot([key('team-a','old-account-key')])));
  expect(screen.queryByText('old-account-key')).toBeNull();
});

it('closes old account dialogs and ignores a late delete error', async () => {
  let fail!: (error:Error) => void;
  api.remove.mockImplementationOnce(() => new Promise((_resolve,reject) => {fail=reject;}));
  api.all.mockResolvedValue(snapshot([key('team-a')]));
  render(<App/>); change({...context('a'), viewLevel:'account'});
  await screen.findByText('Namespace: team-a');
  fireEvent.click(screen.getByLabelText('Delete Domain Key'));
  fireEvent.click(screen.getByText('Delete', {selector:'button'}));
  await waitFor(() => expect(api.remove).toHaveBeenCalled());
  api.all.mockResolvedValue(snapshot([])); change({...context('b'), viewLevel:'account'});
  await act(async () => fail(new Error('old-account-error')));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText(/old-account-error/)).toBeNull();
});

it('rejects an unresolved gateway account placeholder without any resource request', async () => {
  const ctx = extractRuntimeContext({accountId:'Display name',openkcmLevel:'namespace',portalContext:{crdGatewayApiUrl:'https://portal.test/gateway/api/clusters/:accountId/graphql'}}, 'luigi');
  expect(ctx.workspacePath).toBeNull();
  render(<App/>); change(ctx);
  await screen.findByText('No GraphQL gateway');
  expect(api.all).not.toHaveBeenCalled(); expect(api.tenants).not.toHaveBeenCalled();
});

it('ignores a late delete success after an account switch', async () => {
  let finish!: () => void;
  api.remove.mockImplementationOnce(() => new Promise<void>(resolve => {finish=resolve;}));
  api.all.mockResolvedValue(snapshot([key('team-a')]));
  render(<App/>); change({...context('a'),viewLevel:'account'});
  await screen.findByText('Namespace: team-a');
  fireEvent.click(screen.getByLabelText('Delete Domain Key'));
  fireEvent.click(screen.getByText('Delete', {selector:'button'}));
  await waitFor(() => expect(api.remove).toHaveBeenCalled());
  api.all.mockResolvedValue(snapshot([])); change({...context('b'),viewLevel:'account'});
  await act(async () => finish());
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText(/is being deleted/)).toBeNull();
});


it('creates a live account client for each StrictMode effect setup', async () => {
  api.initialContext = context('a');
  api.all.mockResolvedValue(snapshot([key('team-a', 'strict-mode-key')]));
  render(<StrictMode><App/></StrictMode>);
  await screen.findByText('strict-mode-key');
  const client = api.all.mock.calls.at(-1)![0];
  expect(client.signal.aborted).toBe(false);
  expect(client.workspacePath).toBe('root:orgs:showroom:a');
  cleanup();
  expect(client.signal.aborted).toBe(true);
});


it('shows each ServiceKey namespace when names and parent names match at all namespaces', async () => {
  api.all.mockResolvedValue(snapshot([key('team-a', 'equal-parent'), key('team-b', 'equal-parent')]));
  api.services.mockResolvedValue(snapshot(['team-a', 'team-b'].map(namespace => ({
    metadata: {name: 'equal-service', namespace},
    spec: {domainKeyRef: 'equal-parent', lifecycle: 'Active'}
  }))));
  render(<App/>); change(context('a'));
  const names = await screen.findAllByText('equal-service', {selector: '.key-name'});
  expect(names).toHaveLength(2);
  for (const [index, namespace] of ['team-a', 'team-b'].entries()) {
    const card = names[index].closest('.key-card-header')!.parentElement!;
    expect(within(card).getByText('Namespace: ' + namespace)).toBeTruthy();
    expect(within(card).getByText('equal-parent')).toBeTruthy();
  }
});


it('lists Domain Keys without namespace headings and never names the account namespace', async () => {
  api.all.mockResolvedValue(snapshot([systemKey('shared'), key('team-a', 'team-key')]));
  render(<App/>); change(context('a'));
  await screen.findByText('team-key', {selector: '.key-name'});
  expect(document.querySelector('.namespace-group')).toBeNull();
  expect(screen.queryByText('Namespace: default')).toBeNull();
  expect(screen.queryByText(/System keys, read-only/)).toBeNull();
  expect(screen.getAllByText('Namespace: team-a')).toHaveLength(1);
});

it('does not repeat the selected namespace on Domain Key cards', async () => {
  listByNamespace({'default': [systemKey('shared')], 'team-a': [key('team-a', 'team-key')]});
  render(<App/>); change(context('a', 'team-a'));
  await screen.findByText('team-key', {selector: '.key-name'});
  expect(document.querySelector('.namespace-group')).toBeNull();
  expect(screen.queryByText(/^Namespace:/)).toBeNull();
});

it('greys the actions of a System key outside all namespaces and puts the reason beside them', async () => {
  listByNamespace({'default': [systemKey('shared')], 'team-a': [key('team-a', 'team-key')]});
  render(<App/>); change(context('a', 'team-a'));
  const card = (await screen.findByText('shared', {selector: '.key-name'})).closest('.key-card-content') as HTMLElement;
  expect(within(card).getByText('Scope: System')).toBeTruthy();
  const actions =
    within(card).getAllByLabelText('To change a System key, select all namespaces.') as HTMLButtonElement[];
  expect(actions).toHaveLength(3);
  expect(actions.every((button) => button.classList.contains('locked-action'))).toBe(true);
  expect(within(card).getByText('Suspend', {selector: 'button'})).toBe(actions[0]);
  expect(card.querySelector('.key-card-header .key-note')?.textContent)
    .toBe('To change a System key, select all namespaces.');
  expect(card.querySelector('.key-card-body .key-note')).toBeNull();
  const own =
    (await screen.findByText('team-key', {selector: '.key-name'})).closest('.key-card-content') as HTMLElement;
  const ownDelete = within(own).getByLabelText('Delete Domain Key') as HTMLButtonElement;
  expect(ownDelete.disabled).toBe(false);
  expect(ownDelete.classList.contains('locked-action')).toBe(false);
  expect(own.querySelector('.key-note')).toBeNull();
});

it('keeps the actions of a System key clickable and answers a click with what to do instead', async () => {
  listByNamespace({'default': [systemKey('shared')], 'team-a': [key('team-a', 'team-key')]});
  render(<App/>); change(context('a', 'team-a'));
  const card = (await screen.findByText('shared', {selector: '.key-name'})).closest('.key-card-content') as HTMLElement;
  const actions =
    within(card).getAllByLabelText('To change a System key, select all namespaces.') as HTMLButtonElement[];
  expect(document.querySelector('[data-popover]')).toBeNull();
  for (const [button, verb] of [[actions[0], 'suspend'], [actions[1], 'edit'], [actions[2], 'delete']] as const) {
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(document.querySelector('[data-popover]')?.textContent).toBe(`To ${verb} a System key, select all namespaces.`);
  }
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(api.remove).not.toHaveBeenCalled();
});

it('shows no read-only note on a System key while all namespaces are selected', async () => {
  api.all.mockResolvedValue(snapshot([systemKey('shared')]));
  render(<App/>); change(context('a'));
  const card = (await screen.findByText('shared', {selector: '.key-name'})).closest('.key-card-content') as HTMLElement;
  expect(within(card).getByText('Scope: System')).toBeTruthy();
  expect(card.querySelector('.key-note')).toBeNull();
  const edit = within(card).getByLabelText('Edit Domain Key') as HTMLButtonElement;
  expect(edit.disabled).toBe(false);
  expect(edit.classList.contains('locked-action')).toBe(false);
  fireEvent.click(edit);
  expect(document.querySelector('[data-popover]')).toBeNull();
  expect(screen.getByRole('dialog')).toBeTruthy();
});

it('shows no Key ID on any card', async () => {
  api.roots.mockResolvedValue([activeRoot]);
  api.all.mockResolvedValue(snapshot([
    {...key('team-a', 'domain-key'), status: {cryptoState: {lifecycleState: 'Active', id: 'dk-id-0001'}}}
  ]));
  api.services.mockResolvedValue(snapshot([{
    metadata: {name: 'service-key', namespace: 'team-a'}, spec: {domainKeyRef: 'domain-key', lifecycle: 'Active'},
    status: {cryptoState: {lifecycleState: 'Active', id: 'sk-id-0001'}}
  }]));
  render(<App/>); change(context('a'));
  await screen.findByText('service-key', {selector: '.key-name'});
  expect(screen.queryByText('Key ID')).toBeNull();
  expect(screen.queryByText('dk-id-0001')).toBeNull();
  expect(screen.queryByText('sk-id-0001')).toBeNull();
});

it('does not name the account namespace on a Service Key', async () => {
  api.all.mockResolvedValue(snapshot([systemKey('shared')]));
  api.services.mockResolvedValue(snapshot([{metadata: {name: 'svc', namespace: 'default'}, spec: {domainKeyRef: 'shared', lifecycle: 'Active'}}]));
  render(<App/>); change(context('a'));
  await screen.findByText('svc', {selector: '.key-name'});
  expect(screen.queryByText('Namespace: default')).toBeNull();
});

const renderAllTiers = async () => {
  api.roots.mockResolvedValue([activeRoot]);
  api.all.mockResolvedValue(snapshot([key('team-a', 'domain-key')]));
  api.services.mockResolvedValue(snapshot([{metadata: {name: 'service-key', namespace: 'team-a'}, spec: {domainKeyRef: 'domain-key', lifecycle: 'Active'}, status: {cryptoState: {lifecycleState: 'Active'}}}]));
  render(<App/>); change(context('a'));
  await screen.findByText('service-key', {selector: '.key-name'});
};
const visible = (name: string) => {
  const element = screen.queryByText(name, {selector: '.key-name'});
  return element !== null && element.closest('[hidden]') === null;
};

it.each([
  ['Root Keys', 'aws'],
  ['Domain Keys', 'domain-key'],
  ['Service Keys', 'service-key']
])('collapses and expands the %s section on its own', async (title, shown) => {
  await renderAllTiers();
  const others = ['aws', 'domain-key', 'service-key'].filter(name => name !== shown);
  fireEvent.click(screen.getByLabelText('Collapse ' + title));
  await waitFor(() => expect(visible(shown)).toBe(false));
  expect(others.every(visible)).toBe(true);
  fireEvent.click(screen.getByLabelText('Expand ' + title));
  expect(visible(shown)).toBe(true);
});

it('keeps the section actions reachable while a section is collapsed', async () => {
  await renderAllTiers();
  fireEvent.click(screen.getByLabelText('Collapse Domain Keys'));
  expect((screen.getByText('Create Domain Key') as HTMLButtonElement).disabled).toBe(false);
});

it('collapses and expands every section with one button', async () => {
  await renderAllTiers();
  fireEvent.click(screen.getByText('Collapse all'));
  await waitFor(() => expect(['aws', 'domain-key', 'service-key'].some(visible)).toBe(false));
  expect(screen.getByText('Root Keys')).toBeTruthy();
  fireEvent.click(screen.getByText('Expand all'));
  expect(['aws', 'domain-key', 'service-key'].every(visible)).toBe(true);
});

it('puts Collapse all in the header of a box that holds every key section', async () => {
  await renderAllTiers();
  const button = screen.getByText('Collapse all');
  expect(button.closest('.app-header')).toBeNull();
  const box = button.closest('.keys-box')!;
  expect(box).not.toBeNull();
  const header = box.querySelector('.keys-box-header')!;
  expect(header.contains(button)).toBe(true);
  const sections = box.querySelectorAll('.section-header');
  expect(sections).toHaveLength(3);
  expect(header.compareDocumentPosition(sections[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('offers Expand all once every section was collapsed one by one', async () => {
  await renderAllTiers();
  for (const title of ['Root Keys', 'Domain Keys', 'Service Keys']) fireEvent.click(screen.getByLabelText('Collapse ' + title));
  expect(screen.getByText('Expand all')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('Expand Root Keys'));
  expect(screen.getByText('Collapse all')).toBeTruthy();
});

it('keeps a section on screen while it collapses, then hides it', async () => {
  await renderAllTiers();
  fireEvent.click(screen.getByLabelText('Collapse Domain Keys'));
  expect(visible('domain-key')).toBe(true);
  await waitFor(() => expect(visible('domain-key')).toBe(false));
});

it('marks an open section as open from the first render', async () => {
  await renderAllTiers();
  const body = screen.getByText('domain-key', {selector: '.key-name'}).closest('.collapse')!;
  expect(body.classList.contains('collapse-open')).toBe(true);
});

it('does not rebuild a section when it is reopened', async () => {
  await renderAllTiers();
  const before = screen.getByText('domain-key', {selector: '.key-name'});
  fireEvent.click(screen.getByLabelText('Collapse Domain Keys'));
  await waitFor(() => expect(visible('domain-key')).toBe(false));
  fireEvent.click(screen.getByLabelText('Expand Domain Keys'));
  expect(screen.getByText('domain-key', {selector: '.key-name'})).toBe(before);
});

it('builds a section that starts collapsed only when it is first opened', async () => {
  sessionStorage.setItem('openkcm.section.L2.collapsed', '1');
  await renderAllTiers();
  expect(screen.queryByText('domain-key', {selector: '.key-name'})).toBeNull();
  fireEvent.click(screen.getByLabelText('Expand Domain Keys'));
  expect(visible('domain-key')).toBe(true);
});

it('has no fold on a Domain Key card and always shows its body', async () => {
  await renderAllTiers();
  expect(screen.queryByLabelText('Collapse')).toBeNull();
  expect(screen.queryByLabelText('Expand')).toBeNull();
  expect(document.querySelector('.card-toggle')).toBeNull();
  expect(screen.getByText('Parent Root Key').closest('[hidden]')).toBeNull();
});

it('opens a collapsed section with an animation step', async () => {
  await renderAllTiers();
  fireEvent.click(screen.getByLabelText('Collapse Domain Keys'));
  await waitFor(() => expect(visible('domain-key')).toBe(false));
  fireEvent.click(screen.getByLabelText('Expand Domain Keys'));
  const body = screen.getByText('domain-key', {selector: '.key-name'}).closest('.collapse')!;
  await waitFor(() => expect(body.classList.contains('collapse-open')).toBe(true));
});

it('reports each section toggle as expanded or collapsed', async () => {
  await renderAllTiers();
  const toggle = () => screen.getByLabelText(/^(Collapse|Expand) Root Keys$/);
  expect(toggle().getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(toggle());
  expect(toggle().getAttribute('aria-expanded')).toBe('false');
  expect(toggle().getAttribute('aria-label')).toBe('Expand Root Keys');
});

it('toggles a section when its title is clicked', async () => {
  await renderAllTiers();
  fireEvent.click(screen.getByText('Domain Keys'));
  await waitFor(() => expect(visible('domain-key')).toBe(false));
  fireEvent.click(screen.getByText('Domain Keys'));
  expect(visible('domain-key')).toBe(true);
});

it('remembers collapsed sections after a reload', async () => {
  await renderAllTiers();
  fireEvent.click(screen.getByLabelText('Collapse Domain Keys'));
  cleanup();
  await renderAllTiers();
  expect(visible('domain-key')).toBe(false);
  expect(visible('aws')).toBe(true);
  expect(screen.getByLabelText('Expand Domain Keys')).toBeTruthy();
});

it('shows all four tiers together in the account page', async () => {
  api.roots.mockResolvedValue([{kind:'AWSRootKey',provider:'AWS',metadata:{name:'account-root',namespace:'default'},spec:{lifecycle:'Active'},status:{cryptoState:{lifecycleState:'Active'}}}]);
  api.all.mockResolvedValue(snapshot([key('team-a','domain-key')]));
  api.services.mockResolvedValue(snapshot([{metadata:{name:'service-key',namespace:'team-a'},spec:{domainKeyRef:'domain-key',lifecycle:'Active'},status:{cryptoState:{lifecycleState:'Active'}}}]));
  render(<App/>); change({...context('a'),viewLevel:'account'});
  await screen.findByText('service-key',{selector:'.key-name'});
  expect(screen.getByText('account-root',{selector:'.key-name'})).toBeTruthy();
  expect(screen.getByText('domain-key',{selector:'.key-name'})).toBeTruthy();
  expect(screen.queryByText('Register Root Key')).toBeNull();
  expect(screen.queryByText('Mint Service Key')).toBeNull();
  fireEvent.click(screen.getByText('Add Data Key'));
  expect(screen.getByRole('dialog')).toBeTruthy();
});

const parentRoot = (dialog: HTMLElement) => within(dialog).getByRole('combobox') as HTMLSelectElement;
const openCreateDomainKey = () => { fireEvent.click(screen.getAllByText('Create Domain Key')[0]); return screen.getByRole('dialog'); };

it('creates a DomainKey in the selected namespace without asking for one', async () => {
  render(<App/>); change(context('a','team-b'));
  await waitFor(()=>expect(api.list).toHaveBeenCalled());
  const dialog=openCreateDomainKey();
  expect(within(dialog).queryByLabelText('Namespace')).toBeNull();
  expect(within(dialog).queryByText('Where')).toBeNull();
  fireEvent.click(within(dialog).getByText('Create',{selector:'button'}));
  await waitFor(()=>expect(api.createDomain).toHaveBeenCalledWith(expect.objectContaining({workspacePath:'root:orgs:showroom:a'}),expect.objectContaining({namespace:'team-b',name:'team-b'})));
});

it('opens Create Domain Key at account level with the System scope when all namespaces are shown', async () => {
  render(<App/>); change(context('a'));
  await waitFor(()=>expect(api.all).toHaveBeenCalled());
  const dialog=openCreateDomainKey();
  expect(within(dialog).queryByLabelText('Namespace')).toBeNull();
  expect(within(dialog).queryByText('Where')).toBeNull();
  expect(within(dialog).queryByText(/default/)).toBeNull();
  const scope=scopeSwitch(dialog);
  expect(['System','Namespace','Instance'].map(name=>(scope.getByText(name) as HTMLButtonElement).disabled)).toEqual([false,true,true]);
  expect(pressed(scope.getByText('System'))).toBe(true);
  fireEvent.change(within(dialog).getByLabelText('Name'),{target:{value:'shared'}});
  fireEvent.click(within(dialog).getByText('Create',{selector:'button'}));
  await waitFor(()=>expect(api.createDomain).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({namespace:'default',name:'shared',scope:'System'})));
});

it('opens Create Domain Key at namespace level with the Namespace and Instance scopes', async () => {
  render(<App/>); change(context('a','team-a'));
  await waitFor(()=>expect(api.list).toHaveBeenCalled());
  const dialog=openCreateDomainKey();
  expect(within(dialog).queryByLabelText('Namespace')).toBeNull();
  const scope=scopeSwitch(dialog);
  expect(['System','Namespace','Instance'].map(name=>(scope.getByText(name) as HTMLButtonElement).disabled)).toEqual([true,false,false]);
  expect(pressed(scope.getByText('Namespace'))).toBe(true);
  fireEvent.click(scope.getByText('Instance'));
  fireEvent.change(within(dialog).getByLabelText('Name'),{target:{value:'mongodb'}});
  fireEvent.click(within(dialog).getByText('Create',{selector:'button'}));
  await waitFor(()=>expect(api.createDomain).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({namespace:'team-a',name:'mongodb',scope:'Instance'})));
});

it('shows the same fields at account and namespace level', async () => {
  render(<App/>); change(context('a'));
  await waitFor(()=>expect(api.all).toHaveBeenCalled());
  const labels=(dialog: HTMLElement)=>Array.from(dialog.querySelectorAll('label')).map(label=>label.textContent);
  const account=labels(openCreateDomainKey());
  expect(account).toEqual(['Scope','Name','Parent Root Key']);
  cleanup(); render(<App/>); change(context('a','team-a'));
  await waitFor(()=>expect(api.list).toHaveBeenCalled());
  expect(labels(openCreateDomainKey())).toEqual(account);
});

it.each([
  [null,'System'],['team-a','Namespace'],['team-a','Instance']
])('creates a %s-level %s DomainKey Not linked while an Active root key exists', async (namespace, scope) => {
  api.roots.mockResolvedValue([activeRoot]);
  render(<App/>); change(context('a',namespace));
  await waitFor(()=>expect(namespace ? api.list : api.all).toHaveBeenCalled());
  await screen.findByText('aws',{selector:'.key-name'});
  const dialog=openCreateDomainKey();
  if (scope==='Instance') fireEvent.click(scopeSwitch(dialog).getByText('Instance'));
  const parent=parentRoot(dialog);
  expect([parent.disabled,parent.value]).toEqual([true,'']);
  expect(within(dialog).getByText('Not linked')).toBeTruthy();
  expect(within(dialog).queryByText('aws')).toBeNull();
  fireEvent.change(within(dialog).getByLabelText('Name'),{target:{value:'dk-x'}});
  fireEvent.click(within(dialog).getByText('Create',{selector:'button'}));
  await waitFor(()=>expect(api.createDomain).toHaveBeenCalled());
  expect(api.createDomain.mock.calls[0][1].primaryRootKey).toBeUndefined();
  expect(api.createDomain.mock.calls[0][1].scope).toBe(scope==='Namespace' ? undefined : scope);
});

it('lets Edit link a root key to a DomainKey', async () => {
  api.roots.mockResolvedValue([activeRoot]);
  api.all.mockResolvedValue(snapshot([key('team-a','dk')]));
  render(<App/>); change(context('a'));
  await screen.findByText('dk',{selector:'.key-name'});
  fireEvent.click(screen.getByLabelText('Edit Domain Key'));
  const dialog=screen.getByRole('dialog');
  expect(within(dialog).queryByLabelText('Namespace')).toBeNull();
  expect(parentRoot(dialog).disabled).toBe(false);
  fireEvent.change(parentRoot(dialog),{target:{value:'AWSRootKey/default/aws'}});
  fireEvent.click(within(dialog).getByText('Save',{selector:'button'}));
  await waitFor(()=>expect(api.linkRoot).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({namespace:'team-a',name:'dk',rootKey:{kind:'AWSRootKey',namespace:'default',name:'aws'}})));
});

const awsRef = {apiGroup:'operations.openkcm.io',kind:'AWSRootKey',namespace:'default',name:'aws'};
const linkedKey = (name: string, conditions: any[]) => ({...key('team-a',name),
  spec:{...key('team-a').spec,primaryRootKeyRef:awsRef},
  status:{cryptoState:{lifecycleState:'Active'},conditions}});
const recordedLink = {type:'RootKeyLinked',status:'True',reason:'Linked'};
const lockHint = 'The root key of a linked Domain Key cannot be changed yet.';

it('locks the root key of a linked Domain Key in Edit', async () => {
  api.roots.mockResolvedValue([activeRoot]);
  api.all.mockResolvedValue(snapshot([linkedKey('dk',[recordedLink])]));
  render(<App/>); change(context('a'));
  await screen.findByText('dk',{selector:'.key-name'});
  fireEvent.click(screen.getByLabelText('Edit Domain Key'));
  const dialog=screen.getByRole('dialog');
  expect(parentRoot(dialog).disabled).toBe(true);
  expect(within(dialog).getByText(lockHint)).toBeTruthy();
  expect((within(dialog).getByText('Save',{selector:'button'}) as HTMLButtonElement).disabled).toBe(true);
  expect(api.linkRoot).not.toHaveBeenCalled();
  expect(api.unlinkRoot).not.toHaveBeenCalled();
});

it('lets Edit pick another root key while the link is not recorded, for example after a failed link', async () => {
  api.roots.mockResolvedValue([activeRoot]);
  api.all.mockResolvedValue(snapshot([linkedKey('dk',[{type:'Ready',status:'False',reason:'LinkFailed'}])]));
  render(<App/>); change(context('a'));
  await screen.findByText('dk',{selector:'.key-name'});
  fireEvent.click(screen.getByLabelText('Edit Domain Key'));
  const dialog=screen.getByRole('dialog');
  expect(parentRoot(dialog).disabled).toBe(false);
  expect(within(dialog).queryByText(lockHint)).toBeNull();
  expect((within(dialog).getByText('Save',{selector:'button'}) as HTMLButtonElement).disabled).toBe(false);
});

it('says on the card when the controller refused a root key change, and nothing otherwise', async () => {
  const refused={type:'RootKeyChangeSupported',status:'False',reason:'Unsupported'};
  api.roots.mockResolvedValue([activeRoot]);
  api.all.mockResolvedValue(snapshot([linkedKey('refused',[recordedLink,refused]),linkedKey('plain',[recordedLink])]));
  render(<App/>); change(context('a'));
  await screen.findByText('plain',{selector:'.key-name'});
  expect(screen.getAllByText(
    'The root key of a linked Domain Key cannot be changed yet. It still uses the Root Key it was linked to.'
  )).toHaveLength(1);
});

it.each(['Instance','Namespace'])('shows the scope of a %s Domain Key in Edit as a locked switch', async (scope) => {
  api.all.mockResolvedValue(snapshot([{...key('team-a','dk'),spec:{...key('team-a').spec,scope}}]));
  render(<App/>); change(context('a'));
  await screen.findByText('dk',{selector:'.key-name'});
  fireEvent.click(screen.getByLabelText('Edit Domain Key'));
  const dialog=screen.getByRole('dialog');
  const items=scopeSwitch(dialog).getAllByRole('button');
  expect(items.map(item=>item.textContent)).toEqual(['System','Namespace','Instance']);
  expect(items.filter(pressed).map(item=>item.textContent)).toEqual([scope]);
  expect(items.filter(item=>!(item as HTMLButtonElement).disabled).map(item=>item.textContent)).toEqual([scope]);
  expect(within(dialog).queryByDisplayValue(scope)).toBeNull();
  expect(within(dialog).getByText('The scope cannot be changed after the key is created.')).toBeTruthy();
  expect(within(dialog).queryByText(/is taken by|^To create a/)).toBeNull();
});

it('mints a ServiceKey in the selected namespace when DomainKey names match', async () => {
  listByNamespace({'default':[systemKey('same-parent')],'team-b':[key('team-b','same-parent')]});
  render(<App/>); change(context('a','team-b'));
  await waitFor(()=>expect(screen.getAllByText('same-parent',{selector:'.key-name'})).toHaveLength(2));
  fireEvent.click(screen.getByText('Mint Service Key'));
  const dialog=screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByRole('combobox'),{target:{value:'team-b/same-parent'}});
  fireEvent.change(within(dialog).getByLabelText('Name'),{target:{value:'new-service'}});
  fireEvent.click(within(dialog).getByText('Mint',{selector:'button'}));
  await waitFor(()=>expect(api.createService).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({namespace:'team-b',domainKeyName:'same-parent',name:'new-service'})));
  expect(api.createService.mock.calls[0][1].domainKeyNamespace).toBeUndefined();
});

it('hides Mint Service Key while all namespaces are shown', async () => {
  api.all.mockResolvedValue(snapshot([key('team-a','parent')]));
  render(<App/>); change(context('a'));
  await screen.findByText('parent',{selector:'.key-name'});
  expect(screen.queryByText('Mint Service Key')).toBeNull();
  expect(screen.getByText('Select a namespace to mint Service Keys.')).toBeTruthy();
  expect(screen.getByText('No Service Keys yet.')).toBeTruthy();
});

it('does not hint at selecting a namespace once one is selected', async () => {
  listByNamespace({'team-a':[key('team-a','parent')]});
  render(<App/>); change(context('a','team-a'));
  await screen.findByText('parent',{selector:'.key-name'});
  expect(screen.queryByText('Select a namespace to mint Service Keys.')).toBeNull();
});

it('explains why Parent Root Key is disabled when creating a Domain Key, and not when editing', async () => {
  api.roots.mockResolvedValue([activeRoot]);
  api.all.mockResolvedValue(snapshot([key('team-a','dk')]));
  render(<App/>); change(context('a'));
  await screen.findByText('dk',{selector:'.key-name'});
  const create=openCreateDomainKey();
  expect(within(create).getByText('Link a root key later with Edit, then activate the Domain Key.')).toBeTruthy();
  fireEvent.click(within(create).getByText('Cancel',{selector:'button'}));
  fireEvent.click(screen.getByLabelText('Edit Domain Key'));
  expect(within(screen.getByRole('dialog')).queryByText(/Link a root key later with Edit/)).toBeNull();
});

it('tells in Edit to activate a Domain Key after linking it, and not for an active one', async () => {
  const pending={...key('team-a','pending'),status:{cryptoState:{lifecycleState:'PreActive'}}};
  api.roots.mockResolvedValue([activeRoot]);
  api.all.mockResolvedValue(snapshot([pending]));
  render(<App/>); change(context('a'));
  await screen.findByText('pending',{selector:'.key-name'});
  fireEvent.click(screen.getByLabelText('Edit Domain Key'));
  expect(within(screen.getByRole('dialog'))
    .getByText('After linking a root key, activate this Domain Key. The keys below it follow.')).toBeTruthy();
  cleanup();
  api.all.mockResolvedValue(snapshot([key('team-a','active')]));
  render(<App/>); change(context('a'));
  await screen.findByText('active',{selector:'.key-name'});
  fireEvent.click(screen.getByLabelText('Edit Domain Key'));
  expect(within(screen.getByRole('dialog')).queryByText(/activate this Domain Key/)).toBeNull();
});

const pendingDomainKey = (name:string,reason:string,linked:boolean,activate=false) => ({...key('team-a',name),
  spec:{...key('team-a').spec,activate,...(linked?{
    primaryRootKeyRef:{apiGroup:'operations.openkcm.io',kind:'AWSRootKey',namespace:'default',name:'aws'}
  }:{})},
  status:{cryptoState:{lifecycleState:'PreActive'},conditions:[{status:'False',reason,type:'Ready'},
    ...(linked?[{status:'True',reason:'Linked',type:'RootKeyLinked'}]:[])]}});
const domainKeyCard = async (name:string) =>
  within((await screen.findByText(name,{selector:'.key-name'})).closest('.key-card-content') as HTMLElement);

it('activates a linked Domain Key after confirming, and shows a running activation in the same place', async () => {
  api.roots.mockResolvedValue([activeRoot]);
  api.all.mockResolvedValue(snapshot([
    pendingDomainKey('unlinked','Unconfigured',false),
    pendingDomainKey('awaiting','AwaitingActivation',true),
    pendingDomainKey('activating','Activating',true,true)
  ]));
  render(<App/>); change(context('a'));
  const unlinked=await domainKeyCard('unlinked');
  const awaiting=await domainKeyCard('awaiting');
  const activating=await domainKeyCard('activating');
  expect(unlinked.getByText(
    'This Domain Key is not linked to a Root Key yet. Link one with Edit, then activate it.')).toBeTruthy();
  expect((unlinked.getByText('Activate',{selector:'button'}) as HTMLButtonElement).disabled).toBe(true);
  expect(awaiting.getByText(
    'Ready to activate. Activating this Domain Key also activates the keys below it.')).toBeTruthy();
  expect(activating.getByText('This Domain Key is being activated. This usually takes a few moments.')).toBeTruthy();
  expect((activating.getByText('Activating…',{selector:'button'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(awaiting.getByText('Activate',{selector:'button'}));
  const dialog=within(screen.getByRole('dialog'));
  expect(dialog.getByText('Keys added under it later are activated when they are created.')).toBeTruthy();
  expect(api.activate).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByText('Activate',{selector:'button'}));
  await waitFor(()=>expect(api.activate).toHaveBeenCalledWith(expect.anything(),'team-a','awaiting'));
});

it('closes the Activate dialog when the account changes', async () => {
  api.all.mockResolvedValue(snapshot([pendingDomainKey('orders','AwaitingActivation',true)]));
  render(<App/>); change(context('a'));
  fireEvent.click((await domainKeyCard('orders')).getByText('Activate',{selector:'button'}));
  expect(screen.getByRole('dialog')).toBeTruthy();
  change(context('b'));
  await domainKeyCard('orders');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(api.activate).not.toHaveBeenCalled();
});

it('keeps an activation running after a reload, whatever the controller reports meanwhile', async () => {
  api.all.mockResolvedValue(snapshot([pendingDomainKey('orders','RootKeyProcessingFailed',true,true)]));
  render(<App/>); change(context('a'));
  const orders=await domainKeyCard('orders');
  expect((orders.getByText('Activating…',{selector:'button'}) as HTMLButtonElement).disabled).toBe(true);
  expect(orders.queryByText('Activate',{selector:'button'})).toBeNull();
});

it.each([
  [null,'To create a Namespace or Instance key, select a namespace.'],
  ['team-a','To create a System key, select all namespaces.']
])('explains the available Domain Key scopes at the %s level', async (namespace, hint) => {
  render(<App/>); change(context('a',namespace));
  await waitFor(()=>expect(namespace ? api.list : api.all).toHaveBeenCalled());
  expect(within(openCreateDomainKey()).getByText(hint)).toBeTruthy();
});

it('shows Mint Service Key once a namespace is selected', async () => {
  listByNamespace({'team-a':[key('team-a','parent')]});
  render(<App/>); change(context('a','team-a'));
  await screen.findByText('parent',{selector:'.key-name'});
  expect((screen.getByText('Mint Service Key') as HTMLButtonElement).disabled).toBe(false);
});

it('mints a ServiceKey without a namespace field and names no hidden namespace', async () => {
  listByNamespace({'default':[systemKey('shared')],'team-b':[key('team-b','own')]});
  render(<App/>); change(context('a','team-b'));
  await waitFor(()=>expect(screen.getByText('shared',{selector:'.key-name'})).toBeTruthy());
  fireEvent.click(screen.getByText('Mint Service Key'));
  const dialog=screen.getByRole('dialog');
  expect(within(dialog).queryByLabelText('Namespace')).toBeNull();
  expect(within(dialog).queryByText(/default/)).toBeNull();
  fireEvent.change(within(dialog).getByRole('combobox'),{target:{value:'default/shared'}});
  fireEvent.change(within(dialog).getByLabelText('Name'),{target:{value:'sys-service'}});
  fireEvent.click(within(dialog).getByText('Mint',{selector:'button'}));
  await waitFor(()=>expect(api.createService).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({namespace:'team-b',domainKeyName:'shared',domainKeyNamespace:'default',name:'sys-service'})));
});

it('keeps root operations in the account namespace when the portal filters lower tiers', async () => {
  render(<App/>); change({...context('a','team-b'),viewLevel:'account'});
  await waitFor(()=>expect(api.list).toHaveBeenCalled());
  expect(api.roots.mock.calls.every(([,namespace])=>namespace==='default')).toBe(true);
  expect(screen.queryByText('Register Root Key')).toBeNull();
});


const rootFixture = {kind:'AWSRootKey',provider:'AWS',metadata:{name:'aws-eu',namespace:'default'},
  spec:{tenantNameRef:'a',lifecycle:'Active'},status:{cryptoState:{id:'aws-eu-id',lifecycleState:'Active'}}};
const rootCard = (name: string) => screen.findByText(name,{selector:'.key-name'});
const addRootKey = () => screen.findByText('Add Root Key',{selector:'button'});
const dialogButton = (label: string) =>
  within(screen.getByRole('dialog')).getByText(label,{selector:'button'}) as HTMLButtonElement;
const popovers = () => [...document.querySelectorAll('[data-popover]')].map((popover) => popover.textContent);

it('greys Add Root Key and Delete Root Key in a namespace and puts the reason on the card', async () => {
  api.roots.mockResolvedValue([rootFixture]);
  render(<App/>); change(context('a', 'team-a'));
  const card = (await rootCard('aws-eu')).closest('.key-card-content') as HTMLElement;
  const add = await addRootKey() as HTMLButtonElement;
  const remove = within(card).getByLabelText('To change a Root Key, select all namespaces.') as HTMLButtonElement;
  expect([add, remove].every((button) => button.classList.contains('locked-action') && !button.disabled)).toBe(true);
  expect(add.getAttribute('aria-label')).toBe('To change a Root Key, select all namespaces.');
  expect(card.querySelector('.key-card-header .key-note')?.textContent)
    .toBe('To change a Root Key, select all namespaces.');
  expect(screen.queryByLabelText('Delete Root Key')).toBeNull();
});

it('answers a click on a locked Root Key action with what to do instead', async () => {
  api.roots.mockResolvedValue([rootFixture]);
  render(<App/>); change(context('a', 'team-a'));
  const card = (await rootCard('aws-eu')).closest('.key-card-content') as HTMLElement;
  fireEvent.click(await addRootKey());
  expect(popovers()).toEqual(['To add a Root Key, select all namespaces.']);
  fireEvent.click(within(card).getByLabelText('To change a Root Key, select all namespaces.'));
  expect(popovers()).toContain('To delete a Root Key, select all namespaces.');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(api.removeRoot).not.toHaveBeenCalled();
});

it('keeps Add Root Key and Delete Root Key open while all namespaces are selected', async () => {
  api.roots.mockResolvedValue([rootFixture]);
  render(<App/>); change(context('a'));
  const card = (await rootCard('aws-eu')).closest('.key-card-content') as HTMLElement;
  const add = await addRootKey();
  const remove = within(card).getByLabelText('Delete Root Key') as HTMLButtonElement;
  expect([add, remove].some((button) => button.classList.contains('locked-action'))).toBe(false);
  expect(card.querySelector('.key-note')).toBeNull();
  fireEvent.click(remove);
  expect(popovers()).toEqual([]);
  expect(screen.getByRole('dialog')).toBeTruthy();
});

it.each(['deny','pending','failure','malformed'])(
  'disables L1 actions for %s and preserves lower-tier actions', async (mode) => {
  api.roots.mockResolvedValue([rootFixture]);
  vi.mocked(fetch).mockImplementation(async () => {
    if(mode==='pending') return new Promise(()=>{});
    if(mode==='failure') throw new Error('offline');
    return {ok:true,json:async()=>mode==='malformed'?[{resource:'l1keyaccesses',actions:['manage_l1']}]:[]} as Response;
  });
  render(<App/>); change(context('a'));
  await rootCard('aws-eu');
  expect(screen.queryByText('Add Root Key')).toBeNull();
  expect(screen.queryByLabelText('Delete Root Key')).toBeNull();
  const rootDelete = screen.getByLabelText('Only L1 Key Managers can delete Root Keys.') as HTMLButtonElement;
  expect(rootDelete.disabled).toBe(true);
  expect(screen.queryByText('Suspend',{selector:'button'})).toBeNull();
  expect(screen.getAllByText('Create Domain Key').every((button) => !(button as HTMLButtonElement).disabled)).toBe(true);
});

it('shows L1 actions after allow and closes the dialog when permissions change', async () => {
  api.roots.mockResolvedValue([rootFixture]);
  render(<App/>); change(context('a'));
  fireEvent.click(await addRootKey());
  expect(screen.getByRole('dialog')).toBeTruthy();
  vi.mocked(fetch).mockResolvedValue({ok:true,json:async()=>[]} as Response);
  change(context('a'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('Add Root Key')).toBeNull();
  await act(async()=>{});
  expect(screen.queryByText('Add Root Key')).toBeNull();
});

it('keeps the first L1 action click after focus while the permission check is pending', async () => {
  api.roots.mockResolvedValue([rootFixture]);
  render(<App />); change(context('a'));
  const add = await addRootKey();
  vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));
  fireEvent(window, new Event('focus'));
  expect(screen.getByText('Add Root Key',{selector:'button'})).toBe(add);
  fireEvent.click(add);
  expect(screen.getByRole('dialog')).toBeTruthy();
});

it('hides L1 writes and closes a delete dialog when focus detects a revoked role', async () => {
  api.roots.mockResolvedValue([rootFixture]);
  render(<App/>); change(context('a'));
  fireEvent.click(await screen.findByLabelText('Delete Root Key'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  const pending: Array<(response: Response) => void> = [];
  vi.mocked(fetch).mockImplementation(() => new Promise(resolve => { pending.push(resolve); }));
  fireEvent(window, new Event('focus'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(screen.getByLabelText('Delete Root Key')).toBeTruthy();
  await act(async () => pending.forEach(resolve => resolve({ok:true,json:async()=>[]} as Response)));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('Add Root Key')).toBeNull();
  expect(screen.queryByLabelText('Delete Root Key')).toBeNull();
  expect(screen.queryByText('Suspend',{selector:'button'})).toBeNull();
  expect(screen.getAllByText('Create Domain Key').every(button => !(button as HTMLButtonElement).disabled)).toBe(true);
});

it.each(['http', 'graphql'])('hides L1 writes after a real %s role denial without a context change', async (failure) => {
  const actual = await vi.importActual<typeof import('../src/lib/kcp')>('../src/lib/kcp');
  api.removeRoot.mockImplementation(actual.deleteRootKey);
  api.roots.mockResolvedValue([rootFixture]);
  render(<App/>); change(context('a'));
  fireEvent.click(await screen.findByLabelText('Delete Root Key'));
  vi.mocked(fetch).mockImplementation(async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    if (body.checks) return new Promise(() => {});
    return {ok:failure !== 'http',status:403,statusText:'Forbidden',json:async()=>({errors:[{message:'The L1 Key Manager role is required.'}]})} as Response;
  });
  fireEvent.click(dialogButton('Delete'));
  await screen.findByText(/Delete failed:/);
  expect(screen.queryByText('Add Root Key')).toBeNull();
  expect(screen.queryByLabelText('Delete Root Key')).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(vi.mocked(fetch).mock.calls.some(([,init]) => String(init?.body).includes('"checks"'))).toBe(true);
});

it('rechecks manage_l1 when the user returns from L1 Key Managers', async () => {
  api.roots.mockResolvedValue([rootFixture]);
  render(<App/>); change({...context('a'),openkcmPage:'keys'});
  await addRootKey();
  change({...context('a'),openkcmPage:'l1-key-managers'});
  await screen.findByText('Read-only. Only account owners can manage L1 Key Managers.');
  vi.mocked(fetch).mockResolvedValue({ok:true,json:async()=>[]} as Response);
  change({...context('a'),openkcmPage:'keys'});
  await rootCard('aws-eu');
  expect(screen.queryByText('Add Root Key')).toBeNull();
  expect(screen.queryByLabelText('Delete Root Key')).toBeNull();
});

const keyArn = 'arn:aws:kms:us-east-1:123456789012:key/k1';
const wizard = () => within(screen.getByRole('dialog'));
const typeInto = (label: string, value: string) =>
  fireEvent.change(wizard().getByLabelText(label),{target:{value}});
const openKeyStep = async () => {
  fireEvent.click(await addRootKey());
  fireEvent.click(dialogButton('Next'));
  fireEvent.click(dialogButton('Next'));
};
const fillKeyStep = (name: string) => {
  typeInto('Name', name);
  typeInto('Key URI', keyArn);
};
const fillCredentials = () => {
  typeInto('Role ARN', 'arn:aws:iam::123456789012:role/openkcm');
  typeInto('Access key ID', 'AKIAEXAMPLE');
  typeInto('Secret access key', 'secret-value');
};

it('adds an AWS root key with a static secret through every wizard step', async () => {
  api.roots.mockResolvedValue([rootFixture]); api.createRoot.mockResolvedValue(undefined);
  render(<App/>); change(context('a'));
  await openKeyStep();
  fillKeyStep('aws-us');
  expect((wizard().getByLabelText('Region') as HTMLInputElement).value).toBe('us-east-1');
  fireEvent.click(dialogButton('Next'));
  fillCredentials();
  fireEvent.click(dialogButton('Next'));
  expect(wizard().getByText('••••••••••••')).toBeTruthy();
  expect(wizard().queryByText('secret-value')).toBeNull();
  fireEvent.click(dialogButton('Create root key'));
  await waitFor(() => expect(api.createRoot).toHaveBeenCalledWith(expect.anything(), {
    namespace:'default', tenantNameRef:'a', name:'aws-us', keyUri:keyArn, region:'us-east-1',
    auth:{method:'AccessKey', roleArn:'arn:aws:iam::123456789012:role/openkcm',
      accessKeyId:'AKIAEXAMPLE', secretAccessKey:'secret-value'}
  }));
  await screen.findByText('Root Key "aws-us" added.');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('offers only AWS and both sign-in methods, with the static secret first', async () => {
  render(<App/>); change(context('a'));
  fireEvent.click(await addRootKey());
  expect((wizard().getByLabelText('AWS') as HTMLInputElement).checked).toBe(true);
  for (const provider of ['Azure', 'GCP', 'HSM', 'Vault', 'OpenBao']) {
    expect((wizard().getByLabelText(`${provider}, not implemented`) as HTMLInputElement).disabled).toBe(true);
  }
  fireEvent.click(dialogButton('Next'));
  expect((wizard().getByLabelText('Static secret') as HTMLInputElement).checked).toBe(true);
  const oidc = wizard().getByLabelText('Identity provider (OIDC)') as HTMLInputElement;
  expect([oidc.checked, oidc.disabled]).toEqual([false, false]);
});

const chooseOidc = async () => {
  fireEvent.click(await addRootKey());
  fireEvent.click(dialogButton('Next'));
  fireEvent.click(wizard().getByLabelText('Identity provider (OIDC)'));
  fireEvent.click(dialogButton('Next'));
  fillKeyStep('aws-oidc');
  fireEvent.click(dialogButton('Next'));
};
const fillOidc = () => {
  typeInto('Role ARN', 'arn:aws:iam::123456789012:role/openkcm');
  typeInto('Token URL', 'https://idp.example.test/oauth2/token');
  typeInto('Client ID', 'openkcm-client');
  typeInto('Client secret', 'client-secret');
};

it('adds an AWS root key that signs in through an identity provider', async () => {
  api.createRoot.mockResolvedValue(undefined);
  render(<App/>); change(context('a'));
  await chooseOidc();
  fillOidc();
  typeInto('Scope', 'api://openkcm/.default');
  fireEvent.click(dialogButton('Next'));
  expect(wizard().getByText('https://idp.example.test/oauth2/token')).toBeTruthy();
  expect(wizard().getByText('api://openkcm/.default')).toBeTruthy();
  expect(wizard().queryByText('Audience')).toBeNull();
  expect(wizard().queryByText('client-secret')).toBeNull();
  fireEvent.click(dialogButton('Create root key'));
  await waitFor(() => expect(api.createRoot).toHaveBeenCalledWith(expect.anything(), {
    namespace:'default', tenantNameRef:'a', name:'aws-oidc', keyUri:keyArn, region:'us-east-1',
    auth:{method:'WebIdentity', roleArn:'arn:aws:iam::123456789012:role/openkcm',
      tokenEndpoint:'https://idp.example.test/oauth2/token', clientId:'openkcm-client', clientSecret:'client-secret',
      scope:'api://openkcm/.default', audience:undefined}
  }));
});

it('keeps Next disabled for a token URL that is not https', async () => {
  render(<App/>); change(context('a'));
  await chooseOidc();
  fillOidc();
  typeInto('Token URL', 'http://idp.example.test/oauth2/token');
  expect(wizard().getByText('Use an https address.')).toBeTruthy();
  expect(dialogButton('Next').disabled).toBe(true);
});

it('clears only the client secret when creating an identity provider root key fails', async () => {
  api.createRoot.mockRejectedValue(new Error('gateway down'));
  render(<App/>); change(context('a'));
  await chooseOidc();
  fillOidc();
  fireEvent.click(dialogButton('Next'));
  fireEvent.click(dialogButton('Create root key'));
  await screen.findByText('Add Root Key failed: gateway down');
  expect((wizard().getByLabelText('Client secret') as HTMLInputElement).value).toBe('');
  expect((wizard().getByLabelText('Client ID') as HTMLInputElement).value).toBe('openkcm-client');
});

it('keeps a region the user typed when the key URI changes', async () => {
  render(<App/>); change(context('a'));
  await openKeyStep();
  typeInto('Region', 'eu-west-1');
  fillKeyStep('aws-us');
  expect((wizard().getByLabelText('Region') as HTMLInputElement).value).toBe('eu-west-1');
});

it('rejects a name another AWS root key uses', async () => {
  api.roots.mockResolvedValue([rootFixture]);
  render(<App/>); change(context('a'));
  await openKeyStep();
  fillKeyStep('aws-eu');
  expect(wizard().getByText('This name is taken.')).toBeTruthy();
  expect(dialogButton('Next').disabled).toBe(true);
  expect(api.createRoot).not.toHaveBeenCalled();
});

it('keeps Next disabled until the step is complete', async () => {
  render(<App/>); change(context('a'));
  await openKeyStep();
  typeInto('Name', 'aws-us');
  expect(dialogButton('Next').disabled).toBe(true);
  typeInto('Key URI', keyArn);
  fireEvent.click(dialogButton('Next'));
  typeInto('Role ARN', 'arn:aws:iam::123456789012:role/openkcm');
  typeInto('Access key ID', 'AKIAEXAMPLE');
  expect(dialogButton('Next').disabled).toBe(true);
});

it('keeps the wizard open on the credentials step and clears the access key when creating fails', async () => {
  api.createRoot.mockRejectedValue(new Error('gateway down'));
  render(<App/>); change(context('a'));
  await openKeyStep();
  fillKeyStep('aws-us');
  fireEvent.click(dialogButton('Next'));
  fillCredentials();
  fireEvent.click(dialogButton('Next'));
  fireEvent.click(dialogButton('Create root key'));
  await screen.findByText('Add Root Key failed: gateway down');
  expect((wizard().getByLabelText('Access key ID') as HTMLInputElement).value).toBe('');
  expect((wizard().getByLabelText('Secret access key') as HTMLInputElement).value).toBe('');
  expect((wizard().getByLabelText('Role ARN') as HTMLInputElement).value)
    .toBe('arn:aws:iam::123456789012:role/openkcm');
});

it('deletes a root key that no Domain Key uses', async () => {
  api.roots.mockResolvedValue([rootFixture]); api.removeRoot.mockResolvedValue(undefined);
  render(<App/>); change({...context('a'),viewLevel:'account'});
  fireEvent.click(await screen.findByLabelText('Delete Root Key'));
  fireEvent.click(dialogButton('Delete'));
  await waitFor(() => expect(api.removeRoot).toHaveBeenCalledWith(
    expect.objectContaining({workspacePath:'root:orgs:showroom:a'}), 'AWSRootKey', 'default', 'aws-eu'));
  await screen.findByText('Root Key "aws-eu" is being deleted.');
});

it('blocks deleting a root key that a Domain Key uses', async () => {
  api.roots.mockResolvedValue([rootFixture]);
  api.all.mockResolvedValue(snapshot([{...key('team-a','child'),
    spec:{tenantNameRef:'a',primaryRootKeyRef:{kind:'AWSRootKey',name:'aws-eu',namespace:'default'}}}]));
  render(<App/>); change({...context('a'),viewLevel:'account'});
  fireEvent.click(await screen.findByLabelText('Delete Root Key'));
  expect(screen.getByText('aws-eu is linked to 1 Domain Key. Unlink or delete it first.')).toBeTruthy();
  expect(dialogButton('Delete').disabled).toBe(true);
  expect(api.removeRoot).not.toHaveBeenCalled();
});

it('asks to delete, not unlink, the Domain Keys that hold a recorded link to a root key', async () => {
  api.roots.mockResolvedValue([rootFixture]);
  api.all.mockResolvedValue(snapshot([{...key('team-a','child'),
    spec:{tenantNameRef:'a',primaryRootKeyRef:{kind:'AWSRootKey',name:'aws-eu',namespace:'default'}},
    status:{cryptoState:{lifecycleState:'Active'},conditions:[recordedLink]}}]));
  render(<App/>); change({...context('a'),viewLevel:'account'});
  fireEvent.click(await screen.findByLabelText('Delete Root Key'));
  expect(screen.getByText('aws-eu is linked to 1 Domain Key. Delete it first.')).toBeTruthy();
  expect(dialogButton('Delete').disabled).toBe(true);
});

it('shows a root key as the customer data only, without status or lifecycle actions', async () => {
  const arn = 'arn:aws:kms:eu-central-1:000000000000:key/abc';
  api.roots.mockResolvedValue([{...rootFixture,spec:{...rootFixture.spec,region:'eu-central-1',keyUri:arn},
    status:{...rootFixture.status,conditions:[
      {type:'Ready',status:'False',reason:'RootKeyCreateFailed',message:'Backend registration rejected'}
    ]}}]);
  render(<App/>); change(context('a'));
  const card = (await rootCard('aws-eu')).closest('.key-card-content') as HTMLElement;
  expect(within(card).getByText('AWS · eu-central-1')).toBeTruthy();
  expect(within(card).getByText('Key ARN')).toBeTruthy();
  expect(within(card).getByText('arn:aws:…ey/abc').getAttribute('title')).toBe(arn);
  expect(card.querySelector('.status-pill')).toBeNull();
  expect(within(card).queryByText(/could not be created/)).toBeNull();
  expect(within(card).queryByText('Suspend',{selector:'button'})).toBeNull();
  expect(within(card).queryByText('Resume',{selector:'button'})).toBeNull();
  expect((screen.getByLabelText('Delete Root Key') as HTMLButtonElement).disabled).toBe(false);
});

const suspendedKey = (name: string) => ({...key('default',name),
  spec:{tenantNameRef:'a',scope:'Instance',lifecycle:'Suspended'},status:{cryptoState:{lifecycleState:'Suspended'}}});

it('suspends an active Domain Key only after confirmation', async () => {
  // given
  api.all.mockResolvedValue(snapshot([key('default','orders')]));
  api.setDomainLifecycle.mockResolvedValue(undefined);
  render(<App/>); change({...context('a'),viewLevel:'account'});

  // when
  fireEvent.click(await screen.findByText('Suspend', {selector: 'button'}));
  const dialog = screen.getByRole('dialog');

  // then
  expect(within(dialog).getByText('Suspend Domain Key')).toBeTruthy();
  expect(within(dialog).getByText(
    'Suspending turns only this key off. Keys under it are not changed. You can resume it later.')).toBeTruthy();
  expect(api.setDomainLifecycle).not.toHaveBeenCalled();

  // when
  fireEvent.click(within(dialog).getByText('Suspend', {selector: 'button'}));

  // then
  await waitFor(() => expect(api.setDomainLifecycle)
    .toHaveBeenCalledWith(expect.anything(), 'default', 'orders', 'Suspended'));
});

it('resumes a suspended Domain Key without a dialog', async () => {
  // given
  api.all.mockResolvedValue(snapshot([suspendedKey('orders')]));
  api.setDomainLifecycle.mockResolvedValue(undefined);
  render(<App/>); change({...context('a'),viewLevel:'account'});

  // when
  fireEvent.click(await screen.findByText('Resume', {selector: 'button'}));

  // then
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() => expect(api.setDomainLifecycle)
    .toHaveBeenCalledWith(expect.anything(), 'default', 'orders', 'Active'));
});

it('offers neither Suspend nor Resume for a deactivated Domain Key', async () => {
  // given
  const retired = {...key('default','retired'),status:{cryptoState:{lifecycleState:'Deactivated'}}};
  api.all.mockResolvedValue(snapshot([retired]));

  // when
  render(<App/>); change({...context('a'),viewLevel:'account'});
  await screen.findByText('retired', {selector: '.key-name'});

  // then
  expect(screen.queryByText('Suspend', {selector: 'button'})).toBeNull();
  expect(screen.queryByText('Resume', {selector: 'button'})).toBeNull();
});

it.each([
  ['Suspended', 'This Domain Key could not be suspended.'],
  ['Active', 'This Domain Key could not be resumed.']
])('says which action failed when the Domain Key should be %s', async (lifecycle, text) => {
  // given
  api.all.mockResolvedValue(snapshot([{...key('default','orders'),
    spec:{tenantNameRef:'a',scope:'Instance',lifecycle},
    status:{cryptoState:{lifecycleState:lifecycle === 'Active' ? 'Suspended' : 'Active'},conditions:[
      {type:'Ready',status:'False',reason:'LifecycleTransitionFailed',message:'SuspendKey: key not found'}
    ]}}]));

  // when
  render(<App/>); change({...context('a'),viewLevel:'account'});

  // then
  expect(await screen.findByText(new RegExp(`^${text}`))).toBeTruthy();
  expect(screen.queryByText(/resumed or suspended|key not found/)).toBeNull();
});

it.each([
  ['Active', 'This Domain Key is suspended and cannot be used.'],
  ['Suspended', 'This Domain Key is suspended and cannot be used.']
])('words a suspended Domain Key with spec %s under a missing Root Key', async (lifecycle, text) => {
  const gone = {kind:'AWSRootKey',name:'gone',namespace:'default'};
  api.all.mockResolvedValue(snapshot([{...key('default','orphan'),
    spec:{tenantNameRef:'a',scope:'Namespace',lifecycle,primaryRootKeyRef:gone},
    status:{cryptoState:{lifecycleState:'Suspended'},conditions:[
      {type:'Ready',status:'False',reason:'Suspended',message:'DomainKey suspended per spec.lifecycle.'}
    ]}}]));
  render(<App/>); change({...context('a'),viewLevel:'account'});
  await screen.findByText(text);
  expect(screen.queryByText(/per spec\.lifecycle/)).toBeNull();
});

it('shows an empty L1 section without root keys', async () => {
  api.roots.mockResolvedValue([]);
  render(<App/>); change(context('a'));
  await screen.findByText('No Root Keys yet.');
  expect(await addRootKey()).toBeTruthy();
});

it('offers every added root as an L2 parent when editing',async()=>{
  api.roots.mockResolvedValue([
    {...rootFixture,kind:'AzureRootKey',metadata:{name:'azure-eu',namespace:'default'}},
    {...rootFixture,kind:'OpenBaoRootKey',metadata:{name:'openbao',namespace:'default'},
  status:{cryptoState:{lifecycleState:'Deactivated'}}}
  ]);
  api.all.mockResolvedValue(snapshot([key('team-a','dk')]));
  render(<App/>);change(context('a'));
  await rootCard('azure-eu');
  fireEvent.click(screen.getByLabelText('Edit Domain Key'));
  const options=within(screen.getByRole('dialog')).getAllByRole('option').map(option=>option.textContent);
  expect(options).toContain('azure-eu');
  expect(options).toContain('openbao');
});


const allowMarkerActions = (actions:string[]) => {
  vi.mocked(fetch).mockImplementation(async(_url,init)=>{
    const body=JSON.parse(String(init?.body));
    if(body.query) return {ok:true,json:async()=>({data:{users:{users:[],pageInfo:{hasNextPage:false,totalCount:1}}}})} as Response;
    const action=body.checks[0].actions[0];
    return {ok:true,json:async()=>actions.includes(action)?[{resource:'l1keyaccesses',name:'account-l1',actions:[action]}]:[]} as Response;
  });
};

it('keeps the IAM shortcut off Keys for a marker administrator without granting L1 writes',async()=>{
  api.roots.mockResolvedValue([rootFixture]);
  allowMarkerActions(['manage_iam_roles']);
  render(<App/>);change(context('a'));
  await waitFor(()=>expect(api.roots).toHaveBeenCalled());
  expect(screen.queryByText('L1 Key Managers')).toBeNull();
  expect(screen.queryByText('Add Root Key')).toBeNull();
});

it('does not show IAM management to an L1 manager without manage_iam_roles',async()=>{
  api.roots.mockResolvedValue([rootFixture]);
  allowMarkerActions(['manage_l1']);
  render(<App/>);change(context('a'));
  await addRootKey();
  expect(screen.queryByText('L1 Key Managers')).toBeNull();
});

it.each(['deny','pending','failure','namespaced'])('hides the IAM entry for %s permission data',async(mode)=>{
  vi.mocked(fetch).mockImplementation(async()=>{
    if(mode==='pending')return new Promise(()=>{});
    if(mode==='failure')throw new Error('offline');
    return {ok:true,json:async()=>mode==='namespaced'?[{resource:'l1keyaccesses',name:'account-l1',namespace:'default',actions:['manage_iam_roles']}]:[]} as Response;
  });
  render(<App/>);change(context('a'));
  await waitFor(()=>expect(api.roots).toHaveBeenCalled());
  expect(screen.queryByText('L1 Key Managers')).toBeNull();
});

it.each(['account','user'])('hides the Members form immediately on %s change',async(kind)=>{
  allowMarkerActions(['manage_iam_roles']);
  const members={...context('a'),openkcmPage:'l1-key-managers' as const,iamServiceApiUrl:'https://portal.test/iam/graphql'};
  render(<App/>);change(members);
  await screen.findByRole('form',{name:'Add L1 Key Manager'});
  vi.mocked(fetch).mockImplementation(()=>new Promise(()=>{}));
  change(kind==='account'?{...members,workspacePath:'root:orgs:showroom:b'}:{...members,token:'new-user'});
  expect(screen.queryByRole('form',{name:'Add L1 Key Manager'})).toBeNull();
});

it('mounts the manager view and revokes through IAM without loading key resources',async()=>{
  let revoked=false;
  const mutations:any[]=[];
  vi.mocked(fetch).mockImplementation(async(url,init)=>{
    const body=JSON.parse(String(init?.body));
    if(String(url)==='https://portal.test/iam/graphql') {
      if(body.query.includes('mutation RevokeL1KeyManager')) {
        mutations.push(body);revoked=true;
        return {ok:true,json:async()=>({data:{removeRole:{success:true,error:null,wasAssigned:true}}})} as Response;
      }
      return {ok:true,json:async()=>({data:{users:{users:revoked?[]:[{user:{userId:'holder',email:'holder@example.test'},roles:[{id:'l1_key_manager'}]}],pageInfo:{hasNextPage:false,totalCount:1}}}})} as Response;
    }
    return {ok:true,json:async()=>[{resource:'l1keyaccesses',name:'account-l1',actions:body.checks[0].actions}]} as Response;
  });
  render(<App/>);change({...context('a'),openkcmPage:'l1-key-managers',iamServiceApiUrl:'https://portal.test/iam/graphql'});
  await screen.findByText('holder@example.test');
  expect(api.roots).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Revoke'));
  await screen.findByText('No L1 Key Managers yet.');
  expect(mutations).toHaveLength(1);
  expect(mutations[0].variables).toEqual({context:{group:'operations.openkcm.io',kind:'L1KeyAccess',resource:{name:'account-l1'},accountPath:'root:orgs:showroom:a'},input:{userId:'holder',role:'l1_key_manager'}});
});


it.each(['deny', 'pending', 'failure', 'namespaced'])('denies the Members page for %s permission data', async (mode) => {
  vi.mocked(fetch).mockImplementation(async () => {
    if (mode === 'pending') return new Promise(() => {});
    if (mode === 'failure') throw new Error('offline');
    return {ok: true, json: async () => mode === 'namespaced'
      ? [{resource: 'l1keyaccesses', name: 'account-l1', namespace: 'default', actions: ['manage_iam_roles']}]
      : []} as Response;
  });
  render(<App />);
  change({...context('a'), openkcmPage: 'l1-key-managers', iamServiceApiUrl: 'https://portal.test/iam/graphql'});
  await act(async () => {});
  await screen.findByText('Read-only. Only account owners can manage L1 Key Managers.');
  expect(screen.queryByText('Add L1 Key Manager')).toBeNull();
  expect(screen.queryByText('Revoke')).toBeNull();
  expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url) === 'https://portal.test/iam/graphql')).toBe(false);
  expect(api.roots).not.toHaveBeenCalled();
});


it('shows one card per root key, with several keys per provider', async () => {
  api.roots.mockResolvedValue([
    {...rootFixture,kind:'OpenBaoRootKey',metadata:{name:'openbao-b',namespace:'default'}},
    rootFixture,
    {...rootFixture,kind:'OpenBaoRootKey',metadata:{name:'openbao-a',namespace:'default'}}
  ]);
  const {container} = render(<App/>); change(context('a'));
  await rootCard('aws-eu');
  expect([...container.querySelectorAll('.key-name')].slice(0, 3).map((name) => name.textContent))
    .toEqual(['aws-eu', 'openbao-a', 'openbao-b']);
  expect(container.querySelector('.section-header')?.textContent).toContain('3 keys');
});

it('draws tiers as tinted chips and states as soft pills, with no coloured card edge', async () => {
  const lifecycle = ['Active', 'PreActive', 'Failed'];
  api.roots.mockResolvedValue([rootFixture]);
  api.all.mockResolvedValue(snapshot(lifecycle.map((state, index) => ({
    ...key('default', `dk-${index}`), status: {cryptoState: {lifecycleState: state}}
  }))));
  const {container} = render(<App/>); change(context('a'));
  await rootCard('dk-0');
  const tones = ['status-positive', 'status-critical', 'status-negative'];
  const pills = [...container.querySelectorAll('.key-card-header .status-pill')];
  expect(pills.map((pill) => [pill.textContent, tones.find((tone) => pill.classList.contains(tone))])).toEqual([
    ['Active', 'status-positive'], ['PreActive', 'status-critical'], ['Failed', 'status-negative']
  ]);
  expect(container.querySelector('.key-card-accent')).toBeNull();
  expect(container.querySelector('.section-header .tier-badge.tier-l1')?.textContent).toBe('L1');
});

const sharedChild = (name: string, namespace: string, id?: string) => ({
  metadata: {name, namespace},
  spec: {domainKeyRef: 'shared', domainKeyNamespace: 'default', lifecycle: 'Active'},
  status: {cryptoState: {lifecycleState: 'Active', ...(id ? {id} : {})}}
});
const detailsOf = (namespace: string, name: string, filter: string | null = null): RuntimeContext =>
  ({...context('a', filter), openkcmPage: 'domain-key', domainKey: {namespace, name}});

it('gives every Domain Key card the same View details link and nothing else in its place', async () => {
  api.all.mockResolvedValue(snapshot([systemKey('shared'), key('team-a', 'team-key')]));
  api.services.mockResolvedValue(snapshot([
    sharedChild('sk-a', 'team-a'),
    {metadata: {name: 'served', namespace: 'team-a'}, spec: {domainKeyRef: 'team-key', lifecycle: 'Active'}}
  ]));
  render(<App/>); change(context('a'));
  const card = (name: string) =>
    screen.findByText(name, {selector: '.key-name'}).then((el) => el.closest('.key-card-content') as HTMLElement);
  for (const name of ['shared', 'team-key']) {
    const facts = (await card(name)).querySelector('.key-facts') as HTMLElement;
    expect([...facts.children].map((child) => child.textContent))
      .toEqual([expect.stringContaining('Parent Root Key'), 'View details']);
  }
  fireEvent.click(within(await card('shared')).getByText('View details'));
  expect(api.navigate).toHaveBeenCalledWith('shared', 'default', expect.any(AbortSignal));
});

it('shows the details page with the Root Key and every Service Key across namespaces, read-only', async () => {
  const shared = systemKey('shared');
  const primaryRootKeyRef = {apiGroup: 'operations.openkcm.io', kind: 'AWSRootKey', name: 'aws'};
  api.all.mockResolvedValue(snapshot([{...shared, spec: {...shared.spec, primaryRootKeyRef}}]));
  api.roots.mockResolvedValue([activeRoot]);
  api.services.mockResolvedValue(snapshot([
    sharedChild('sk-b', 'team-b', 'id-b'),
    sharedChild('sk-a', 'team-a', 'id-a'),
    sharedChild('sk-0', 'default', '5f3c2a1b-8d4e-4c1a-9b2f-3a6d8c07e9a2'),
    {metadata: {name: 'other', namespace: 'team-a'}, spec: {domainKeyRef: 'shared', lifecycle: 'Active'}}
  ]));
  render(<App/>); change(detailsOf('default', 'shared', 'team-a'));
  await screen.findByText('shared', {selector: '.detail-name'});
  expect(screen.getByText('Domain Key · Scope: System')).toBeTruthy();
  const summary = document.querySelector('.detail-list') as HTMLElement;
  expect([...summary.querySelectorAll('dt')].map((dt) => dt.textContent))
    .toEqual(['Parent Root Key', 'Version', 'Last rotated', 'Created']);
  expect([...document.querySelectorAll('.detail-table th')].map((th) => th.textContent))
    .toEqual(['Name', 'Namespace', 'Status', 'Data Keys']);
  expect(within(summary).getByText('aws')).toBeTruthy();
  expect(api.all).toHaveBeenCalled();
  expect(api.list).not.toHaveBeenCalled();
  const rows = [...document.querySelectorAll('.detail-table tbody tr')]
    .map((row) => [...row.querySelectorAll('td')].slice(0, 2).map((cell) => cell.textContent));
  expect(rows).toEqual([['sk-0', 'Account'], ['sk-a', 'team-a'], ['sk-b', 'team-b']]);
  expect(screen.queryByText('id-a')).toBeNull();
  expect(screen.queryByText('5f3c2a1b…07e9a2')).toBeNull();
  expect(document.querySelector('.key-card')).toBeNull();
  expect(screen.queryByLabelText('Delete Root Key')).toBeNull();
  expect(screen.queryByText('Suspend', {selector: 'button'})).toBeNull();
  expect(screen.queryByLabelText('Edit Domain Key')).toBeNull();
  fireEvent.click(screen.getByText('Back to Keys'));
  expect(api.back).toHaveBeenCalledWith(expect.any(AbortSignal));
});

it('filters a long Service Key list on the details page', async () => {
  api.all.mockResolvedValue(snapshot([systemKey('shared')]));
  api.services.mockResolvedValue(
    snapshot(['a', 'b', 'c', 'd', 'e', 'f'].map((n) => sharedChild(`sk-${n}`, `team-${n}`)))
  );
  render(<App/>); change(detailsOf('default', 'shared'));
  await screen.findByText('sk-a');
  fireEvent.change(screen.getByRole('textbox'), {target: {value: 'team-c'}});
  const names = () =>
    [...document.querySelectorAll('.detail-table tbody tr')].map((row) => row.querySelector('td')?.textContent);
  expect(names()).toEqual(['sk-c']);
  fireEvent.change(screen.getByRole('textbox'), {target: {value: 'nothing'}});
  expect(screen.getByText('No Service Keys match "nothing".')).toBeTruthy();
});

it('says when the Domain Key of a details page no longer exists', async () => {
  render(<App/>); change(detailsOf('team-a', 'gone'));
  await screen.findByText('Domain Key gone was not found. It may have been deleted.');
  expect(screen.getByText('Back to Keys')).toBeTruthy();
});

it('opens the full configuration of a root key from its card and closes it again', async () => {
  const accessKey = {
    roleArn: 'arn:aws:iam::000000000000:role/r',
    secretRef: {name: 'awsrootkey-aws-eu', namespace: 'default'}
  };
  api.roots.mockResolvedValue([{...rootFixture, spec: {
    ...rootFixture.spec,
    region: 'eu-central-1',
    keyUri: 'arn:aws:kms:eu-central-1:000000000000:key/abc',
    auth: {method: 'AccessKey', accessKey}
  }}]);
  render(<App/>); change(context('a'));
  const card = (await rootCard('aws-eu')).closest('.key-card-content') as HTMLElement;
  fireEvent.click(within(card).getByText('View details'));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('Root Key details: aws-eu')).toBeTruthy();
  expect([...dialog.querySelectorAll('.detail-group-title')].map((title) => title.textContent))
    .toEqual(['General', 'KMS', 'Access key']);
  expect(within(dialog).getByText('arn:aws:kms:eu-central-1:000000000000:key/abc')).toBeTruthy();
  expect(within(dialog).getByText('Stored in Secret awsrootkey-aws-eu')).toBeTruthy();
  fireEvent.click(within(dialog).getByText('Close'));
  expect(screen.queryByRole('dialog')).toBeNull();
});
