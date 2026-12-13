import type { ComponentPropsWithoutRef } from 'react';

export function DataTable({ className = '', ...props }: ComponentPropsWithoutRef<'table'>) {
  return <table className={`w-full ${className}`} {...props} />;
}

export function DataTableEmptyRow({
  colSpan,
  children,
  className = 'py-8',
}: Pick<ComponentPropsWithoutRef<'td'>, 'children' | 'className'> & { colSpan: number }) {
  return (
    <tr>
      <td colSpan={colSpan} className={`text-center text-bosla-muted ${className}`}>
        {children}
      </td>
    </tr>
  );
}
