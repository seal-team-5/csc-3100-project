// Dialog for editing your own review of a recipe.
/*
Dialog for editing your own review of a recipe, used on the profile page.
Saves with the same PUT /api/recipes/:id/reviews call as the recipe dialog.
*/

import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { LOGIN_REQUIRED } from '../lib/auth';
import '../pages/RecipeReview.css';

export default function EditReviewDialog({
  recipeId,
  recipeName,
  initialRating,
  initialNote,
  onClose,
  onSaved,
}: {
  recipeId: string;
  recipeName: string;
  initialRating: number;
  initialNote: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const formId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [rating, setRating] = useState(initialRating);
  const [note, setNote] = useState(initialNote);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const previousFocus = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    return () => {
      element?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(
        `/api/recipes/${encodeURIComponent(recipeId)}/reviews`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rating, note: note.trim() }),
        }
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          response.status === 401
            ? LOGIN_REQUIRED
            : result.error || 'Unable to save your review.'
        );
      }
      onSaved();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Unable to save your review.'
      );
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="recipe-modal review-modal"
      aria-labelledby={`${formId}-heading`}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <button
        className="close-button"
        type="button"
        onClick={onClose}
        disabled={saving}
        aria-label="Close review form"
      >
        <img src="/design/close.svg" alt="" width="14" height="14" />
      </button>

      <div className="recipe-dialog-card"></div>

      <div className="recipe-dialog-card">
        <form
          className="review-form"
          onSubmit={handleSubmit}
          aria-busy={saving}
        >
          <h4 id={`${formId}-heading`}>Edit your review</h4>
          <p>{recipeName}</p>

          <fieldset className="review-rating" disabled={saving}>
            <legend>Your rating out of 5</legend>
            <div className="review-stars">
              {[1, 2, 3, 4, 5].map((score) => (
                <label className="review-star" key={score}>
                  <input
                    type="radio"
                    name={`${formId}-rating`}
                    value={score}
                    checked={rating === score}
                    onChange={() => setRating(score)}
                    aria-label={`${score} ${score === 1 ? 'star' : 'stars'}`}
                  />
                  <img
                    src={
                      score <= rating
                        ? '/design/star-filled.png'
                        : '/design/star-empty.png'
                    }
                    width="38"
                    height="38"
                    alt=""
                  />
                </label>
              ))}
              <span>{rating}/5</span>
            </div>
          </fieldset>

          <label htmlFor={`${formId}-note`}>Review note (optional)</label>
          <textarea
            className="form-control"
            id={`${formId}-note`}
            rows={4}
            maxLength={2000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            disabled={saving}
          />

          {error && <p role="alert">{error}</p>}

          <button className="primary-button" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save review'}
          </button>
          <button
            className="text-button"
            type="button"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </button>
        </form>
      </div>
    </dialog>
  );
}
