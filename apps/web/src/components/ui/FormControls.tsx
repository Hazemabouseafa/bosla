import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { inputClassName, selectClassName, textareaClassName } from './primitives';

export const TextInput = forwardRef<HTMLInputElement, ComponentPropsWithoutRef<'input'>>(
  function TextInput({ className = '', ...props }, ref) {
    return <input {...props} ref={ref} className={`${inputClassName} ${className}`.trim()} />;
  },
);

export const SelectInput = forwardRef<HTMLSelectElement, ComponentPropsWithoutRef<'select'>>(
  function SelectInput({ className = '', ...props }, ref) {
    return <select {...props} ref={ref} className={`${selectClassName} ${className}`.trim()} />;
  },
);

export const TextArea = forwardRef<HTMLTextAreaElement, ComponentPropsWithoutRef<'textarea'>>(
  function TextArea({ className = '', ...props }, ref) {
    return <textarea {...props} ref={ref} className={`${textareaClassName} ${className}`.trim()} />;
  },
);
