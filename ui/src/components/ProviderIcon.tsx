import { registerIcon } from '@ui5/webcomponents-base/dist/asset-registries/Icons.js';
import type { RootKey } from '../types';

// Per-provider icon: SVG path + brand color + label. Where the brand mark is
// freely redistributable we pull from simple-icons; for trademarked marks
// (AWS, Azure) we use a recognisable simplified shape in brand colours.
type ProviderVisual = { path: string; color: string; label: string };

const PROVIDER_VISUAL: Record<RootKey['kind'], ProviderVisual> = {
  // AWS dropped from simple-icons in v9 - use a stylised cloud in the
  // signature orange. Not the trademarked AWS logo.
  AWSRootKey: {
    label: 'AWS',
    color: '#FF9900',
    path:
      'M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14a6 6 0 0 0 6 6h13a5 5 0 0 0 5-5c0-2.64-2.05-4.78-4.65-4.96z'
  },
  // Azure dropped from simple-icons - use a stylised triangle ("A" shape)
  // in Azure blue.
  AzureRootKey: {
    label: 'Azure',
    color: '#0078D4',
    path:
      'M13.05 4.24 6.56 18.05 2 18l5.09-8.76 5.96-5zm.72 1.62L17.5 22H7l6.77-16.14z'
  },
  // OpenBao - official mark via simple-icons.
  OpenBaoRootKey: {
    label: 'OpenBao',
    color: '#336D5C',
    path:
      'M11.997 4.631a3 3 0 0 0-.309.02c-3.277.098-6.427 1.737-8.084 4.74a8.2 8.2 0 0 0-.99 3.117C.922 13.256 0 14.185 0 15.142c0 1.12 1.264 2.196 3.515 2.989 2.25.793 5.302 1.238 8.485 1.238s6.235-.445 8.485-1.238S24 16.263 24 15.14c0-.956-.922-1.885-2.614-2.633a8.2 8.2 0 0 0-.99-3.117c-1.657-3.003-4.807-4.642-8.084-4.74a3 3 0 0 0-.315-.02m.9 2.09.037.02c.354.198.687.488.737.547.317.38.74 1.09.74 1.473a.896.896 0 0 0 1.793 0 3.24 3.24 0 0 0-.322-1.39 7.2 7.2 0 0 1 2.945 2.886c.676 1.226.902 2.634.75 3.605-.077.486-.244.847-.419 1.046s-.32.278-.622.278H5.464c-.301 0-.447-.079-.622-.278-.175-.2-.342-.56-.419-1.046-.152-.97.074-2.38.75-3.605A7.2 7.2 0 0 1 8.118 7.37a3.24 3.24 0 0 0-.322 1.39.896.896 0 0 0 1.792 0c0-.382.424-1.093.741-1.473a3.7 3.7 0 0 1 .775-.567v2.04a.896.896 0 1 0 1.792 0zm2.141 3.523a1.38 1.38 0 0 0-1.138.61c-.21.309-.278.562.151.827.28.173.605.11.795.016.124-.06.17-.107.387-.007.439.203.695.193.948-.017.284-.236.236-.58.023-.83-.306-.359-.72-.591-1.166-.599m-6.797.017c-.445.007-.86.24-1.167.6-.213.25-.26.593.024.829.253.21.51.22.948.017.217-.1.263-.053.386.007.191.093.516.156.796-.016.429-.265.36-.519.15-.827a1.38 1.38 0 0 0-1.137-.61'
  },
  // Google Cloud - official mark via simple-icons.
  GCPRootKey: {
    label: 'GCP',
    color: '#4285F4',
    path:
      'M12.19 2.38a9.344 9.344 0 0 0-9.234 6.893c.053-.02-.055.013 0 0-3.875 2.551-3.922 8.11-.247 10.941l.006-.007-.007.03a6.717 6.717 0 0 0 4.077 1.356h5.173l.03.002h5.192c1.6 0 3.153-.587 4.36-1.62 2.51-2.077 2.83-5.892.638-8.366l-.014-.014-.013-.013a6.064 6.064 0 0 0-1.243-1.012l-.039-.025c-.305-3.86-3.524-6.84-7.404-6.852A6.762 6.762 0 0 0 12.19 2.38m-.002 1.836a5.082 5.082 0 0 1 4.964 4.077l.402 2.05 1.61-1.311c.288-.235.69-.387 1.13-.387 1.085 0 1.954.86 1.954 1.928 0 .738-.414 1.365-1.02 1.685-.16.05-.328.092-.5.114l-2.483-2.482-1.297 1.297 3.539 3.54a3.6 3.6 0 0 1-1.823.493h-5.221l-.038-.001-.039.001H8.785a4.9 4.9 0 0 1-2.967-.992l-.21-.158L4 17.36c-1.794-1.853-1.625-4.95.39-6.58a4.4 4.4 0 0 1 .595-.393l.504-.275.143-.555a7.5 7.5 0 0 1 .824-1.99l1.243 1.242L9 7.512 7.448 5.96a7.5 7.5 0 0 1 4.74-1.745z'
  },
  // HashiCorp Vault - official mark via simple-icons.
  VaultRootKey: {
    label: 'Vault',
    color: '#FFEC6E',
    path:
      'M7.41 0 0 12.02 7.5 24l1.16-1.838-6.32-10.142L8.5 1.846zm9.18 0-1.097 1.835 6.32 10.183-6.32 10.146L16.59 24 24 11.977zm-4.65 5.265-1.867.013L13.158 12l-3.085 6.738 1.866.012L15.042 12z'
  },
  // HSM has no provider-specific mark - a generic shield + chip glyph.
  HSMRootKey: {
    label: 'HSM',
    color: '#6E6F71',
    path:
      'M12 1 3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-1.5 13H8v-1h2.5V9H8V8h2.5V6h1v2H14v1h-2.5v4H14v1h-2.5v2h-1v-2z'
  }
};

