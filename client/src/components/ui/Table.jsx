import React from 'react';

export const Table = ({ children, className = '' }) => {
  return (
    <div className={`data-table-wrapper ${className}`}>
      <table className="data-table">
        {children}
      </table>
    </div>
  );
};

export const Th = ({ children, className = '', ...props }) => (
  <th className={className} {...props}>{children}</th>
);

export const Td = ({ children, className = '', ...props }) => (
  <td className={className} {...props}>{children}</td>
);
