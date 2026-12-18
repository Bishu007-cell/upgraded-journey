import ModernSelect from '@/components/ModernSelect';

interface FormSelectProps {
  hasError?: boolean;
  options: { value: string; label: string }[];
  placeholder?: string;
  value?: string;
  onChange?: (e: { target: { value: string; name?: string } }) => void;
  name?: string;
  id?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}

const FormSelect = ({
  hasError,
  options,
  placeholder,
  value = '',
  onChange,
  name,
  disabled,
  className = '',
}: FormSelectProps) => {
  return (
    <ModernSelect
      value={value}
      onChange={(nextValue) => onChange?.({ target: { value: nextValue, name } })}
      options={options.map((o) => ({ id: o.value, label: o.label }))}
      placeholder={placeholder}
      hasError={hasError}
      disabled={disabled}
      hideIcon
      className={className}
    />
  );
};

export default FormSelect;