export const providerVisual = (kind: RootKey['kind']): ProviderVisual =>
  PROVIDER_VISUAL[kind] ?? PROVIDER_VISUAL.OpenBaoRootKey;

// Register each provider SVG as a ui5 custom icon so the standard Option
// `icon` prop can render it in Select dropdowns.
const PROVIDER_ICON_COLLECTION = 'openkcm-providers';
const PROVIDER_ICON_VIEW_BOX = '0 0 24 24';
export const providerIconName = (kind: RootKey['kind']): string =>
  `${PROVIDER_ICON_COLLECTION}/${kind.toLowerCase()}`;

(Object.keys(PROVIDER_VISUAL) as Array<RootKey['kind']>).forEach((kind) => {
  const v = PROVIDER_VISUAL[kind];
  registerIcon(kind.toLowerCase(), {
    pathData: v.path,
    collection: PROVIDER_ICON_COLLECTION,
    ltr: true,
    viewBox: PROVIDER_ICON_VIEW_BOX
  });
});

const PROVIDER_SIZE = { XS: 16, S: 20, M: 28 } as const;

export const ProviderIcon = ({
  kind,
  size = 'XS',
  withBackground = true
}: {
  kind: RootKey['kind'];
  size?: keyof typeof PROVIDER_SIZE;
  withBackground?: boolean;
}) => {
  const v = providerVisual(kind);
  const px = PROVIDER_SIZE[size];
  const pad = withBackground ? Math.max(2, Math.floor(px * 0.18)) : 0;
  const svgPx = px - pad * 2;
  return (
    <span
      title={v.label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: px,
        height: px,
        padding: pad,
        borderRadius: withBackground ? 4 : 0,
        background: withBackground ? `${v.color}1A` : 'transparent',
        flexShrink: 0
      }}
    >
      <svg viewBox={PROVIDER_ICON_VIEW_BOX} width={svgPx} height={svgPx} aria-hidden focusable="false">
        <path d={v.path} fill={v.color} />
      </svg>
    </span>
  );
};
