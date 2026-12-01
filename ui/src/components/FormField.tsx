import { FlexBox, FlexBoxDirection, Input, Label } from '@ui5/webcomponents-react';

export const inputValue = (e: { target: EventTarget | null }): string =>
  String((e.target as unknown as HTMLInputElement | null)?.value ?? '');

export const FormField = ({
  id,
  label,
  required,
  hint,
  value,
  onChange,
  placeholder,
  monospace,
  password
}: {
  id?: string;
  label: string;
  required?: boolean;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  monospace?: boolean;
  password?: boolean;
}) => (
  <FlexBox direction={FlexBoxDirection.Column} style={{ gap: 2, minWidth: 0 }}>
    <Label for={id} required={required}>
      {label}
    </Label>
    <Input
      id={id}
      type={password ? 'Password' : undefined}
      value={value}
      placeholder={placeholder}
      onInput={(e) => onChange(inputValue(e))}
      style={monospace ? { fontFamily: 'var(--sapContent_MonospaceFontFamily)' } : undefined}
    />
    {hint && (
      <span style={{ fontSize: '0.7rem', color: 'var(--sapContent_LabelColor)' }}>{hint}</span>
    )}
  </FlexBox>
);
