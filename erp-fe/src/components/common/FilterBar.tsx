import React from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, X, Filter } from 'lucide-react';
import { cn } from '@/lib/utils';

interface FilterBarProps {
  searchQuery?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  children?: React.ReactNode;
  onClearFilters?: () => void;
  hasActiveFilters?: boolean;
  className?: string;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Search records...',
  children,
  onClearFilters,
  hasActiveFilters,
  className,
}) => {
  return (
    <div
      className={cn(
        'flex flex-col sm:flex-row gap-3 bg-card p-3 rounded-lg border border-border shadow-xs',
        className
      )}
    >
      {onSearchChange && (
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 absolute left-3 top-3 sm:top-2.5 text-muted-foreground pointer-events-none" />
          <Input
            value={searchQuery || ''}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="pl-9 h-10 sm:h-9 text-xs bg-background"
          />
          {searchQuery && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Clear search"
              onClick={() => onSearchChange('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      )}

      {children && <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">{children}</div>}

      {hasActiveFilters && onClearFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onClearFilters}
          className="h-10 sm:h-9 text-xs text-muted-foreground hover:text-foreground gap-1 px-2.5 w-full sm:w-auto"
        >
          <Filter className="w-3.5 h-3.5" />
          Reset Filters
        </Button>
      )}
    </div>
  );
};

export default FilterBar;

