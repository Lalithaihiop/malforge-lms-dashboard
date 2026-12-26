import React from 'react';

const VARIANT_CLASS = {
  basics: 'badge-basics',
  neutral: 'badge-basics',
  user: 'badge-basics',
  medium: 'badge-active',
  active: 'badge-active',
  success: 'badge-active',
  hard: 'badge-admin',
  admin: 'badge-admin',
  danger: 'badge-admin',
  inactive: 'badge-inactive',
};

export const Badge = ({ children, variant = 'neutral', className = '' }) => {
  const cls = VARIANT_CLASS[variant] || 'badge-basics';
  return (
    <span className={`badge ${cls} ${className}`}>
      {children}
    </span>
  );
};
