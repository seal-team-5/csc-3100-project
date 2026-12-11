// Public profile page with favorites, reviews and an editable bio.
/*
Profile page at /profile/:id. Anyone can view a profile (display name,
description, member-since date and favorite recipes). Only the owner can edit
their description. /profile redirects to the signed-in user's own profile.
*/

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import RecipeCard, { RecipeImage } from '../components/RecipeCard';
import EditReviewDialog from '../components/EditReviewDialog';
import RecipeDialog from '../components/RecipeDialog';
import {
  EmptyState,
  EmptyStateLink,
  ErrorState,
  LoadingState,
  LoginPrompt,
  RecipeGridSkeleton,
} from '../components/PageState';
import Pagination from '../components/Pagination';
import { LOGIN_REQUIRED } from '../lib/auth';
import { useGridPageSize } from '../lib/useGridPageSize';
import type {
  RecipeProgress,
  RecipeResult,
  RecipeSummary,
} from '../lib/recipes';

const MAX_BIO = 500;

type ProfileData = {
  id: string;
  username: string;
  bio: string;
  memberSince: string;
  isOwn: boolean;
  favorites: RecipeSummary[];
  myRecipes: RecipeSummary[];
};

type LoadStatus = 'loading' | 'ready' | 'missing' | 'error';

type ProfileReview = {
  recipeId: string;
  recipeName: string;
  image: string;
  rating: number;
  note: string;
  createdAt?: string;
};

type ReviewPage = {
  reviews: ProfileReview[];
  total: number;
  page: number;
  pageCount: number;
};

const formatMonthYear = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(
    new Date(iso)
  );

