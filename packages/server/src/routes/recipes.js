// Listing, viewing and creating recipes.
import {
  normalizeRecipeFilters,
  PREGNANCY_FILTER,
} from '../../../shared/recipeFilters.ts';
import { recipeInput } from '../utils/recipeInput.js';
import { recipeCard } from '../utils/publicData.js';
import { isObjectId } from '../utils/validation.js';

// Groups every filter label used by the recipes by its type, sorted by name.
// Pregnancy is always offered, even when no recipe is tagged with it yet.
function buildFilterGroups(recipes) {
  const filterGroups = Object.create(null);
  filterGroups[PREGNANCY_FILTER.type] = [PREGNANCY_FILTER.name];

  for (const recipe of recipes) {
    for (const { type, name } of recipe.filters) {
      filterGroups[type] ||= [];

      if (!filterGroups[type].includes(name)) {
        filterGroups[type].push(name);
      }
    }
  }

  Object.values(filterGroups).forEach((names) => names.sort());

  return filterGroups;
}

export function registerRecipes(app, { Recipe, getAuthenticatedUser }) {
  // New recipes are shared with all users; creation requires a signed-in account.
  app.post('/api/recipes', async (req, res) => {
    const user = await getAuthenticatedUser(req);

    if (!user) {
      return res.status(401).json({ error: 'Please log in to add a recipe.' });
    }

    const input = recipeInput(req.body || {});

    if (input.error) {
      return res.status(400).json({ error: input.error });
    }

    try {
      const recipe = await Recipe.create({
        ...input.recipe,
        createdBy: user._id,
      });

      return res.status(201).json({
        recipe: {
          id: String(recipe._id),
          name: recipe.Name,
          image: recipe.Image,
          ingredients: recipe.Ingredients,
          instructions: recipe.Instructions,
          filters: normalizeRecipeFilters(recipe.Filters),
          averageRating: null,
          reviewCount: 0,
        },
      });
    } catch (error) {
      console.error('Recipe creation failed:', error.name);

      return res.status(503).json({
        error: 'Unable to save your recipe. Please try again.',
      });
    }
  });

  // Returns all recipes in full, or recipe cards plus the filter groups
  // when view=summary is present.
  app.get('/api/recipes', async (req, res) => {
    try {
      const summary = req.query.view === 'summary';
      const query = Recipe.find({});

      if (summary) query.select('Image Name Filters Reviews');

      const documents = await query.lean();

      if (!summary) {
        const recipes = documents.map((recipe) => ({
          image: recipe.Image,
          name: recipe.Name,
          ingredients: recipe.Ingredients,
          instructions: recipe.Instructions,
          filters: normalizeRecipeFilters(recipe.Filters),
        }));

        return res.json({ recipes });
      }

      const recipes = documents.map(recipeCard);

      return res.json({ recipes, filterGroups: buildFilterGroups(recipes) });
    } catch (error) {
      console.error('Recipe query failed:', error.name);

      return res.status(503).json({
        error: 'Unable to load recipes from the database. Please try again.',
      });
    }
  });

  // Returns a single recipe by ID, or 404 if not found.
  app.get('/api/recipes/:id', async (req, res) => {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid recipe ID.' });
    }

    try {
      const recipe = await Recipe.findById(req.params.id).lean();

      if (!recipe) {
        return res.status(404).json({ error: 'Recipe not found.' });
      }

      return res.json({
        recipe: {
          id: String(recipe._id),
          image: recipe.Image,
          name: recipe.Name,
          ingredients: recipe.Ingredients,
          instructions: recipe.Instructions,
          filters: normalizeRecipeFilters(recipe.Filters),
        },
      });
    } catch (error) {
      console.error('Recipe detail query failed:', error.name);

      return res.status(503).json({
        error: 'Unable to load this recipe. Please try again.',
      });
    }
  });
}
