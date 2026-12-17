import { useEffect, useState } from "react";
export function useReviews({ request, authToken, setError, setSuccess }) {
  const [moreReviews, setMoreReviews] = useState({});
  const [sessionReviews, setSessionReviews] = useState({});
  const [reviewForms, setReviewForms] = useState({});

  const [mySessionReviews, setMySessionReviews] = useState({});

  useEffect(() => {
    function clear() {
      setSessionReviews({});
      setMoreReviews({});
    }
    window.addEventListener("arena-safety-change", clear);
    return () => window.removeEventListener("arena-safety-change", clear);
  }, []);
  async function loadSessionReviews(sessionId, offset = 0) {
    try {
      let hasMore = false;
      const data = await request(
        `/api/reviews/session/${sessionId}?offset=${offset}`,
        {
          onPage: (value) => {
            hasMore = value;
          },
        },
      );

      setMoreReviews((previous) => ({
        ...previous,
        [sessionId]: hasMore,
      }));
      setSessionReviews((previous) => ({
        ...previous,
        [sessionId]: offset ? [...previous[sessionId], ...data] : data,
      }));
    } catch (error) {
      setError(error.message);
    }
  }

  async function loadMySessionReview(sessionId) {
    if (!authToken) return;

    try {
      const data = await request(`/api/reviews/session/${sessionId}/mine`, {});

      setMySessionReviews((previous) => ({
        ...previous,
        [sessionId]: data.review,
      }));
    } catch (error) {
      setError(error.message);
    }
  }

  async function submitSessionReview(event, sessionId) {
    event.preventDefault();

    if (!authToken) {
      setError("Please log in to submit a review.");
      return;
    }

    const reviewForm = reviewForms[sessionId] || {
      rating: 5,
      comment: "",
    };

    try {
      await request(`/api/reviews/session/${sessionId}`, {
        method: "POST",
        body: JSON.stringify({
          rating: Number(reviewForm.rating),
          comment: reviewForm.comment,
        }),
      });

      setSuccess("Review submitted successfully!");

      setReviewForms((previous) => ({
        ...previous,
        [sessionId]: { rating: 5, comment: "" },
      }));

      await loadSessionReviews(sessionId);
      await loadMySessionReview(sessionId);
    } catch (error) {
      setError(error.message);
    }
  }

  return {
    moreReviews,
    sessionReviews,
    reviewForms,
    setReviewForms,
    mySessionReviews,
    loadSessionReviews,
    loadMySessionReview,
    submitSessionReview,
  };
}