export default function Profile() {
  const { id = '' } = useParams();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(1);
  // The favorites grid element, so the page size can follow its columns.
  const [gridElement, setGridElement] = useState<HTMLDivElement | null>(null);
  const pageSize = useGridPageSize(gridElement);

  const [myRecipesPage, setMyRecipesPage] = useState(1);
  const [myRecipesGridElement, setMyRecipesGridElement] =
    useState<HTMLDivElement | null>(null);
  const myRecipesPageSize = useGridPageSize(myRecipesGridElement);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [copied, setCopied] = useState(false);

  // The viewer's own favorites and progress drive the buttons in the dialog.
  const [viewerFavorites, setViewerFavorites] = useState<string[] | null>(null);
  const [progress, setProgress] = useState<RecipeProgress[]>([]);
  const [selectedRecipe, setSelectedRecipe] = useState<RecipeSummary | null>(
    null
  );

  // Load the profile whenever the id in the URL changes (or on Try again).
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('loading');
    setEditing(false);
    setSelectedRecipe(null);
    setPage(1);

    fetch(`/api/profiles/${encodeURIComponent(id)}`, { signal })
      .then(async (response) => {
        if (response.status === 400 || response.status === 404) {
          if (!signal.aborted) setStatus('missing');
          return;
        }
        if (!response.ok) throw new Error('Could not load this profile.');
        const data: { profile: ProfileData } = await response.json();
        if (signal.aborted) return;
        setProfile(data.profile);
        setStatus('ready');
      })
      .catch(() => {
        if (!signal.aborted) setStatus('error');
      });

    return () => controller.abort();
  }, [id, attempt]);

  // Optional viewer data. Guests simply get no Favorite/Status buttons.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    fetch('/api/user', { signal })
      .then(async (response) => {
        if (!response.ok) return;
        const data: { user: { favorites?: string[] } } = await response.json();
        if (!signal.aborted) setViewerFavorites(data.user.favorites ?? []);
      })
      .catch(() => {
        /* Not signed in, or offline: nothing to show. */
      });
    fetch('/api/recipe-progress', { signal })
      .then(async (response) => {
        if (!response.ok) return;
        const data: { recipeProgress: RecipeProgress[] } =
          await response.json();
        if (!signal.aborted) setProgress(data.recipeProgress);
      })
      .catch(() => {
        /* Progress is optional. */
      });
    return () => controller.abort();
  }, []);

  async function saveDescription(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || saving) return;
    setSaving(true);
    setSaveError('');
    try {
      const response = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bio: draft }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          response.status === 401
            ? LOGIN_REQUIRED
            : data.error || 'Unable to save your description.'
        );
      }
      setProfile({ ...profile, bio: data.profile.bio });
      setEditing(false);
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : 'Unable to save your description.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* Clipboard access can be blocked; the address bar still works. */
    }
  }

  if (status === 'loading') {
    return (
      <section className="profile-page">
        <LoadingState label="Loading profile…" />
        <RecipeGridSkeleton label="Loading favorites…" count={3} />
      </section>
    );
  }

  if (status === 'missing') {
    return (
      <section className="profile-page">
        <EmptyState
          title="Profile not found"
          message="This profile doesn't exist or the link is incorrect."
        >
          <EmptyStateLink to="/">Back to home</EmptyStateLink>
        </EmptyState>
      </section>
    );
  }

  if (status === 'error' || !profile) {
    return (
      <section className="profile-page">
        <ErrorState
          message="Could not load this profile."
          onRetry={() => setAttempt((n) => n + 1)}
        />
      </section>
    );
  }

  // On your own profile, un-favoriting in the dialog removes the card at once.
  const shownFavorites =
    profile.isOwn && viewerFavorites
      ? profile.favorites.filter((recipe) =>
          viewerFavorites.includes(recipe.id)
        )
      : profile.favorites;

  const pageCount = Math.max(1, Math.ceil(shownFavorites.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageFavorites = shownFavorites.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );
  const myRecipesPageCount = Math.max(
    1,
    Math.ceil(profile.myRecipes.length / myRecipesPageSize)
  );
  const currentMyRecipesPage = Math.min(myRecipesPage, myRecipesPageCount);
  const pageMyRecipes = profile.myRecipes.slice(
    (currentMyRecipesPage - 1) * myRecipesPageSize,
    currentMyRecipesPage * myRecipesPageSize
  );
  const changePage = (next: number) => {
    setPage(next);
    document
      .getElementById('profile-favorites-heading')
      ?.scrollIntoView({ block: 'start' });
  };

  const dialogResult: RecipeResult | null = selectedRecipe
    ? { recipe: selectedRecipe, exactMatch: true, changedFilters: [] }
    : null;

  // Open a reviewed recipe in the preview dialog. Use the favorites copy when
  // there is one, because it also carries the recipe's tags.
  const openReviewedRecipe = (review: ProfileReview) =>
    setSelectedRecipe(
      profile.favorites.find((recipe) => recipe.id === review.recipeId) ?? {
        id: review.recipeId,
        name: review.recipeName,
        image: review.image,
        filters: [],
      }
    );

  const initial = Array.from(profile.username.trim())[0]?.toUpperCase() ?? '?';

  return (
    <section className="profile-page">
      <div className="profile-header">
        <div className="profile-avatar" aria-hidden="true">
          {initial}
        </div>
        <div className="profile-heading">
          <h1>{profile.username}</h1>
          <p className="page-subtitle">
            Member since {formatMonthYear(profile.memberSince)}
          </p>
        </div>
        <div className="profile-actions">
          <button className="secondary-button" onClick={copyLink} type="button">
            {copied ? 'Link copied!' : 'Copy profile link'}
          </button>
        </div>
      </div>

      <div className="panel profile-about">
        <div className="profile-about-heading">
          <h2>About</h2>
          {profile.isOwn && !editing && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setDraft(profile.bio);
                setSaveError('');
                setEditing(true);
              }}
            >
              {profile.bio ? 'Edit description' : 'Add a description'}
            </button>
          )}
        </div>

        {editing ? (
          <form onSubmit={saveDescription} aria-busy={saving}>
            <label className="state-visually-hidden" htmlFor="profile-bio">
              Description
            </label>
            <textarea
              id="profile-bio"
              className="form-control profile-bio-input"
              rows={5}
              maxLength={MAX_BIO}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Tell other cooks about yourself: what you like to cook, favorite cuisines, dietary style…"
              disabled={saving}
              autoFocus
            />
            <div className="profile-edit-footer">
              <span className="profile-counter">
                {draft.length}/{MAX_BIO}
              </span>
              <div className="profile-edit-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setEditing(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  className="primary-button"
                  type="submit"
                  disabled={saving}
                >
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
            {saveError && (
              <p className="login-error" role="alert">
                {saveError}
              </p>
            )}
          </form>
        ) : profile.bio ? (
          <p className="profile-bio">{profile.bio}</p>
        ) : (
          <p className="profile-bio profile-bio-empty">
            {profile.isOwn
              ? "You haven't written a description yet."
              : `${profile.username} hasn't written a description yet.`}
          </p>
        )}

        {profile.isOwn && (
          <p className="section-subtitle profile-note">
            Your name comes from your account. Change it in{' '}
            <Link to="/settings">Settings</Link>.
          </p>
        )}
      </div>

      <section aria-labelledby="profile-favorites-heading">
        <div className="recipe-section-heading">
          <h2 id="profile-favorites-heading">
            {profile.isOwn ? 'Your favorite recipes' : 'Favorite recipes'}
          </h2>
          <span role="status">
            {shownFavorites.length}{' '}
            {shownFavorites.length === 1 ? 'recipe' : 'recipes'}
          </span>
        </div>

        {shownFavorites.length === 0 ? (
          profile.isOwn ? (
            <EmptyState
              title="No favorites yet"
              message="Tap Favorite on any recipe and it will show up here."
            >
              <EmptyStateLink to="/">Find a recipe</EmptyStateLink>
            </EmptyState>
          ) : (
            <EmptyState
              message={`${profile.username} hasn't favorited any recipes yet.`}
            />
          )
        ) : (
          <>
            <div className="recipe-grid" ref={setGridElement}>
              {pageFavorites.map((recipe) => (
                <RecipeCard
                  key={recipe.id}
                  recipe={recipe}
                  onOpen={setSelectedRecipe}
                />
              ))}
            </div>
            <Pagination
              page={currentPage}
              pageCount={pageCount}
              onPageChange={changePage}
            />
          </>
        )}
      </section>

      <section aria-labelledby="profile-my-recipes-heading">
        <div className="recipe-section-heading">
          <h2 id="profile-my-recipes-heading">
            {profile.isOwn ? 'Your recipes' : `${profile.username}'s recipes`}
          </h2>
          <span role="status">
            {profile.myRecipes.length}{' '}
            {profile.myRecipes.length === 1 ? 'recipe' : 'recipes'}
          </span>
        </div>

        {profile.myRecipes.length === 0 ? (
          <EmptyState
            message={
              profile.isOwn
                ? "You haven't created any recipes yet."
                : `${profile.username} hasn't created any recipes yet.`
            }
          >
            {profile.isOwn && (
              <EmptyStateLink to="/">Find a recipe</EmptyStateLink>
            )}
          </EmptyState>
        ) : (
          <>
            <div className="recipe-grid" ref={setMyRecipesGridElement}>
              {pageMyRecipes.map((recipe) => (
                <RecipeCard
                  key={recipe.id}
                  recipe={recipe}
                  onOpen={setSelectedRecipe}
                />
              ))}
            </div>
            <Pagination
              page={currentMyRecipesPage}
              pageCount={myRecipesPageCount}
              onPageChange={setMyRecipesPage}
            />
          </>
        )}
      </section>

      <ProfileReviews
        key={profile.id}
        profileId={profile.id}
        username={profile.username}
        isOwn={profile.isOwn}
        onOpenRecipe={openReviewedRecipe}
      />

      {dialogResult && (
        <RecipeDialog
          result={dialogResult}
          onClose={() => setSelectedRecipe(null)}
          onRegenerate={() => setSelectedRecipe(null)}
          progress={progress}
          onProgress={setProgress}
          favoriteIds={viewerFavorites ?? []}
          onFavoritesChange={setViewerFavorites}
        />
      )}
    </section>
  );
}

