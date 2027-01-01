import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Check, X } from 'lucide-react';

interface ComboBoxProps {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  emptyOptionsText?: string;
}

const ComboBox: React.FC<ComboBoxProps> = ({
  value,
  onChange,
  options,
  placeholder = '',
  required = false,
  disabled = false,
  emptyOptionsText,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setIsFiltering(false);
        setHighlightedIdx(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Muestra TODAS las opciones al abrir/enfocar (incluso si hay texto sugerido precargado).
  // Solo filtra mientras el usuario escribe activamente.
  const visibleOptions = useMemo(() => {
    if (!isFiltering || !value.trim()) return options;
    const q = value.trim().toLowerCase();
    const matches = options.filter((opt) => opt.toLowerCase().includes(q));
    return matches.length > 0 ? matches : options;
  }, [options, isFiltering, value]);

  const handleSelect = (option: string) => {
    onChange(option);
    setIsOpen(false);
    setIsFiltering(false);
    setHighlightedIdx(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIdx(0);
      } else {
        setHighlightedIdx((prev) =>
          visibleOptions.length > 0 ? (prev + 1) % visibleOptions.length : -1
        );
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (isOpen && visibleOptions.length > 0) {
        setHighlightedIdx((prev) => (prev <= 0 ? visibleOptions.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' && isOpen && highlightedIdx >= 0 && visibleOptions[highlightedIdx]) {
      e.preventDefault();
      handleSelect(visibleOptions[highlightedIdx]);
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      setIsOpen(false);
      setIsFiltering(false);
      setHighlightedIdx(-1);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          required={required}
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          onFocus={() => {
            setIsFiltering(false);
            setIsOpen(true);
            setHighlightedIdx(-1);
          }}
          onClick={() => {
            if (!isOpen) {
              setIsFiltering(false);
              setIsOpen(true);
            }
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setIsFiltering(true);
            setIsOpen(true);
            setHighlightedIdx(-1);
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          className="w-full h-9 pl-3 pr-14 border border-zinc-200 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:focus:ring-zinc-100/10 focus:border-zinc-400 dark:focus:border-zinc-500 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 text-sm disabled:opacity-50"
        />

        <div className="absolute right-1.5 flex items-center gap-0.5">
          {value && !disabled && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => {
                onChange('');
                setIsFiltering(false);
                setIsOpen(true);
                inputRef.current?.focus();
              }}
              className="p-1 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 rounded"
              title="Limpiar"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            onClick={() => {
              const next = !isOpen;
              setIsFiltering(false);
              setIsOpen(next);
              if (next) inputRef.current?.focus();
            }}
            className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded transition-colors"
            title="Mostrar opciones"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                isOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {isOpen && !disabled && (
        <div className="absolute z-50 mt-1 w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl shadow-lg max-h-48 overflow-y-auto py-1">
          {visibleOptions.length === 0 ? (
            <div className="px-3 py-2 text-xs text-zinc-400">
              {emptyOptionsText || 'Sin sugerencias todavía — escribe un valor nuevo.'}
            </div>
          ) : (
            visibleOptions.map((option, idx) => {
              const isSelected = option.toLowerCase() === value.trim().toLowerCase();
              const isHighlighted = idx === highlightedIdx;
              return (
                <button
                  key={option}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(option);
                  }}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  className={`w-full px-3 py-1.5 text-left text-[13px] flex items-center justify-between gap-2 transition-colors ${
                    isHighlighted
                      ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-950 dark:text-white'
                      : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <span className="truncate">{option}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-zinc-900 dark:text-zinc-100 shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

export default ComboBox;
