// Page that shows the combined grocery list for chosen recipes.
import { useEffect, useMemo, useState } from 'react';
import {
  EmptyState,
  EmptyStateLink,
  ErrorState,
  LoadingState,
  LoginPrompt,
} from '../components/PageState';
import { combineIngredients } from '../lib/groceryCombine';

const COMBINED_PREFIX = '__combined__::';

type RecipeProgress = {
  recipeName: string;
  status: 'in-progress' | 'completed';
};

type Recipe = {
  name: string;
  ingredients: string[];
};

type RecipeGroup = {
  name: string;
  ingredients: string[];
};

export default function GroceryList() {
  const [recipeGroups, setRecipeGroups] = useState<RecipeGroup[]>([]);
  const [checked, setChecked] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [loggedOut, setLoggedOut] = useState(false);
  const [reload, setReload] = useState(0);
  const [view, setView] = useState<'by-recipe' | 'combined'>('by-recipe');

  useEffect(() => {
    async function loadGroceryList() {
      setLoading(true);
      setError('');
      setLoggedOut(false);

      try {
        const [progressResponse, recipesResponse] = await Promise.all([
          fetch('/api/recipe-progress'),
          fetch('/api/recipes'),
        ]);

        if (progressResponse.status === 401) {
          setLoggedOut(true);
          return;
        }

        if (!progressResponse.ok || !recipesResponse.ok) {
          throw new Error('Could not load your grocery list.');
        }

        const progressData: { recipeProgress: RecipeProgress[] } =
          await progressResponse.json();
        const recipesData = await recipesResponse.json();

        const inProgressNames = new Set(
          progressData.recipeProgress
            .filter((item) => item.status === 'in-progress')
            .map((item) => item.recipeName)
        );

        const allRecipes: Recipe[] = recipesData.recipes ?? recipesData;

        const groups: RecipeGroup[] = allRecipes
          .filter((recipe) => inProgressNames.has(recipe.name))
          .map((recipe) => ({
            name: recipe.name,
            ingredients: [
              ...new Set(
                (recipe.ingredients ?? [])
                  .map((ingredient) => ingredient.trim())
                  .filter(Boolean)
              ),
            ],
          }))
          .filter((recipe) => recipe.ingredients.length > 0);

        setRecipeGroups(groups);
        setChecked([]);
      } catch {
        setError('Could not load your grocery list. Please try again.');
      } finally {
        setLoading(false);
      }
    }

    loadGroceryList();
  }, [reload]);

  function getIngredientId(recipeName: string, ingredient: string) {
    return `${recipeName}::${ingredient}`;
  }

  function toggleIngredient(recipeName: string, ingredient: string) {
    const id = getIngredientId(recipeName, ingredient);

    setChecked((previous) =>
      previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id]
    );
  }

  const combinedItems = useMemo(
    () => combineIngredients(recipeGroups),
    [recipeGroups]
  );
  const isCombined = view === 'combined';

  const totalIngredients = isCombined
    ? combinedItems.length
    : recipeGroups.reduce(
        (total, recipe) => total + recipe.ingredients.length,
        0
      );

  // Only count checks that belong to the view you're looking at
  const checkedCount = checked.filter((id) =>
    isCombined
      ? id.startsWith(COMBINED_PREFIX)
      : !id.startsWith(COMBINED_PREFIX)
  ).length;

  const remaining = totalIngredients - checkedCount;
  const progress = totalIngredients
    ? (checkedCount / totalIngredients) * 100
    : 0;

  return (
    <section className="home-page">
      <div className="home-intro">
        <div className="page-heading">
          <h1>Grocery List</h1>
          <p className="page-subtitle">
            Everything you need for your in-progress recipes.
          </p>
        </div>
      </div>

      {loading && <LoadingState label="Loading your grocery list…" />}

      {!loading && loggedOut && (
        <LoginPrompt message="Log in to see the grocery list for your in-progress recipes." />
      )}

      {!loading && error && (
        <ErrorState
          message={error}
          onRetry={() => setReload((value) => value + 1)}
          retryLabel="Retry"
        />
      )}

      {!loading && !error && !loggedOut && (
        <section className="recipe-section" aria-labelledby="grocery-heading">
          <div className="recipe-section-heading">
            <h2 id="grocery-heading">Your Ingredients</h2>
            <span>
              {totalIngredients} {totalIngredients === 1 ? 'item' : 'items'}
            </span>
          </div>

          {recipeGroups.length === 0 ? (
            <EmptyState
              title="No ingredients yet"
              message="Mark a recipe as In progress and its ingredients will show up here."
            >
              <EmptyStateLink to="/">Find a recipe</EmptyStateLink>
            </EmptyState>
          ) : (
            <>
              <div
                className="grocery-view-toggle"
                role="group"
                aria-label="Grocery list view"
              >
                <button
                  type="button"
                  aria-pressed={!isCombined}
                  className={!isCombined ? 'active' : ''}
                  onClick={() => setView('by-recipe')}
                >
                  By recipe
                </button>
                <button
                  type="button"
                  aria-pressed={isCombined}
                  className={isCombined ? 'active' : ''}
                  onClick={() => setView('combined')}
                >
                  Combined
                </button>
              </div>

              <p className="section-subtitle">
                Shop for each recipe separately or combine all your active
                recipes into one grocery list.
              </p>

              <div className="grocery-progress">
                <div className="grocery-progress-label">
                  <span>{checkedCount} completed</span>
                  <span>{remaining} remaining</span>
                </div>

                <div
                  className="grocery-progress-track"
                  role="progressbar"
                  aria-label="Grocery list completion"
                  aria-valuenow={checkedCount}
                  aria-valuemin={0}
                  aria-valuemax={totalIngredients}
                >
                  <div
                    className="grocery-progress-fill"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>

              {isCombined ? (
                <ul className="grocery-items">
                  {combinedItems.map((item) => {
                    const id = `${COMBINED_PREFIX}${item.key}`;
                    const isChecked = checked.includes(id);

                    return (
                      <li className="grocery-item" key={id}>
                        <label className={isChecked ? 'checked' : ''}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() =>
                              setChecked((previous) =>
                                previous.includes(id)
                                  ? previous.filter((value) => value !== id)
                                  : [...previous, id]
                              )
                            }
                          />
                          <span>
                            {item.amount ? `${item.amount} ` : ''}
                            {item.name}
                            {item.sources.length > 1 && (
                              <small className="grocery-item-sources">
                                {' '}
                                ({item.sources.length} recipes)
                              </small>
                            )}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                recipeGroups.map((recipe) => (
                  <div className="grocery-recipe-group" key={recipe.name}>
                    <h3>{recipe.name}</h3>

                    <ul className="grocery-items">
                      {recipe.ingredients.map((ingredient) => {
                        const id = getIngredientId(recipe.name, ingredient);
                        const isChecked = checked.includes(id);

                        return (
                          <li className="grocery-item" key={id}>
                            <label className={isChecked ? 'checked' : ''}>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() =>
                                  toggleIngredient(recipe.name, ingredient)
                                }
                              />
                              <span>{ingredient}</span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}

              {checkedCount > 0 && (
                <button
                  className="text-button"
                  onClick={() => setChecked([])}
                  type="button"
                >
                  Uncheck all
                </button>
              )}
            </>
          )}
        </section>
      )}
    </section>
  );
}
