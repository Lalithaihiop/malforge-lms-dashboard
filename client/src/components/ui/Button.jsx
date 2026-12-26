import React from 'react';
import { motion } from 'framer-motion';

/**
 * Reusable Button Component
 * Variants: primary, secondary, danger, ghost
 * Sizes: sm, md, lg
 */
export const Button = React.forwardRef(({ 
  children, 
  variant = 'secondary', 
  size = 'md', 
  className = '', 
  loading = false, 
  disabled = false,
  ...props 
}, ref) => {
  
  const sizeClasses = {
    sm: 'h-8 px-3 text-xs',
    md: 'h-10 px-4 text-sm',
    lg: 'h-12 px-6 text-base'
  };

  const finalClass = `btn btn-${variant} ${size === 'sm' ? 'btn-sm' : ''} ${className}`;

  return (
    <motion.button 
      ref={ref}
      className={finalClass} 
      disabled={disabled || loading}
      whileTap={!disabled && !loading ? { scale: 0.97 } : {}}
      transition={{ type: "spring", stiffness: 400, damping: 17 }}
      {...props}
    >
      {loading && <span style={{ opacity: 0.7, animation: 'pulse 2s infinite' }}>⟳</span>}
      {children}
    </motion.button>
  );
});

Button.displayName = 'Button';
