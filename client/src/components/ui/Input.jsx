import React from 'react';

/**
 * Modular input component with built-in labeling and consistent hover/focus borders.
 */
export const Input = React.forwardRef(({
  label,
  error,
  type = 'text',
  className = '',
  id,
  ...props
}, ref) => {
  const inputId = id || `input-${Math.random().toString(36).substring(2, 9)}`;
  
  return (
    <div className="form-group">
      {label && (
        <label htmlFor={inputId} className="form-label flex-between">
          {label}
          {error && <span className="text-xs text-red-500" style={{ color: 'var(--accent-primary)' }}>{error}</span>}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        type={type}
        className={`form-input ${error ? 'border-red-500' : ''} ${className}`}
        {...props}
      />
    </div>
  );
});

Input.displayName = 'Input';

export const Select = React.forwardRef(({
  label,
  options = [],
  className = '',
  id,
  ...props
}, ref) => {
  const selectId = id || `select-${Math.random().toString(36).substring(2, 9)}`;
  return (
    <div className="form-group">
      {label && <label htmlFor={selectId} className="form-label">{label}</label>}
      <select ref={ref} id={selectId} className={`form-select ${className}`} {...props}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
});

Select.displayName = 'Select';
