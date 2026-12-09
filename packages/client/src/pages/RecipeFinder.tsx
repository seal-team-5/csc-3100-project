// Recipe search page with filters, results grid and recipe creation.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import RecipeCard from '../components/RecipeCard';
import CreateRecipeDialog from '../components/CreateRecipeDialog';
import RecipeDialog from '../components/RecipeDialog';
import Pagination from '../components/Pagination';
import { useGridPageSize } from '../lib/useGridPageSize';
import {
  EmptyState,
  ErrorState,
  RecipeGridSkeleton,
} from '../components/PageState';
import {
  ALLERGENS,
  FILTER_GROUPS,
  PREGNANCY_FILTER,
} from '../../../shared/recipeFilters';
import {
  compareByRating,
  getRecipeResult,
  isAvoidFilter,
  resultFor,
  normalizeAvoidFilters,
} from '../lib/recipes';
import type {
  RecipeFilter,
  RecipeProgress,
  RecipeResult,
  RecipeSummary,
} from '../lib/recipes';

type SummaryResponse = {
  recipes: RecipeSummary[];
  filterGroups: Record<string, string[]>;
};
const sameFilter = (a: RecipeFilter, b: RecipeFilter) =>
  a.type === b.type && a.name === b.name;

// Small pin shown on filters that are saved in Settings.
function PinIcon() {
  return (
    <svg
      className="pin-icon"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </svg>
  );
}

const filterLabel = (type: string) =>
  type === 'allergen' || type === 'allergen_possible'
    ? 'Exclude'
    : FILTER_GROUPS.find((group) => group.type === type)?.label || type;

