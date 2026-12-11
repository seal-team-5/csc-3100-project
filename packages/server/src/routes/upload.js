// Upload tokens for recipe photos stored in Vercel Blob.
import { handleUpload } from '@vercel/blob/client';

const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function registerUpload(app, { getAuthenticatedUser }) {
  // Issues a short-lived token so the browser can upload a recipe photo
  // straight to Vercel Blob. The image itself never passes through this server.
  app.post('/api/upload-image', async (req, res) => {
    try {
      const jsonResponse = await handleUpload({
        body: req.body,
        request: req,
        onBeforeGenerateToken: async () => {
          const user = await getAuthenticatedUser(req);
          if (!user) throw new Error('Unauthorized');

          return {
            allowedContentTypes: ALLOWED_IMAGE_TYPES,
            maximumSizeInBytes: MAX_IMAGE_BYTES,
            addRandomSuffix: true,
            tokenPayload: JSON.stringify({ userId: String(user._id) }),
          };
        },
      });

      return res.json(jsonResponse);
    } catch (error) {
      console.error('Upload token failed:', error.message);
      const unauthorized = error.message === 'Unauthorized';

      return res.status(unauthorized ? 401 : 400).json({
        error: unauthorized ? 'Please log in to add a recipe.' : error.message,
      });
    }
  });
}
