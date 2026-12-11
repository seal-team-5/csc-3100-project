// Dialog for creating a recipe, including photo upload to Vercel Blob.
import { LOGIN_REQUIRED } from '../lib/auth';
import { FILTER_GROUPS } from '../../../shared/recipeFilters';
import { upload } from '@vercel/blob/client';
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import type { Recipe, RecipeFilter } from '../lib/recipes';

const ACCEPTED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // keep in sync with api/upload-image.ts

export default function CreateRecipeDialog({
  filterGroups,
  onClose,
  onCreated,
}: {
  filterGroups: Record<string, string[]>;
  onClose: () => void;
  onCreated: (recipe: Recipe) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const [name, setName] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [ingredients, setIngredients] = useState('');
  const [instructions, setInstructions] = useState('');
  const [filters, setFilters] = useState<RecipeFilter[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const previousFocus = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      element?.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  // Free the local preview URL when the file changes or the dialog closes.
  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      setError('Choose a JPEG, PNG, WebP or GIF image.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('That image is larger than 5 MB. Choose a smaller one.');
      event.target.value = '';
      return;
    }
    setError('');
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  function removeImage() {
    setImageFile(null);
    setImagePreview('');
    if (fileInput.current) fileInput.current.value = '';
  }

  const splitLines = (value: string) =>
    value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (
      !name.trim() ||
      !splitLines(ingredients).length ||
      !splitLines(instructions).length
    ) {
      setError(
        'Enter a recipe name, at least one ingredient, and at least one direction step.'
      );
      return;
    }

    if (filters.length === 0) {
      setError('Choose at least one preference filter.');
      return;
    }

    submitting.current = true;
    setSaving(true);
    setError('');
    try {
      // 1. Send the photo straight from the browser to Vercel Blob.
      //    Our /api/upload-image route only hands out a short-lived token.
      let imageUrl = '';
      if (imageFile) {
        setUploadProgress(0);
        try {
          const blob = await upload(`recipes/${imageFile.name}`, imageFile, {
            access: 'public',
            handleUploadUrl: '/api/upload-image',
            contentType: imageFile.type,
            onUploadProgress: ({ percentage }) =>
              setUploadProgress(Math.round(percentage)),
          });
          imageUrl = blob.url;
        } catch (uploadError) {
          const message =
            uploadError instanceof Error ? uploadError.message : '';
          throw new Error(
            /unauthori[sz]ed|401/i.test(message)
              ? LOGIN_REQUIRED
              : 'Unable to upload your photo. Please try again.'
          );
        } finally {
          setUploadProgress(null);
        }
      }

      // 2. Save the recipe with the Blob URL, exactly as before.
      const response = await fetch('/api/recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          image: imageUrl,
          ingredients: splitLines(ingredients),
          instructions: splitLines(instructions),
          filters,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          response.status === 401
            ? LOGIN_REQUIRED
            : data.error || 'Unable to save your recipe.'
        );
      onCreated(data.recipe);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : 'Unable to save your recipe.'
      );
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  function toggleFilter(filter: RecipeFilter) {
    setFilters((current) =>
      current.some(
        (item) => item.type === filter.type && item.name === filter.name
      )
        ? current.filter(
            (item) => item.type !== filter.type || item.name !== filter.name
          )
        : [...current, filter]
    );
  }

  const submitLabel =
    uploadProgress !== null
      ? `Uploading photo… ${uploadProgress}%`
      : saving
        ? 'Saving…'
        : 'Save recipe';

  return (
    <dialog
      ref={dialog}
      className="recipe-modal create-recipe-modal"
      aria-labelledby="create-recipe-heading"
      onCancel={(event) => {
        event.preventDefault();
        if (!submitting.current) onClose();
      }}
    >
      <button
        className="close-button"
        type="button"
        onClick={onClose}
        disabled={saving}
        aria-label="Close recipe form"
      >
        <img src="/design/close.svg" alt="" width="14" height="14" />
      </button>
      <form
        className="create-recipe-form"
        onSubmit={handleSubmit}
        aria-busy={saving}
      >
        <div className="create-recipe-heading">
          <h2 id="create-recipe-heading">Add a recipe</h2>
        </div>
        <p>Share a recipe with the RecipeMe community.</p>
        <fieldset disabled={saving} className="create-recipe-fields">
          <label htmlFor="new-recipe-name">Recipe name</label>
          <input
            id="new-recipe-name"
            autoFocus
            required
            maxLength={150}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Tomato pasta"
          />
          <label htmlFor="new-recipe-image">Photo (optional)</label>
          <input
            id="new-recipe-image"
            ref={fileInput}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES.join(',')}
            onChange={handleImageChange}
            aria-describedby="recipe-image-help"
          />
          <small id="recipe-image-help">
            JPEG, PNG, WebP or GIF up to 5 MB. Leave blank for a RecipeMe
            placeholder.
          </small>
          {imagePreview && (
            <div className="create-recipe-image-preview">
              <img
                src={imagePreview}
                alt="Preview of the selected recipe photo"
                style={{
                  maxWidth: '100%',
                  maxHeight: 200,
                  objectFit: 'cover',
                  borderRadius: 8,
                }}
              />
              <button
                type="button"
                className="secondary-button"
                onClick={removeImage}
              >
                Remove photo
              </button>
            </div>
          )}
          <label htmlFor="new-recipe-ingredients">Ingredients</label>
          <small id="recipe-ingredients-help">
            One ingredient per line, including the amount. Up to 50 ingredients.
          </small>
          <textarea
            id="new-recipe-ingredients"
            rows={4}
            required
            maxLength={6000}
            value={ingredients}
            onChange={(event) => setIngredients(event.target.value)}
            placeholder={'200 g pasta\n2 tomatoes\n1 tbsp olive oil'}
            aria-describedby="recipe-ingredients-help"
          />
          <label htmlFor="new-recipe-instructions">Directions</label>
          <small id="recipe-instructions-help">
            One step per line. Up to 30 steps.
          </small>
          <textarea
            id="new-recipe-instructions"
            rows={5}
            required
            maxLength={6000}
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            placeholder={
              'Boil the pasta.\nCook the tomatoes in olive oil.\nCombine and serve.'
            }
            aria-describedby="recipe-instructions-help"
          />
          {Object.keys(filterGroups).length > 0 && (
            <details className="create-recipe-filters">
              <summary>Preference filters (required)</summary>
              <p>Select only preferences this recipe meets.</p>
              {Object.entries(filterGroups).map(([type, names]) => (
                <fieldset className="filter-group" key={type}>
                  <legend>
                    {FILTER_GROUPS.find((group) => group.type === type)
                      ?.label || type}
                  </legend>
                  <div className="filter-options">
                    {names.map((filterName) => {
                      const checked = filters.some(
                        (filter) =>
                          filter.type === type && filter.name === filterName
                      );
                      return (
                        <label
                          className={
                            checked ? 'filter-pill selected' : 'filter-pill'
                          }
                          key={filterName}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!checked && filters.length >= 30}
                            onChange={() =>
                              toggleFilter({ type, name: filterName })
                            }
                          />
                          {filterName}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </details>
          )}
        </fieldset>
        {error && (
          <p role="alert" className="create-recipe-error">
            {error}
          </p>
        )}
        <div className="create-recipe-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button className="primary-button" type="submit" disabled={saving}>
            {submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
