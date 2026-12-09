import { localDate } from "@life-os/kernel";
import { AppLink, useLiveQuery } from "@life-os/kernel/react";
import { Card, Icon } from "@life-os/ui";
import { useReviewsService } from "./ReviewsPage";
import { dueReview } from "./service";
import { PERIOD_LABEL } from "./types";

/** Appears on the Today page only when a review is due. */
export function ReviewDueWidget() {
  const service = useReviewsService();
  const reviews = useLiveQuery(() => service.reviews.list(), [service]);
  if (!reviews) return null;
  const due = dueReview(reviews, localDate());
  if (!due) return null;
  return (
    <Card className="border-accent/40 bg-accent/5">
      <AppLink to="/reviews" className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-accent text-on-accent"><Icon name="layers" /></span>
        <span className="flex-1">
          <b className="block text-sm">حان وقت {PERIOD_LABEL[due.period]}</b>
          <span className="text-xs text-muted">10 دقائق تُعيد ترتيب أسبوعك</span>
        </span>
        <Icon name="chevron-end" className="size-4 text-accent" />
      </AppLink>
    </Card>
  );
}
