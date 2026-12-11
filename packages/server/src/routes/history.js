// Recipe history: generated suggestions and cooking progress for the signed-in user.
import { isObjectId } from '../utils/validation.js';

const HISTORY_LIMIT = 100;
const PROGRESS_STATUSES = ['in-progress', 'completed'];

// Email sent when a recipe's ingredients are added to the grocery list.
function groceryEmail(user, recipe) {
  const ingredients = (recipe.Ingredients || [])
    .map((ingredient) => `- ${ingredient}`)
    .join('\n');

  return {
    to: user.email,
    subject: `Grocery list updated: ${recipe.Name}`,
    text: [
      `Hi ${user.username},`,
      '',
      `You added ${recipe.Name} to your recipes in progress.`,
      '',
      'Ingredients:',
      ingredients,
      '',
      'Happy cooking!',
      'RecipeMe',
    ].join('\n'),
  };
}

// Adds the recipe ID to old progress entries that only stored a name.
// The stored data is not rewritten, and an ambiguous name is left unresolved.
async function withRecipeIds(Recipe, progress) {
  const legacyNames = [
    ...new Set(
      progress.filter((item) => !item.recipeId).map((item) => item.recipeName)
    ),
  ];

  const recipes = legacyNames.length
    ? await Recipe.find({ Name: { $in: legacyNames } })
        .select('_id Name')
        .lean()
    : [];

  return progress.map((item) => {
    const entry = item.toObject ? item.toObject() : { ...item };

    if (item.recipeId) {
      return { ...entry, recipeId: String(item.recipeId) };
    }

    const matches = recipes.filter((recipe) => recipe.Name === item.recipeName);

    return {
      ...entry,
      ...(matches.length === 1 ? { recipeId: String(matches[0]._id) } : {}),
    };
  });
}

export function registerHistory(
  app,
  { User, Recipe, getAuthenticatedUser, sendEmail }
) {
  // Keep the latest 100 rolls separately from cooking progress.
  app.get('/api/recipe-history', async (req, res) => {
    const user = await getAuthenticatedUser(req);

    if (!user) return res.status(401).json({ error: 'Please log in.' });

    return res.json({
      generatedRecipes: user.generatedRecipes || [],
    });
  });

  app.post('/api/recipe-history', async (req, res) => {
    const user = await getAuthenticatedUser(req);

    if (!user) return res.status(401).json({ error: 'Please log in.' });

    const { recipeId } = req.body || {};

    if (!isObjectId(recipeId)) {
      return res.status(400).json({ error: 'Invalid recipe ID.' });
    }

    const recipe = await Recipe.findById(recipeId);

    if (!recipe) {
      return res.status(404).json({ error: 'Recipe not found.' });
    }

    // An atomic push preserves simultaneous rolls from different tabs/devices.
    await User.updateOne(
      { _id: user._id },
      {
        $push: {
          generatedRecipes: {
            $each: [
              {
                recipeId: recipe._id,
                recipeName: recipe.Name,
                image: recipe.Image,
                generatedAt: new Date(),
              },
            ],
            $position: 0,
            $slice: HISTORY_LIMIT,
          },
        },
      }
    );

    return res.status(201).json({ message: 'Recipe added to history.' });
  });

  // Returns the signed-in user's recipe progress.
  app.get('/api/recipe-progress', async (req, res) => {
    const user = await getAuthenticatedUser(req);

    if (!user) return res.status(401).json({ error: 'Please log in.' });

    const recipeProgress = await withRecipeIds(
      Recipe,
      user.recipeProgress || []
    );

    return res.json({ recipeProgress });
  });

  // Adds or updates a recipe progress entry.
  app.post('/api/recipe-progress', async (req, res) => {
    const user = await getAuthenticatedUser(req);

    if (!user) return res.status(401).json({ error: 'Please log in.' });

    const { recipeId, recipeName, status } = req.body || {};

    if (!PROGRESS_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid recipe progress.' });
    }

    if (recipeId !== undefined && !isObjectId(recipeId)) {
      return res.status(400).json({ error: 'Invalid recipe ID.' });
    }

    if (!recipeId && (typeof recipeName !== 'string' || !recipeName.trim())) {
      return res
        .status(400)
        .json({ error: 'A recipe ID or name is required.' });
    }

    const recipe = recipeId
      ? await Recipe.findById(recipeId)
      : await Recipe.findOne({ Name: recipeName.trim() });

    if (!recipe) {
      return res.status(404).json({ error: 'Recipe not found.' });
    }

    const now = new Date();

    user.recipeProgress ||= [];

    const existing = user.recipeProgress.find((item) =>
      item.recipeId
        ? String(item.recipeId) === String(recipe._id)
        : item.recipeName === recipe.Name
    );

    const shouldNotify =
      status === 'in-progress' && existing?.status !== 'in-progress';

    if (existing) {
      existing.recipeId = recipe._id;
      existing.recipeName = recipe.Name;
      existing.status = status;
      existing.completedAt = status === 'completed' ? now : undefined;
    } else {
      user.recipeProgress.push({
        recipeId: recipe._id,
        recipeName: recipe.Name,
        status,
        startedAt: now,
        ...(status === 'completed' ? { completedAt: now } : {}),
      });
    }

    await user.save();

    // Send a grocery notification only if the user enabled it.
    if (shouldNotify && user.settings?.notifications?.groceryItems === true) {
      try {
        await sendEmail(groceryEmail(user, recipe));
      } catch (error) {
        // Email failure should not prevent the progress update.
        console.error('Unable to send grocery notification:', error.message);
      }
    }

    return res.json({ recipeProgress: user.recipeProgress });
  });

  // Removes a recipe's progress entry.
  app.delete('/api/recipe-progress/:recipeId', async (req, res) => {
    const user = await getAuthenticatedUser(req);

    if (!user) return res.status(401).json({ error: 'Please log in.' });

    const recipeId = req.params.recipeId.toLowerCase();

    if (!isObjectId(recipeId)) {
      return res.status(400).json({ error: 'Invalid recipe ID.' });
    }

    // Older entries have no recipeId, so also match them by recipe name.
    const recipe = await Recipe.findById(recipeId);

    user.recipeProgress = (user.recipeProgress || []).filter((item) =>
      item.recipeId
        ? String(item.recipeId).toLowerCase() !== recipeId
        : !recipe || item.recipeName !== recipe.Name
    );

    await user.save();

    return res.json({ recipeProgress: user.recipeProgress });
  });
}