export default function RecipeFinder({
  username,
  greetingPending = false,
}: {
  username?: string;
  greetingPending?: boolean;
}) {
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [filterGroups, setFilterGroups] = useState<Record<string, string[]>>(
    {}
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [selectedFilters, setSelectedFilters] = useState<RecipeFilter[]>([]);
  // Filters saved in Settings. These are "permanent": selected on every visit.
  const [savedFilters, setSavedFilters] = useState<RecipeFilter[]>([]);
  const [expandedFilters, setExpandedFilters] = useState(false);
  const [filterSearch, setFilterSearch] = useState('');
  const [recipeResult, setRecipeResult] = useState<RecipeResult | null>(null);
  const [isSuggestion, setIsSuggestion] = useState(false);
  const [progress, setProgress] = useState<RecipeProgress[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [recipeSearch, setRecipeSearch] = useState('');
  // The recipe grid element, so the page size can follow its columns.
  const [gridElement, setGridElement] = useState<HTMLDivElement | null>(null);
  const pageSize = useGridPageSize(gridElement);
  const [historyError, setHistoryError] = useState('');
  const isSaved = (filter: RecipeFilter) =>
    savedFilters.some((item) => sameFilter(item, filter));
  const pregnancySelected = selectedFilters.some(
    (filter) =>
      filter.type === PREGNANCY_FILTER.type &&
      filter.name === PREGNANCY_FILTER.name
  );

  const visibleGroups = FILTER_GROUPS.filter(
    (group) => group.type !== 'allergen_possible'
  )
    .map((group) => ({
      ...group,
      names: (group.type === 'allergen'
        ? [...ALLERGENS]
        : filterGroups[group.type] || []
      ).filter((name) =>
        name.toLowerCase().includes(filterSearch.trim().toLowerCase())
      ),
    }))
    .filter((group) => group.names.length > 0);

  const [creatingRecipe, setCreatingRecipe] = useState(false);
  const [creationMessage, setCreationMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function loadFavoriteIds() {
      try {
        const response = await fetch('/api/user', {
          signal: controller.signal,
        });
        if (!response.ok) return; // guests have no favorites
        const data = await response.json();
        if (!controller.signal.aborted)
          setFavoriteIds(data.user.favorites || []);
      } catch {
        /* Favorites are optional; the Favorite button reports its own errors. */
      }
    }

    void loadFavoriteIds();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    async function loadPreferredFilters() {
      try {
        const response = await fetch('/api/settings');
        if (!response.ok) return; // guests or logged-out users: no preselection
        const data = await response.json();
        const saved = normalizeAvoidFilters(
          data.settings?.preferredFilters ?? []
        );
        setSavedFilters(saved);
        // Don't override anything the user already toggled while this loaded.
        setSelectedFilters((current) => (current.length ? current : saved));
      } catch {
        /* preferences are optional */
      }
    }
    void loadPreferredFilters();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function loadRecipes() {
      setLoading(true);
      setError('');
      try {
        const response = await fetch('/api/recipes?view=summary', {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok)
          throw new Error('Unable to load recipes. Please try again.');
        const data: SummaryResponse = await response.json();
        if (!controller.signal.aborted) {
          setRecipes(data.recipes);
          setFilterGroups(data.filterGroups);
        }
      } catch {
        if (!controller.signal.aborted) {
          setRecipes([]);
          setFilterGroups({});
          setError('Unable to load recipes. Please try again.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadRecipes();
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/recipe-progress', { signal: controller.signal })
      .then(async (response) => {
        if (response.ok) {
          const data: { recipeProgress: RecipeProgress[] } =
            await response.json();
          if (!controller.signal.aborted) setProgress(data.recipeProgress);
        }
      })
      .catch(() => {
        /* Progress is optional; guests can browse recipes. */
      });
    return () => controller.abort();
  }, []);

  // A recipe matches if resultFor says so: cuisine filters are OR,
  // all other filter types are AND for now. Matches are sorted best rated
  // first and split into pages.
  const searchQuery = recipeSearch.trim().toLowerCase();
  const matches = useMemo(
    () =>
      recipes
        .filter((recipe) => resultFor(recipe, selectedFilters).exactMatch)
        .filter(
          (recipe) =>
            !searchQuery ||
            recipe.name.toLowerCase().includes(searchQuery) ||
            recipe.filters.some((filter) =>
              filter.name.toLowerCase().includes(searchQuery)
            )
        )
        .sort(compareByRating),
    [recipes, selectedFilters, searchQuery]
  );
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageMatches = matches.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );
  const changePage = (next: number) => {
    setPage(next);
    document
      .getElementById('recipe-grid-heading')
      ?.scrollIntoView({ block: 'start' });
  };

  const activeRecipes = recipes.filter((recipe) =>
    progress.some(
      (item) => item.recipeName === recipe.name && item.status === 'in-progress'
    )
  );
  const toggleFilter = (filter: RecipeFilter) => {
    setPage(1);
    setSelectedFilters((current) =>
      current.some(
        (item) => item.type === filter.type && item.name === filter.name
      )
        ? current.filter(
            (item) => item.type !== filter.type || item.name !== filter.name
          )
        : [...current, filter]
    );
  };
  const openRecipe = (recipe: RecipeSummary) => {
    setIsSuggestion(false);
    setRecipeResult(resultFor(recipe, selectedFilters));
  };
  const showRecipe = () => {
    const result = getRecipeResult(
      recipes,
      selectedFilters,
      recipeResult?.recipe.id
    );
    setRecipeResult(result);
    setIsSuggestion(true);
    setHistoryError('');
    if (!result) {
      setHistoryError(
        pregnancySelected
          ? 'No recipes are currently tagged for Pregnancy.'
          : selectedFilters.some(isAvoidFilter)
            ? 'No recipes are free of the allergens you chose.'
            : 'No recipes are available yet.'
      );
      return;
    }
    void fetch('/api/recipe-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipeId: result.recipe.id }),
    })
      .then((response) => {
        // Guests (401) simply don't get a History, so there is nothing to report.
        if (!response.ok && response.status !== 401) {
          setHistoryError('This recipe could not be saved to History.');
        }
      })
      .catch(() =>
        setHistoryError('This recipe could not be saved to History.')
      );
  };

  return (
    <section className="home-page">
      {historyError && (
        <p className="page-notice" role="status">
          {historyError}
        </p>
      )}
      {creationMessage && (
        <p className="page-notice" role="status">
          {creationMessage}
        </p>
      )}
      <div className="home-intro">
        <h1
          className={greetingPending ? 'greeting-pending' : undefined}
          aria-hidden={greetingPending || undefined}
        >
          {username ? `Hello, ${username}!` : 'Find your next favorite recipe'}
        </h1>
        <div className="home-recipe-actions">
          <button
            className="primary-button show-recipe-button"
            disabled={loading || !!error || !recipes.length}
            onClick={showRecipe}
            type="button"
          >
            Show me a recipe!
          </button>
          <button
            className="secondary-button add-recipe-button"
            type="button"
            onClick={() => {
              setCreationMessage('');
              setCreatingRecipe(true);
            }}
          >
            Add a recipe
          </button>
        </div>
      </div>
      <section className="panel" aria-labelledby="filter-heading">
        <div className="filter-panel-header">
          <div>
            <h2 id="filter-heading">Preferences</h2>
            <p className="section-subtitle">
              Quickly update the filters that shape your recipe matches.
            </p>
          </div>
          {!!selectedFilters.length && (
            <button
              className="text-button"
              onClick={() => {
                setSelectedFilters([]);
                setPage(1);
              }}
              type="button"
            >
              Clear all
            </button>
          )}
        </div>
        <div className="filter-toolbar">
          <button
            className="filter-toggle"
            aria-expanded={expandedFilters}
            aria-controls="recipe-filter-options"
            onClick={() => setExpandedFilters((value) => !value)}
            disabled={loading || !!error || !recipes.length}
            type="button"
          >
            <img src="/design/filter.png" alt="" width="28" height="28" />
            {expandedFilters ? 'Hide filters' : 'Add Filter…'}
            {!!selectedFilters.length && (
              <span className="filter-count">{selectedFilters.length}</span>
            )}
          </button>
          {selectedFilters.map((filter) => (
            <button
              className={`selected-filter ${isSaved(filter) ? 'saved' : ''}`}
              key={`${filter.type}-${filter.name}`}
              onClick={() => toggleFilter(filter)}
              aria-label={`Remove ${filterLabel(filter.type)}: ${filter.name}${
                isSaved(filter) ? ' (saved in Settings)' : ''
              }`}
              type="button"
            >
              {isSaved(filter) && <PinIcon />}
              {filterLabel(filter.type)}: {filter.name}
              <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>

        {savedFilters.length > 0 && (
          <p className="saved-filters-note" role="note">
            <PinIcon /> Pinned filters are saved in your{' '}
            <Link to="/settings">Settings</Link> and are selected every time you
            visit. Removing one here only lasts until you refresh.
          </p>
        )}

        {selectedFilters.some(isAvoidFilter) && (
          <p className="allergen-note" role="note">
            Allergen info comes from recipe tags and may be incomplete. Always
            check the ingredients.
          </p>
        )}

        <div
          className="filter-groups"
          id="recipe-filter-options"
          hidden={!expandedFilters}
        >
          <label className="filter-search">
            Search filters
            <input
              className="form-control"
              type="search"
              value={filterSearch}
              onChange={(event) => setFilterSearch(event.target.value)}
              placeholder="Try Italian, chicken, or baking"
            />
          </label>
          {visibleGroups.map(({ type, names }) => (
            <fieldset className="filter-group" key={type}>
              <legend>
                {type === 'allergen' ? 'Exclude allergens' : filterLabel(type)}
              </legend>
              <div className="filter-options">
                {names.map((name) => {
                  const selected = selectedFilters.some(
                    (filter) => filter.type === type && filter.name === name
                  );
                  const saved = isSaved({ type, name });
                  return (
                    <label
                      className={`filter-pill ${selected ? 'selected' : ''}`}
                      key={name}
                    >
                      <input
                        checked={selected}
                        onChange={() => toggleFilter({ type, name })}
                        type="checkbox"
                      />
                      {name}
                      {saved && (
                        <span className="saved-mark" title="Saved in Settings">
                          <PinIcon />
                          <span className="state-visually-hidden">
                            (saved in Settings)
                          </span>
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          {visibleGroups.length === 0 && (
            <p role="status">No filters match your search.</p>
          )}
        </div>
      </section>
      {loading && <RecipeGridSkeleton label="Loading recipes…" count={8} />}
      {!loading && error && (
        <ErrorState
          message={error}
          onRetry={() => setReload((value) => value + 1)}
          retryLabel="Retry"
        />
      )}
      {!loading && !error && (
        <>
          {activeRecipes.length > 0 && (
            <section
              className="recipe-section"
              aria-labelledby="active-recipes-heading"
            >
              <div className="recipe-section-heading">
                <h2 id="active-recipes-heading">Active Recipes</h2>
                <span>
                  {activeRecipes.length}{' '}
                  {activeRecipes.length === 1 ? 'recipe' : 'recipes'}
                </span>
              </div>
              <div className="recipe-grid">
                {activeRecipes.map((recipe) => (
                  <RecipeCard
                    key={recipe.id}
                    recipe={recipe}
                    onOpen={openRecipe}
                  />
                ))}
              </div>
            </section>
          )}
          <section
            className="recipe-section"
            aria-labelledby="recipe-grid-heading"
          >
            <div className="recipe-section-heading">
              <h2 id="recipe-grid-heading">
                {selectedFilters.length
                  ? 'Matching Recipes'
                  : 'Discover Recipes'}
              </h2>
              <span role="status">
                {matches.length} {matches.length === 1 ? 'recipe' : 'recipes'} ·
                top rated first
              </span>
            </div>
            {recipes.length > 0 && (
              <label className="filter-search recipe-search">
                Search recipes
                <input
                  className="form-control"
                  type="search"
                  value={recipeSearch}
                  onChange={(event) => {
                    setRecipeSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Try a recipe name or tag, like pasta or Italian"
                />
              </label>
            )}
            {!recipes.length ? (
              <EmptyState
                title="No recipes yet"
                message="There are no recipes in the community collection yet. Be the first to add one!"
              >
                <button
                  className="secondary-button"
                  onClick={() => {
                    setCreationMessage('');
                    setCreatingRecipe(true);
                  }}
                  type="button"
                >
                  Add a recipe
                </button>
              </EmptyState>
            ) : !matches.length ? (
              <EmptyState
                title={searchQuery ? 'No recipes found' : 'No matching recipes'}
                message={
                  searchQuery
                    ? `Nothing matches “${recipeSearch.trim()}”${
                        selectedFilters.length
                          ? ' with your current filters'
                          : ''
                      }. Try a different word or clear your search.`
                    : pregnancySelected
                      ? 'No recipes match these filters. Suggestions will keep Pregnancy selected and only use recipes carrying that tag.'
                      : 'No recipes match every filter. Clear a filter to browse more, or choose “Show me a recipe” for the closest match.'
                }
              >
                <button
                  className="secondary-button"
                  onClick={() => {
                    if (searchQuery) setRecipeSearch('');
                    else setSelectedFilters([]);
                    setPage(1);
                  }}
                  type="button"
                >
                  {searchQuery ? 'Clear search' : 'Clear filters'}
                </button>
              </EmptyState>
            ) : (
              <>
                <div className="recipe-grid" ref={setGridElement}>
                  {pageMatches.map((recipe) => (
                    <RecipeCard
                      key={recipe.id}
                      recipe={recipe}
                      onOpen={openRecipe}
                    />
                  ))}
                </div>
                <Pagination
                  page={currentPage}
                  pageCount={pageCount}
                  onPageChange={changePage}
                />
              </>
            )}
          </section>
        </>
      )}
      {creatingRecipe && (
        <CreateRecipeDialog
          filterGroups={filterGroups}
          onClose={() => setCreatingRecipe(false)}
          onCreated={(recipe) => {
            setCreatingRecipe(false);
            setRecipes((current) => [...current, recipe]);
            setCreationMessage(
              'Recipe saved! It is now available to the RecipeMe community.'
            );
            setIsSuggestion(false);
            setRecipeResult(resultFor(recipe, []));
          }}
        />
      )}
      {recipeResult && (
        <RecipeDialog
          result={recipeResult}
          onClose={() => setRecipeResult(null)}
          onRegenerate={showRecipe}
          showRegenerate={isSuggestion}
          progress={progress}
          onProgress={setProgress}
          favoriteIds={favoriteIds}
          onFavoritesChange={setFavoriteIds}
        />
      )}
    </section>
  );
}
