import { useCallback, useEffect, useState } from "react";
import { Bug, ChevronLeft, ChevronRight, MessageSquarePlus, Star } from "lucide-react";
import { getPublicReviews } from "../features/feedback/services/feedback.api";
import { useFeedback } from "../features/feedback/feedback.context";
import "./reviews-board.scss";

const CATEGORY_LABELS = {
  overall: "Overall",
  ai_reports: "AI Reports",
  ats_check: "ATS Check",
  mock_practice: "Mock Practice",
  ui_ux: "UI & UX",
};

const STAR_LEVELS = [5, 4, 3, 2, 1];

function starBadgeTone(star) {
  if (star >= 4) return "good";
  if (star === 3) return "mid";
  return "low";
}

function formatReviewDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * Flipkart-inspired Ratings & Reviews board with 1-5 star distribution bars,
 * star filtering, sorting, and paginated candidate review cards.
 */
export default function ReviewsBoard({
  compact = false,
  summaryOnly = false,
  initialRatingFilter = null,
  pageSize = 12,
  showActions = true,
}) {
  const { openFeedback } = useFeedback();
  const [ratingFilter, setRatingFilter] = useState(initialRatingFilter);
  const [sortBy, setSortBy] = useState("recent");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [boardData, setBoardData] = useState({
    averageRating: 0,
    totalReviews: 0,
    ratingBreakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
    filteredCount: 0,
    totalPages: 1,
    reviews: [],
  });

  useEffect(() => {
    setRatingFilter(initialRatingFilter);
    setPage(1);
  }, [initialRatingFilter]);

  const loadBoard = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getPublicReviews({
        rating: summaryOnly ? null : ratingFilter,
        sort: sortBy,
        page,
        limit: summaryOnly ? 1 : compact ? 6 : pageSize,
      });

      setBoardData({
        averageRating: Number(data?.averageRating) || 0,
        totalReviews: Number(data?.totalReviews) || 0,
        ratingBreakdown: {
          5: Number(data?.ratingBreakdown?.[5]) || 0,
          4: Number(data?.ratingBreakdown?.[4]) || 0,
          3: Number(data?.ratingBreakdown?.[3]) || 0,
          2: Number(data?.ratingBreakdown?.[2]) || 0,
          1: Number(data?.ratingBreakdown?.[1]) || 0,
        },
        filteredCount: Number(data?.filteredCount ?? data?.reviews?.length ?? 0),
        totalPages: Math.max(1, Number(data?.totalPages) || 1),
        reviews: Array.isArray(data?.reviews) ? data.reviews : [],
      });
    } catch {
      setBoardData((prev) => ({ ...prev, reviews: [] }));
    } finally {
      setLoading(false);
    }
  }, [ratingFilter, sortBy, page, compact, summaryOnly, pageSize]);

  useEffect(() => {
    loadBoard();
    const handleRefresh = () => loadBoard();
    window.addEventListener("rprep:reviews-updated", handleRefresh);
    return () => window.removeEventListener("rprep:reviews-updated", handleRefresh);
  }, [loadBoard]);

  const handleStarFilterClick = (star) => {
    if (summaryOnly) {
      openFeedback("community", star);
      return;
    }
    setPage(1);
    setRatingFilter((prev) => (prev === star ? null : star));
  };

  const totalCount = Math.max(0, boardData.totalReviews);

  return (
    <div className={`reviews-board ${compact ? "is-compact" : ""}`}>
      <div className="reviews-summary-card">
        <div className="reviews-summary-score">
          <div className="reviews-big-score">
            <strong>{totalCount > 0 ? boardData.averageRating.toFixed(1) : "—"}</strong>
            <Star size={26} fill="currentColor" aria-hidden="true" />
          </div>
          <p className="reviews-total-meta">
            {totalCount.toLocaleString()} Rating{totalCount === 1 ? "" : "s"} &amp; Review
            {totalCount === 1 ? "" : "s"}
          </p>

          {showActions && (
            <div className="reviews-summary-btns">
              <button
                type="button"
                className="button primary-button reviews-action-btn"
                onClick={() => openFeedback("review")}
              >
                <MessageSquarePlus size={14} />
                <span>Rate RPrep AI</span>
              </button>
              <button
                type="button"
                className="button secondary-button reviews-action-btn"
                onClick={() => openFeedback("bug")}
              >
                <Bug size={14} />
                <span>Report Bug</span>
              </button>
            </div>
          )}
        </div>

        <div className="reviews-breakdown-list" role="group" aria-label="Filter reviews by star rating">
          {STAR_LEVELS.map((star) => {
            const count = boardData.ratingBreakdown[star] || 0;
            const pct = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
            const isSelected = ratingFilter === star;
            const tone = starBadgeTone(star);

            return (
              <button
                key={star}
                type="button"
                className={`breakdown-row ${isSelected ? "is-selected" : ""}`}
                onClick={() => handleStarFilterClick(star)}
                aria-pressed={isSelected}
                title={`Filter by ${star}-star reviews (${count})`}
              >
                <span className="breakdown-star-label">
                  {star} <Star size={12} fill="currentColor" aria-hidden="true" />
                </span>
                <div className="breakdown-bar-track" aria-hidden="true">
                  <div className={`breakdown-bar-fill tone-${tone}`} style={{ width: `${pct}%` }} />
                </div>
                <span className="breakdown-count">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {!summaryOnly && (
        <>
          <div className="reviews-controls-bar">
        <div className="reviews-filter-pills">
          <button
            type="button"
            className={`reviews-filter-chip ${ratingFilter === null ? "is-active" : ""}`}
            onClick={() => {
              setPage(1);
              setRatingFilter(null);
            }}
          >
            All ({totalCount})
          </button>
          {STAR_LEVELS.map((star) => (
            <button
              key={star}
              type="button"
              className={`reviews-filter-chip ${ratingFilter === star ? "is-active" : ""}`}
              onClick={() => handleStarFilterClick(star)}
            >
              {star}★ ({boardData.ratingBreakdown[star] || 0})
            </button>
          ))}
        </div>

        <label className="reviews-sort-wrap">
          <span>Sort</span>
          <select
            value={sortBy}
            onChange={(e) => {
              setPage(1);
              setSortBy(e.target.value);
            }}
            aria-label="Sort reviews"
          >
            <option value="recent">Newest First</option>
            <option value="highest">Highest Rated</option>
            <option value="lowest">Lowest Rated</option>
          </select>
        </label>
      </div>

      {loading ? (
        <div className="reviews-empty-state">Loading candidate reviews...</div>
      ) : boardData.reviews.length > 0 ? (
        <>
          <div className={`reviews-feed-grid ${compact ? "is-compact" : ""}`}>
            {boardData.reviews.map((item) => {
              const tone = starBadgeTone(item.rating);
              return (
                <article key={item._id} className="review-item-card">
                  <div className="review-item-header">
                    <span className={`review-star-pill tone-${tone}`}>
                      {item.rating} <Star size={11} fill="currentColor" aria-hidden="true" />
                    </span>
                    {item.headline && <h3 className="review-item-title">{item.headline}</h3>}
                  </div>

                  <p className="review-item-comment">{item.comment}</p>

                  <div className="review-item-footer">
                    <div className="review-item-author">
                      <span className="review-item-avatar" aria-hidden="true">
                        {item.authorAvatar ? (
                          <img src={item.authorAvatar} alt="" />
                        ) : (
                          item.authorName?.charAt(0)?.toUpperCase() || "C"
                        )}
                      </span>
                      <div>
                        <strong>{item.authorName || "Candidate"}</strong>
                        <span>
                          {item.authorRole || "RPrep AI User"}
                          {item.createdAt ? ` · ${formatReviewDate(item.createdAt)}` : ""}
                        </span>
                      </div>
                    </div>

                    <span className="review-item-category">
                      {CATEGORY_LABELS[item.category] || "Overall"}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>

          {boardData.totalPages > 1 && (
            <div className="reviews-pagination">
              <button
                type="button"
                className="reviews-page-btn"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
              >
                <ChevronLeft size={15} /> Previous
              </button>
              <span>
                Page {page} of {boardData.totalPages}
              </span>
              <button
                type="button"
                className="reviews-page-btn"
                onClick={() => setPage((p) => Math.min(boardData.totalPages, p + 1))}
                disabled={page >= boardData.totalPages}
              >
                Next <ChevronRight size={15} />
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="reviews-empty-state">
          <p>
            {ratingFilter
              ? `No ${ratingFilter}-star reviews yet. Try selecting All ratings.`
              : "No reviews yet. Be the first candidate to rate RPrep AI!"}
          </p>
          {showActions && !ratingFilter && (
            <button
              type="button"
              className="button secondary-button"
              onClick={() => openFeedback("review")}
            >
              Write First Review
            </button>
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
}
