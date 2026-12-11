// Shapes database documents into the public JSON the API returns.
import { normalizeRecipeFilters } from '../../../shared/recipeFilters.ts';

// Account fields the signed-in user may see about themselves.
export function publicUser(user) {
  return {
    id: String(user._id),
    username: user.username,
    email: user.email,
  };
}

// Average rating and review count only; individual reviews are never exposed here.
export function ratingSummary(reviews = []) {
  const reviewCount = reviews.length;
  const total = reviews.reduce((sum, review) => sum + review.rating, 0);

  return {
    averageRating: reviewCount
      ? Number((total / reviewCount).toFixed(1))
      : null,
    reviewCount,
  };
}

// A recipe card for grids and lists: image, name, filters and rating summary.
export function recipeCard(recipe) {
  return {
    id: String(recipe._id),
    image: recipe.Image,
    name: recipe.Name,
    filters: normalizeRecipeFilters(recipe.Filters),
    ...ratingSummary(recipe.Reviews),
  };
}
