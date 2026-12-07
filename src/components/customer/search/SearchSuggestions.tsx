"use client";

import React from "react";
import {
  PopularSearchItem,
  POPULAR_SEARCHES,
  RECENT_SEARCHES,
} from "./search-mock-data";

interface SearchSuggestionsProps {
  onSelectQuery: (query: string) => void;
  popularSearches?: PopularSearchItem[];
  recentSearches?: string[];
}

export function SearchSuggestions({
  onSelectQuery,
  popularSearches = POPULAR_SEARCHES,
  recentSearches = RECENT_SEARCHES,
}: SearchSuggestionsProps) {
  const displayedRecent = (recentSearches || []).slice(0, 3);
  const displayedPopular = (popularSearches || []).slice(0, 3);

  return (
    <div className="w-full space-y-6">
      {/* Recent Searches Tags / Chips (Limited to 3) */}
      {displayedRecent.length > 0 && (
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-2">
            Recent Searches
          </div>
          <div className="flex flex-wrap gap-2">
            {displayedRecent.map((term, index) => (
              <button
                key={index}
                type="button"
                onClick={() => onSelectQuery(term)}
                className="px-3 py-1.5 rounded-full bg-neutral-100 hover:bg-primary/20 text-neutral-800 text-xs font-medium transition-colors border border-neutral-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-primary"
              >
                {term}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Two Column Grid on Desktop, Stack on Mobile (Matching search-desktop.png) */}
      <div className="w-full">
        {/* Popular Searches Column (Limited to 3) */}
        <div className="space-y-1">
          <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-2">
            Popular Searches
          </h3>
          <ul className="divide-y divide-neutral-100" role="list">
            {displayedPopular.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onSelectQuery(item.query)}
                  className="w-full py-3 flex items-center justify-between text-left group hover:text-primary transition-colors focus-visible:outline-2 focus-visible:outline-primary rounded-sm"
                >
                  <span className="text-sm font-medium text-neutral-900 group-hover:text-primary transition-colors">
                    {item.query}
                  </span>
                  <span
                    className="text-neutral-400 group-hover:text-primary group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all text-xs font-semibold"
                    aria-hidden="true"
                  >
                    ↗
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

      </div>
    </div>
  );
}
