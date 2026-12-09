// Creates an in-memory MongoDB with fixture recipes for tests.
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import Recipe from '../../packages/server/src/models/recipeSchema.ts';

export const recipeName = 'Fixture Tomato Pasta';

export async function createTestDatabase() {
  const mongo = await MongoMemoryServer.create();
  try {
    const connection = mongoose.createConnection(mongo.getUri('recipeme_test'));
    try {
      await connection.asPromise();
      const TestRecipe = connection.model(Recipe.modelName, Recipe.schema);
      await TestRecipe.create({
        Name: recipeName,
        Image: '/design/recipe-placeholder.svg',
        Ingredients: ['1 tomato', '2 cups pasta'],
        Instructions: ['Cook the pasta.', 'Add tomato.'],
        Filters: [{ type: 'cuisine', name: 'Italian' }],
      });
      // A second cuisine, so recipes created by browser tests can use a filter
      // that does not compete with the Italian suggestion other tests expect.
      await TestRecipe.create({
        Name: 'Fixture Miso Soup',
        Image: '/design/recipe-placeholder.svg',
        Ingredients: ['1 tbsp miso', '2 cups water'],
        Instructions: ['Warm the water.', 'Stir in the miso.'],
        Filters: [{ type: 'cuisine', name: 'Japanese' }],
      });
    } finally {
      await connection.close();
    }
    return mongo;
  } catch (error) {
    await mongo.stop();
    throw error;
  }
}
