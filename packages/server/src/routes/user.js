// The signed-in user's account data and favorite recipes.
import { publicUser } from '../utils/publicData.js';
import { isObjectId } from '../utils/validation.js';

export function registerUser(app, { Recipe, getAuthenticatedUser }) {
  // Returns the signed-in user's public data and favorite recipe IDs.
  app.get('/api/user', async (req, res) => {
    const user = await getAuthenticatedUser(req);

    if (!user) {
      return res.status(401).json({ error: 'Please log in.' });
    }

    res.set('Cache-Control', 'no-store');

    return res.json({
      user: {
        ...publicUser(user),
        favorites: user.favorites || [],
      },
    });
  });

  // Adds a recipe to favorites, or removes it if it is already favorited.
  app.post('/api/favorites', async (req, res) => {
    const user = await getAuthenticatedUser(req);

    if (!user) {
      return res.status(401).json({ error: 'Please log in.' });
    }

    const { recipeId } = req.body || {};

    if (!isObjectId(recipeId)) {
      return res.status(400).json({ error: 'Invalid recipe ID.' });
    }

    const recipe = await Recipe.findById(recipeId);

    if (!recipe) {
      return res.status(404).json({ error: 'Recipe not found.' });
    }

    const favorites = user.favorites || [];

    if (favorites.includes(recipeId)) {
      user.favorites = favorites.filter((id) => id !== recipeId);
    } else {
      user.favorites.push(recipeId);
    }

    await user.save();

    res.set('Cache-Control', 'no-store');

    return res.json({ favorites: user.favorites });
  });
}
