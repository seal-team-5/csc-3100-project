// Reading and writing recipe reviews (a 1-5 rating plus an optional note).
import { ratingSummary } from '../utils/publicData.js';
import { isObjectId } from '../utils/validation.js';

const NOTE_MAX = 2000;
const SAVE_ATTEMPTS = 3;

export function registerReviews(app, { Recipe, getAuthenticatedUser }) {
  // Saves the signed-in user's review. A second review replaces the first.
  app.put('/api/recipes/:id/reviews', async (req, res) => {
    const user = await getAuthenticatedUser(req);

    if (!user) return res.status(401).json({ error: 'Please log in.' });

    const recipeId = req.params.id;

    if (!isObjectId(recipeId)) {
      return res.status(400).json({ error: 'Invalid recipe ID.' });
    }

    const { rating, note = '' } = req.body || {};

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res
        .status(400)
        .json({ error: 'Rating must be a whole number from 1 to 5.' });
    }

    if (typeof note !== 'string' || note.length > NOTE_MAX) {
      return res.status(400).json({
        error: `Review note must be text with at most ${NOTE_MAX} characters.`,
      });
    }

    // Optimistic concurrency prevents simultaneous saves from dropping other reviews.
    // Reload and retry when another request saved the recipe first.
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const recipe = await Recipe.findById(recipeId);

      if (!recipe) {
        return res.status(404).json({ error: 'Recipe not found.' });
      }

      recipe.Reviews ||= [];

      const existing = recipe.Reviews.find(
        (review) => String(review.userId) === String(user._id)
      );

      if (existing) {
        existing.rating = rating;
        existing.note = note.trim();
      } else {
        recipe.Reviews.push({
          userId: user._id,
          rating,
          note: note.trim(),
          createdAt: new Date(),
        });
      }

      try {
        await recipe.save();
        return res.json({ message: 'Review saved.' });
      } catch (error) {
        if (error.name !== 'VersionError') throw error;
      }
    }

    return res.status(409).json({
      error: 'Another review was saved at the same time. Please submit again.',
    });
  });

  // Returns a recipe's reviews, newest first, with the average rating.
  app.get('/api/recipes/:id/reviews', async (req, res) => {
    const recipeId = req.params.id;

    if (!isObjectId(recipeId)) {
      return res.status(400).json({ error: 'Invalid recipe ID.' });
    }

    const viewer = await getAuthenticatedUser(req);

    const recipe = await Recipe.findById(recipeId)
      .select('Reviews')
      .populate('Reviews.userId', 'username')
      .lean();

    if (!recipe) {
      return res.status(404).json({ error: 'Recipe not found.' });
    }

    // Return public usernames only, never account emails or password hashes.
    const reviews = (recipe.Reviews || [])
      .map((review) => ({
        userId: review.userId?._id ? String(review.userId._id) : null,
        username: review.userId?.username || 'Deleted user',
        rating: review.rating,
        note: review.note,
        createdAt: review.createdAt,
        isOwn: Boolean(
          viewer &&
          review.userId &&
          String(review.userId._id) === String(viewer._id)
        ),
      }))
      .sort(
        (left, right) => new Date(right.createdAt) - new Date(left.createdAt)
      );

    return res.json({ reviews, ...ratingSummary(reviews) });
  });
}