// The reviews this person wrote, newest first, five per page.
function ProfileReviews({
  profileId,
  username,
  isOwn,
  onOpenRecipe,
}: {
  profileId: string;
  username: string;
  isOwn: boolean;
  onOpenRecipe: (review: ProfileReview) => void;
}) {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<ReviewPage | null>(null);

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );
  const [editingReview, setEditingReview] = useState<ProfileReview | null>(
    null
  );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setStatus('loading');
    fetch(
      `/api/profiles/${encodeURIComponent(profileId)}/reviews?page=${page}`,
      { signal }
    )
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load reviews.');
        const result: ReviewPage = await response.json();
        if (signal.aborted) return;
        setData(result);
        setPage(result.page); // the server clamps out-of-range pages
        setStatus('ready');
      })
      .catch(() => {
        if (!signal.aborted) setStatus('error');
      });
    return () => controller.abort();
  }, [profileId, page, attempt]);

  const changePage = (next: number) => {
    setPage(next);
    document
      .getElementById('profile-reviews-heading')
      ?.scrollIntoView({ block: 'start' });
  };

  return (
    <section
      className="profile-reviews"
      aria-labelledby="profile-reviews-heading"
    >
      <div className="recipe-section-heading">
        <h2 id="profile-reviews-heading">
          {isOwn ? 'Your reviews' : 'Reviews'}
        </h2>
        {data && (
          <span role="status">
            {data.total} {data.total === 1 ? 'review' : 'reviews'}
          </span>
        )}
      </div>

      {status === 'error' ? (
        <ErrorState
          message="Could not load these reviews."
          onRetry={() => setAttempt((n) => n + 1)}
        />
      ) : !data ? (
        <LoadingState label="Loading reviews…" />
      ) : data.total === 0 ? (
        <EmptyState
          title="No reviews yet"
          message={
            isOwn
              ? "You haven't reviewed any recipes yet. Open a recipe and choose Write a review."
              : `${username} hasn't reviewed any recipes yet.`
          }
        />
      ) : (
        <>
          <ul className="profile-review-list" aria-busy={status === 'loading'}>
            {data.reviews.map((review) => (
              <li key={review.recipeId}>
                <RecipeImage
                  image={review.image}
                  name={review.recipeName}
                  className="profile-review-image"
                />
                <div className="profile-review-body">
                  <button
                    className="profile-review-recipe"
                    type="button"
                    onClick={() => onOpenRecipe(review)}
                  >
                    {review.recipeName}
                  </button>
                  <p aria-label={`${review.rating} out of 5 stars`}>
                    {'★'.repeat(review.rating)}
                    {'☆'.repeat(5 - review.rating)} · {review.rating}/5
                  </p>
                  {review.note && (
                    <p className="profile-review-note">{review.note}</p>
                  )}
                  {review.createdAt && (
                    <time dateTime={review.createdAt}>
                      {new Date(review.createdAt).toLocaleDateString()}
                    </time>
                  )}
                  {isOwn && (
                    <div className="profile-review-actions">
                      <button
                        className="secondary-button profile-review-edit"
                        type="button"
                        onClick={() => setEditingReview(review)}
                        aria-label={`Edit your review of ${review.recipeName}`}
                      >
                        Edit review
                      </button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Pagination
            page={data.page}
            pageCount={data.pageCount}
            onPageChange={changePage}
            label="Review pages"
          />
        </>
      )}
      {editingReview && (
        <EditReviewDialog
          key={editingReview.recipeId}
          recipeId={editingReview.recipeId}
          recipeName={editingReview.recipeName}
          initialRating={editingReview.rating}
          initialNote={editingReview.note}
          onClose={() => setEditingReview(null)}
          onSaved={() => {
            setEditingReview(null);
            setAttempt((n) => n + 1); // reload this page of reviews
          }}
        />
      )}
    </section>
  );
}

/** /profile: send signed-in users to their own profile page. */
export function ProfileRedirect() {
  const [state, setState] = useState<
    | { kind: 'loading' }
    | { kind: 'guest' }
    | { kind: 'error' }
    | {
        kind: 'user';
        id: string;
      }
  >({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    fetch('/api/auth/me', { signal })
      .then(async (response) => {
        if (signal.aborted) return;
        if (response.status === 401) return setState({ kind: 'guest' });
        if (!response.ok) return setState({ kind: 'error' });
        const data: { user: { id: string } } = await response.json();
        if (!signal.aborted) setState({ kind: 'user', id: data.user.id });
      })
      .catch(() => {
        if (!signal.aborted) setState({ kind: 'error' });
      });
    return () => controller.abort();
  }, []);

  if (state.kind === 'user') {
    return <Navigate to={`/profile/${state.id}`} replace />;
  }
  if (state.kind === 'guest') {
    return (
      <section className="profile-page">
        <LoginPrompt message="Log in to see your profile and favorite recipes." />
      </section>
    );
  }
  if (state.kind === 'error') {
    return (
      <section className="profile-page">
        <ErrorState message="Could not load your profile." />
      </section>
    );
  }
  return (
    <section className="profile-page">
      <LoadingState label="Loading profile…" />
    </section>
  );
}
