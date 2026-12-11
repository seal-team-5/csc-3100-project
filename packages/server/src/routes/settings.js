// The signed-in user's settings: username, saved filters and email notifications.
import { normalizeRecipeFilters } from '../../../shared/recipeFilters.ts';
import { validText } from '../utils/validation.js';

const USERNAME_MAX = 80;
const SAVED_FILTERS_MAX = 50;
const FILTER_TEXT_MAX = 60;

const NOTIFICATION_DEFAULTS = {
  dailySuggestions: true,
  groceryItems: true,
  weeklySummary: false,
  marketing: false,
};

const NOTIFICATION_KEYS = Object.keys(NOTIFICATION_DEFAULTS);

function validNotifications(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    NOTIFICATION_KEYS.every((key) => typeof value[key] === 'boolean')
  );
}

function validFilters(filters) {
  return (
    Array.isArray(filters) &&
    filters.length <= SAVED_FILTERS_MAX &&
    filters.every(
      (filter) =>
        filter &&
        typeof filter.name === 'string' &&
        filter.name.length <= FILTER_TEXT_MAX &&
        typeof filter.type === 'string' &&
        filter.type.length <= FILTER_TEXT_MAX
    )
  );
}

// Saved settings, with defaults filled in for notification options never set.
function publicSettings(user) {
  const settings = user.settings || {};
  const notifications = settings.notifications || {};

  return {
    preferredFilters: normalizeRecipeFilters(settings.preferredFilters),
    notifications: Object.fromEntries(
      NOTIFICATION_KEYS.map((key) => [
        key,
        notifications[key] ?? NOTIFICATION_DEFAULTS[key],
      ])
    ),
  };
}

export function registerSettings(app, { getAuthenticatedUser }) {
  app.get('/api/settings', async (req, res) => {
    const user = await getAuthenticatedUser(req);

    if (!user) return res.status(401).json({ error: 'Please log in.' });

    return res.json({
      settings: publicSettings(user),
      username: user.username,
      email: user.email,
    });
  });

  app.put('/api/settings', async (req, res) => {
    const user = await getAuthenticatedUser(req);

    if (!user) return res.status(401).json({ error: 'Please log in.' });

    const { username, preferredFilters, notifications } = req.body || {};

    if (
      !validText(username, USERNAME_MAX) ||
      !validFilters(preferredFilters) ||
      (notifications !== undefined && !validNotifications(notifications))
    ) {
      return res.status(400).json({ error: 'Invalid settings.' });
    }

    user.username = username.trim();

    // Normalize filters consistently before saving.
    user.settings.preferredFilters = normalizeRecipeFilters(preferredFilters);

    // Notification preferences are left unchanged when they are not sent.
    if (notifications !== undefined) {
      user.settings.notifications = Object.fromEntries(
        NOTIFICATION_KEYS.map((key) => [key, notifications[key]])
      );
    }

    await user.save();

    return res.json({
      settings: publicSettings(user),
      username: user.username,
    });
  });
}
