// Public profile pages and editing your own profile description.
import { recipeCard } from '../utils/publicData.js';
import { isObjectId } from '../utils/validation.js';

const PROFILE_BIO_MAX = 500;
const PROFILE_REVIEWS_PAGE_SIZE = 5;
const CARD_FIELDS = 'Image Name Filters Reviews';

// Favorite recipes, newest first. Stale IDs (deleted recipes) are skipped.
async function favoriteCards(Recipe, favorites = []) {
  const favoriteIds = favorites.filter(isObjectId).reverse();

  const documents = favoriteIds.length
    ? await Recipe.find({ _id: { $in: favoriteIds } })
        .select(CARD_FIELDS)
        .lean()
    : [];

  const byId = new Map(documents.map((doc) => [String(doc._id), doc]));

  return favoriteIds
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map(recipeCard);
}

export function registerProfiles(app, { User, Recipe, getAuthenticatedUser }) {
  // Public profile page data: display name, description and favorite recipes.
  // Never includes the email address or anything else private.
  app.get('/api/profiles/:id', async (req, res) => {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid profile ID.' });
    }

    try {
      const [profileUser, viewer] = await Promise.all([
        User.findById(req.params.id),
        getAuthenticatedUser(req),
      ]);

      if (!profileUser) {
        return res.status(404).json({ error: 'Profile not found.' });
      }

      const favorites = await favoriteCards(Recipe, profileUser.favorites);

      const myRecipeDocuments = await Recipe.find({
        createdBy: profileUser._id,
      })
        .select(CARD_FIELDS)
        .lean();

      return res.json({
        profile: {
          id: String(profileUser._id),
          username: profileUser.username,
          bio: profileUser.bio || '',
          memberSince: profileUser._id.getTimestamp().toISOString(),
          isOwn: Boolean(
            viewer && String(viewer._id) === String(profileUser._id)
          ),
          favorites,
          myRecipes: myRecipeDocuments.map(recipeCard),
        },
      });
    } catch (error) {
      console.error('Profile query failed:', error.name);

      return res.status(503).json({
        error: 'Unable to load this profile. Please try again.',
      });
    }
  });

  // Reviews written by one user, newest first, one page at a time.
  app.get('/api/profiles/:id/reviews', async (req, res) => {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid profile ID.' });
    }

    const requested = Number(req.query.page);
    const page = Number.isInteger(requested) && requested > 0 ? requested : 1;

    try {
      const profileUser = await User.findById(req.params.id);

      if (!profileUser) {
        return res.status(404).json({ error: 'Profile not found.' });
      }

      // $elemMatch keeps only this user's own review of each recipe.
      const documents = await Recipe.find({ 'Reviews.userId': profileUser._id })
        .select({
          Name: 1,
          Image: 1,
          Reviews: { $elemMatch: { userId: profileUser._id } },
        })
        .lean();

      const all = documents
        .filter((recipe) => recipe.Reviews?.[0])
        .map((recipe) => ({
          recipeId: String(recipe._id),
          recipeName: recipe.Name,
          image: recipe.Image,
          rating: recipe.Reviews[0].rating,
          note: recipe.Reviews[0].note || '',
          createdAt: recipe.Reviews[0].createdAt,
        }))
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      const pageCount = Math.max(
        1,
        Math.ceil(all.length / PROFILE_REVIEWS_PAGE_SIZE)
      );
      const current = Math.min(page, pageCount);

      return res.json({
        reviews: all.slice(
          (current - 1) * PROFILE_REVIEWS_PAGE_SIZE,
          current * PROFILE_REVIEWS_PAGE_SIZE
        ),
        total: all.length,
        page: current,
        pageCount,
      });
    } catch (error) {
      console.error('Profile reviews query failed:', error.name);

      return res.status(503).json({
        error: 'Unable to load these reviews. Please try again.',
      });
    }
  });

  // Edit your own description. The user comes from the session, never the URL,
  // so nobody can change another person's profile.
  app.put('/api/profile', async (req, res) => {
    const user = await getAuthenticatedUser(req);

    if (!user) return res.status(401).json({ error: 'Please log in.' });

    const { bio } = req.body || {};

    if (typeof bio !== 'string' || bio.trim().length > PROFILE_BIO_MAX) {
      return res.status(400).json({
        error: `Description must be text with at most ${PROFILE_BIO_MAX} characters.`,
      });
    }

    user.bio = bio.trim();
    await user.save();

    return res.json({
      profile: { id: String(user._id), username: user.username, bio: user.bio },
    });
  });
}
