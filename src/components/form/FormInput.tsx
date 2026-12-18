import { InputHTMLAttributes } from 'react';

interface FormInputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

const FormInput = ({ hasError, className = '', ...props }: FormInputProps) => {
  return (
    <input
      className={`form-input ${hasError ? 'border-destructive focus:ring-destructive' : ''} ${className}`}
      {...props}
    />
  );
};

export default FormInput;
