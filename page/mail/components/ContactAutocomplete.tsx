import { useState, useRef, useEffect, useCallback } from "react";
import { callEmail } from "../lib/emailMethods";
import { X } from "lucide-react";

interface Contact {
  id: number;
  accountId: number;
  email: string;
  name: string | null;
  frequency: number;
  lastSeen: string;
  origin: string | null;
  isBlocked: boolean;
  createdAt: string;
}

interface ContactAutocompleteProps {
  accountId: number;
  value: string[];
  onChange: (addresses: string[]) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}

export default function ContactAutocomplete({
  accountId,
  value,
  onChange,
  placeholder,
  className,
  autoFocus,
}: ContactAutocompleteProps) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Contact[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);

  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounced search
  const searchContacts = useCallback(
    (q: string) => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }

      if (q.length < 2) {
        setSuggestions([]);
        setShowDropdown(false);
        setFocusedIndex(-1);
        return;
      }

      debounceRef.current = setTimeout(async () => {
        try {
          const results = await callEmail<Contact[]>("listContacts", {
            accountId,
            query: q,
            limit: 10,
          });
          // Filter out already-selected addresses
          const selectedSet = new Set(value.map((v) => v.toLowerCase()));
          const filtered = results.filter(
            (c) => !selectedSet.has(c.email.toLowerCase())
          );
          setSuggestions(filtered);
          setShowDropdown(filtered.length > 0);
          setFocusedIndex(-1);
        } catch (err) {
          console.error("Failed to search contacts:", err);
          setSuggestions([]);
          setShowDropdown(false);
        }
      }, 150);
    },
    [accountId, value]
  );

  // Cleanup debounce on unmount
  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, []);

  function addAddress(email: string) {
    const trimmed = email.trim();
    if (!trimmed) return;
    // Avoid duplicates
    if (value.some((v) => v.toLowerCase() === trimmed.toLowerCase())) return;
    onChange([...value, trimmed]);
    setQuery("");
    setSuggestions([]);
    setShowDropdown(false);
    setFocusedIndex(-1);
    inputRef.current?.focus();
  }

  function removeAddress(index: number) {
    const next = [...value];
    next.splice(index, 1);
    onChange(next);
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    setQuery(val);
    searchContacts(val);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (showDropdown && suggestions.length > 0) {
        setFocusedIndex((prev) =>
          prev < suggestions.length - 1 ? prev + 1 : 0
        );
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (showDropdown && suggestions.length > 0) {
        setFocusedIndex((prev) =>
          prev > 0 ? prev - 1 : suggestions.length - 1
        );
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (focusedIndex >= 0 && focusedIndex < suggestions.length) {
        addAddress(suggestions[focusedIndex].email);
      } else if (query.includes("@")) {
        // Add raw email if it contains @
        addAddress(query);
      }
    } else if (e.key === "Tab" && query.trim()) {
      // Tab commits the current query if it looks like an email
      if (query.includes("@")) {
        e.preventDefault();
        if (focusedIndex >= 0 && focusedIndex < suggestions.length) {
          addAddress(suggestions[focusedIndex].email);
        } else {
          addAddress(query);
        }
      }
    } else if (
      e.key === "Backspace" &&
      query === "" &&
      value.length > 0
    ) {
      // Remove last chip
      removeAddress(value.length - 1);
    } else if (e.key === "Escape") {
      setShowDropdown(false);
      setFocusedIndex(-1);
    }
  }

  function handleBlur() {
    // Delay to allow click on suggestion to register
    setTimeout(() => {
      setShowDropdown(false);
      setFocusedIndex(-1);
      // Auto-add if the query looks like an email
      if (query.includes("@") && query.trim()) {
        addAddress(query);
      }
    }, 200);
  }

  function handleFocus() {
    if (query.length >= 2 && suggestions.length > 0) {
      setShowDropdown(true);
    }
  }

  // Scroll focused suggestion into view
  useEffect(() => {
    if (focusedIndex >= 0 && dropdownRef.current) {
      const items = dropdownRef.current.querySelectorAll(
        ".comp-contact-autocomplete__suggestion"
      );
      const item = items[focusedIndex];
      if (item) {
        item.scrollIntoView({ block: "nearest" });
      }
    }
  }, [focusedIndex]);

  return (
    <div
      className={`comp-contact-autocomplete relative flex-1 ${className || ""}`}
    >
      <div
        className="comp-contact-autocomplete__chips flex flex-wrap items-center gap-1"
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((addr, i) => (
          <span
            key={`${addr}-${i}`}
            className="comp-contact-autocomplete__chip inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-foreground/[0.08] text-xs leading-tight max-w-[200px]"
          >
            <span className="comp-contact-autocomplete__chip-text truncate">
              {addr}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeAddress(i);
              }}
              className="comp-contact-autocomplete__chip-remove flex items-center justify-center w-3.5 h-3.5 rounded-sm hover:bg-foreground/10 shrink-0"
            >
              <X size={8} />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          onFocus={handleFocus}
          placeholder={value.length === 0 ? placeholder : undefined}
          autoFocus={autoFocus}
          className="comp-contact-autocomplete__input flex-1 min-w-[120px] bg-transparent outline-none placeholder:opacity-30 text-sm"
        />
      </div>

      {showDropdown && suggestions.length > 0 && (
        <div
          ref={dropdownRef}
          className="comp-contact-autocomplete__dropdown absolute left-0 right-0 top-full mt-1 z-50 max-h-[200px] overflow-y-auto rounded-md border border-border bg-popover shadow-md"
        >
          {suggestions.map((contact, i) => (
            <button
              key={contact.id}
              type="button"
              onMouseDown={(e) => {
                // Use mouseDown instead of click so it fires before blur
                e.preventDefault();
                addAddress(contact.email);
              }}
              onMouseEnter={() => setFocusedIndex(i)}
              className={`comp-contact-autocomplete__suggestion ${
                i === focusedIndex
                  ? "comp-contact-autocomplete__suggestion--focused bg-accent"
                  : ""
              } flex flex-col items-start w-full px-3 py-1.5 text-left text-sm hover:bg-accent cursor-pointer`}
            >
              {contact.name && (
                <span className="comp-contact-autocomplete__suggestion-name text-foreground truncate w-full">
                  {contact.name}
                </span>
              )}
              <span className="comp-contact-autocomplete__suggestion-email text-foreground/60 text-xs truncate w-full">
                {contact.email}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
